/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { Lane, Car, Point } from '../types';
import { 
  getLaneLength, 
  getSharpestTurnAhead, 
  getCar2DPosition,
  resolveIntersectionPriority,
  checkCollision2D,
  applyRepulsionForce
} from '../lib/trafficUtils';
import { updateCarCollisionState, TransitionReservationSystem } from '../lib/collisionSystem';

export function useTrafficEngine(lanes: Lane[], isRunning: boolean, safetyLevel: 'min' | 'med' | 'max' = 'max') {
  const [cars, setCars] = useState<Car[]>([]);
  const [performance, setPerformance] = useState({ fps: 0, carCount: 0 });
  const lastTimeRef = useRef<number>(0);
  const spawnTimersRef = useRef<{ [laneId: string]: number }>({});
  const requestRef = useRef<number>(null);
  const reservationSystemRef = useRef(new TransitionReservationSystem());

  const update = useCallback((time: number) => {
    if (lastTimeRef.current === 0) {
      lastTimeRef.current = time;
      requestRef.current = requestAnimationFrame(update);
      return;
    }

    const deltaTime = (time - lastTimeRef.current) / 1000; // in seconds
    lastTimeRef.current = time;

    if (!isRunning) {
      requestRef.current = requestAnimationFrame(update);
      return;
    }

    // Safety Level Multipliers
    const safetyLevels = {
      min: 0.4,
      med: 0.7,
      max: 1.0
    };
    const safetyMult = safetyLevels[safetyLevel];

    setCars(prevCars => {
      // 1. Create a workspace (shallow copies of cars to modify properties)
      const workspace = prevCars.map(c => ({ ...c }));
      
      // Pass 1: Lane Change Decisions
      // Cars decide if they merge based on previous frame's state
      workspace.forEach(car => {
        if (!isRunning) return;
        
        const lane = lanes.find(l => l.id === car.laneId);
        if (!lane || lane.points.length < 2) return;

        if (lane.connections && lane.connections.length > 0) {
          for (const conn of lane.connections) {
            const transitionId = `${lane.id}-${conn.targetLaneId}-${conn.atProgress}`;
            
            const decisionThreshold = 0.03; 
            if (Math.abs(car.progress - conn.atProgress) < decisionThreshold && car.lastTransitionPoint !== transitionId) {
              if (car.switchIntentId === undefined) {
                if (Math.random() < conn.probability) {
                  car.switchIntentId = transitionId;
                } else {
                  car.lastTransitionPoint = transitionId;
                  car.switchIntentId = null;
                }
              }
            }

            if (car.switchIntentId === transitionId) {
              const targetLane = lanes.find(l => l.id === conn.targetLaneId);
              if (!targetLane) continue;

              const targetLaneLength = getLaneLength(targetLane.points);

              // Use collision system state for transition decision
              const { canTransition } = updateCarCollisionState(car, workspace, lanes, reservationSystemRef.current);
              
              if (!canTransition) continue;

              // Check if space is already reserved by someone else
              const isSpaceReserved = reservationSystemRef.current.isSpaceReserved(targetLane.id, conn.targetProgress, car.id);
              if (isSpaceReserved) continue;

              const targetLaneCarsPrev = prevCars.filter(c => c.laneId === targetLane.id);
              const targetLaneCarsNow = workspace.filter(c => c.laneId === targetLane.id && c.id !== car.id);
              
              // Extreme Merge Safety Check
              const isBlocked = [...targetLaneCarsPrev, ...targetLaneCarsNow].some(c => {
                const distInTarget = (c.progress - conn.targetProgress) * targetLaneLength;
                
                // 1. Resolve Priority using the new deterministic helper
                const priority = resolveIntersectionPriority(car, c, {
                   atProgress: conn.atProgress,
                   targetProgress: conn.targetProgress,
                   distance: 0 // Not used by the priority helper
                });

                const IHavePriority = priority === 'A'; // car is 'A' in the priority helper
                const mergerDistToPoint = Math.abs(car.progress - conn.atProgress) * targetLaneLength;
                
                if (IHavePriority && mergerDistToPoint < 100) return false;

                // If car is ahead, we need space for our front + their rear
                // Scaling with safetyMult
                const requiredAhead = car.length * (1.1 + (0.9 * safetyMult));
                if (distInTarget > 0) return distInTarget < requiredAhead;
                
                // High occupancy gap to prevent clipping sides
                if (Math.abs(distInTarget) < car.length * 1.5) return true;

                const safetyFactor = Math.max(1.1 + safetyMult, (0.8 + safetyMult) + (c.speed / (40 / safetyMult)));
                return Math.abs(distInTarget) < car.length * safetyFactor;
              });

              if (!isBlocked) {
                // Reserve space before transitioning
                reservationSystemRef.current.reserveSpace(car.id, targetLane.id, conn.targetProgress);

                const oldLaneId = car.laneId;
                const oldProgress = car.progress;
                
                car.laneId = conn.targetLaneId;
                car.progress = conn.targetProgress;
                car.lastTransitionPoint = transitionId;
                car.switchIntentId = undefined;
                
                car.transition = {
                  fromLaneId: oldLaneId,
                  fromProgress: oldProgress,
                  toLaneId: car.laneId,
                  toProgress: car.progress,
                  progress: 0
                };
              }
            }
          }
        }
      });

      // Pass 2: Physics / Speed Planning
      // Pre-calculate 2D positions for all cars for global collision checking
      const carPositions = new Map<string, {x: number, y: number, angle: number}>();
      workspace.forEach(c => {
        carPositions.set(c.id, getCar2DPosition(c, lanes));
      });

      // Every car plans its desired speed based on the newly decided lane positions
      workspace.forEach(car => {
        if (!isRunning) return;

        const lane = lanes.find(l => l.id === car.laneId);
        if (!lane || lane.points.length < 2) return;
        const laneLength = getLaneLength(lane.points);

        // Integration with new collision logic
        const { shouldBrake, targetSpeed: collisionTargetSpeed, canTransition } = updateCarCollisionState(car, workspace, lanes, reservationSystemRef.current);
        
        let desiredSpeed = collisionTargetSpeed;

        // Apply lane speed limits and curvature if we're not forced to stop
        if (desiredSpeed > 10) {
          const laneDetails = lanes.find(l => l.id === car.laneId);
          if (laneDetails) {
            const laneLength_ = getLaneLength(laneDetails.points);
            const fluctuation = Math.sin(time / 1000 + car.id.length) * 5; 
            const baseDesiredSpeed = Math.max(10, car.targetSpeed + fluctuation);

            const lookAheadDistance = 120;
            const lookAheadFraction = lookAheadDistance / laneLength_;
            const sharpestTurn = getSharpestTurnAhead(laneDetails.points, car.progress, car.progress + lookAheadFraction);
            
            let curvatureMultiplier = 1.0;
            if (sharpestTurn > 45) {
              curvatureMultiplier = Math.max(0.2, 1.0 - (sharpestTurn / 120));
            }
            desiredSpeed = Math.min(desiredSpeed, baseDesiredSpeed * curvatureMultiplier);
          }
        }

        // Anti-Fusing with Repulsion
        workspace.forEach(other => {
          if (other.id === car.id) return;
          const repulsion = applyRepulsionForce(car, other, lanes);
          if (repulsion.speedAdjustment !== 0) {
             desiredSpeed = Math.max(0, desiredSpeed + repulsion.speedAdjustment);
             car.lateralOffset += repulsion.lateralPush;
             car.lateralOffset = Math.max(-15, Math.min(15, car.lateralOffset));
          }
        });

        const accelRate = 200; 
        if (car.speed < desiredSpeed) {
          car.speed = Math.min(desiredSpeed, car.speed + accelRate * deltaTime);
        } else if (car.speed > desiredSpeed) {
          // Use Emergency Braking (4x power) when trying to avoid a collision
          const decelRate = desiredSpeed === 0 ? 800 : 200;
          car.speed = Math.max(desiredSpeed, car.speed - decelRate * deltaTime);
        }
      });

      // Pass 3: Integration (Movement)
      workspace.forEach(car => {
        if (!isRunning) return;
        const lane = lanes.find(l => l.id === car.laneId);
        if (!lane) return;
        const laneLength = getLaneLength(lane.points);
        
        car.progress += (car.speed * deltaTime) / laneLength;

        if (car.transition) {
          const transitionSpeed = Math.max(0.5, car.speed / 40); 
          car.transition.progress += deltaTime * transitionSpeed;
          if (car.transition.progress >= 1) {
            car.transition = null;
            // Clear reservation after completing transition
            reservationSystemRef.current.clearCarReservations(car.id);
          }
        }
      });

      const filteredCars = workspace.filter(car => {
        // Normal removal at end of lane
        if (car.progress > 1) {
           // EXCEPTION: If they are actively waiting to merge, keep them around
           if (car.switchIntentId) return true;
           // Clear reservations when leaving simulation
           reservationSystemRef.current.clearCarReservations(car.id);
           return false;
        }
        return true;
      });

      // Spawn new cars
      lanes.forEach(lane => {
        if (lane.points.length < 2) return;
        
        if (!spawnTimersRef.current[lane.id]) {
          spawnTimersRef.current[lane.id] = 0;
        }

        spawnTimersRef.current[lane.id] += deltaTime;
        const spawnInterval = 1 / (lane.carsPerSecond || 0.0001); 
        
        if (spawnTimersRef.current[lane.id] >= spawnInterval) {
          const laneLength = getLaneLength(lane.points);
          
          const slot = Math.floor(Math.random() * lane.width);
          const slotSpacing = 28;
          const lateralOffset = (slot - (lane.width - 1) / 2) * slotSpacing;

          const startProgress = lane.spawnProgress || 0;
          const laneCars = filteredCars.filter(c => c.laneId === lane.id && Math.abs(c.lateralOffset - lateralOffset) < 5);
          
          const carWidth = 18;
          const carLength = 36;
          const requiredSpace = carLength * 2.0;

          const isBlocked = laneCars.some(c => Math.abs(c.progress - startProgress) * laneLength < requiredSpace);

          if (!isBlocked) {
            spawnTimersRef.current[lane.id] -= spawnInterval;
            
            // Randomly vary the target speed (e.g. 85% to 115% of lane speed)
            const speedVariance = 0.85 + Math.random() * 0.3;
            const targetSpeed = lane.speed * speedVariance;

            filteredCars.push({
              id: Math.random().toString(36).substr(2, 9),
              laneId: lane.id,
              progress: startProgress,
              speed: targetSpeed * 0.4, // Spawn with some initial momentum 
              targetSpeed: targetSpeed,
              color: `hsl(${Math.random() * 360}, 70%, 55%)`,
              width: carWidth,
              length: carLength,
              lateralOffset
            });
          } else {
            spawnTimersRef.current[lane.id] = Math.min(spawnTimersRef.current[lane.id], spawnInterval);
          }
        }
      });

      return filteredCars;
    });

    const fps = Math.round(1 / deltaTime);
    setPerformance({ fps, carCount: cars.length });

    requestRef.current = requestAnimationFrame(update);
  }, [lanes, isRunning, cars.length]);

  useEffect(() => {
    requestRef.current = requestAnimationFrame(update);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [update]);

  return { cars, ...performance, reservationSystem: reservationSystemRef.current };
}
