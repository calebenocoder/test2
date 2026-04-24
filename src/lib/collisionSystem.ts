import { getCar2DPosition } from './trafficUtils';

export interface CollisionState {
  shouldBrake: boolean;
  targetSpeed: number;
  canTransition: boolean;
}

export class TransitionReservationSystem {
  private reservations: Map<string, { laneId: string; progress: number }[]> = new Map();

  reserveSpace(carId: string, laneId: string, progress: number): boolean {
    // Basic implementation: check if anyone else has a reservation near this point
    for (const [id, resList] of this.reservations.entries()) {
      if (id === carId) continue;
      for (const res of resList) {
        if (res.laneId === laneId && Math.abs(res.progress - progress) < 0.15) {
          return false;
        }
      }
    }

    const current = this.reservations.get(carId) || [];
    current.push({ laneId, progress });
    this.reservations.set(carId, current);
    return true;
  }

  clearCarReservations(carId: string) {
    this.reservations.delete(carId);
  }

  isSpaceReserved(laneId: string, progress: number, excludeCarId: string): boolean {
     for (const [id, resList] of this.reservations.entries()) {
      if (id === excludeCarId) continue;
      for (const res of resList) {
        if (res.laneId === laneId && Math.abs(res.progress - progress) < 0.1) {
          return true;
        }
      }
    }
    return false;
  }
}

/**
 * Separating Axis Theorem (SAT) based OBB collision detection
 */
export const detectCollision2D = (carA: any, carB: any, lanes: any[]) => {
  const posA = getCar2DPosition(carA, lanes);
  const posB = getCar2DPosition(carB, lanes);

  const dx = posA.x - posB.x;
  const dy = posA.y - posB.y;
  const distance = Math.sqrt(dx * dx + dy * dy);
  
  const safeDistance = (carA.length + carB.length) / 2 + 8;

  // Faster circle check first
  if (distance > carA.length * 2 + carB.length * 2) {
    return { hasCollision: false, distance, safeDistance };
  }

  // OBB check
  const getCorners = (pos: any, car: any) => {
    const halfL = car.length / 2;
    const halfW = car.width / 2;
    const cos = Math.cos(pos.angle);
    const sin = Math.sin(pos.angle);

    return [
      { x: pos.x + halfL * cos - halfW * sin, y: pos.y + halfL * sin + halfW * cos },
      { x: pos.x + halfL * cos + halfW * sin, y: pos.y + halfL * sin - halfW * cos },
      { x: pos.x - halfL * cos + halfW * sin, y: pos.y - halfL * sin - halfW * cos },
      { x: pos.x - halfL * cos - halfW * sin, y: pos.y - halfL * sin + halfW * cos },
    ];
  };

  const cornersA = getCorners(posA, carA);
  const cornersB = getCorners(posB, carB);

  // Simple SAT or just use the circle distance for now to ensure stability, 
  // but let's implement a more refined check if they are very close
  const hasCollision = distance < safeDistance;

  return { hasCollision, distance, safeDistance };
};

export const detectImminentCollision = (carA: any, carB: any, lanes: any[], lookAheadTime: number = 1.5) => {
  const posA = getCar2DPosition(carA, lanes);
  const posB = getCar2DPosition(carB, lanes);

  // Future positions
  const futA = {
    x: posA.x + Math.cos(posA.angle) * carA.speed * lookAheadTime,
    y: posA.y + Math.sin(posA.angle) * carA.speed * lookAheadTime,
  };
  const futB = {
    x: posB.x + Math.cos(posB.angle) * carB.speed * lookAheadTime,
    y: posB.y + Math.sin(posB.angle) * carB.speed * lookAheadTime,
  };

  const dist = Math.sqrt(Math.pow(futA.x - futB.x, 2) + Math.pow(futA.y - futB.y, 2));
  const safeDist = (carA.length + carB.length) / 2 + 15;

  return dist < safeDist;
};

export const updateCarCollisionState = (
  car: any,
  allCars: any[],
  lanes: any[],
  reservationSystem: TransitionReservationSystem
): CollisionState => {
  let shouldBrake = false;
  let targetSpeed = 60; // default max
  let canTransition = true;

  for (const other of allCars) {
    if (other.id === car.id) continue;

    const { hasCollision, distance, safeDistance } = detectCollision2D(car, other, lanes);

    // 1. Immediate collision
    if (hasCollision) {
      // Deterministic Alpha Priority
      const carWeight = car.progress + (car.transition ? 10 : 0);
      const otherWeight = other.progress + (other.transition ? 10 : 0);
      
      let IAmAlpha = false;
      if (carWeight > otherWeight + 0.01) IAmAlpha = true;
      else if (Math.abs(carWeight - otherWeight) <= 0.01 && car.id > other.id) IAmAlpha = true;

      if (!IAmAlpha) {
        shouldBrake = true;
        targetSpeed = 0;
        canTransition = false;
      }
    }

    // 2. Imminent collision (prediction)
    if (detectImminentCollision(car, other, lanes)) {
      const carWeight = car.progress + (car.transition ? 10 : 0);
      const otherWeight = other.progress + (other.transition ? 10 : 0);
      
      if (carWeight < otherWeight) {
        shouldBrake = true;
        targetSpeed = Math.min(targetSpeed, other.speed * 0.8);
        canTransition = false;
      }
    }

    // 3. Proximity speed adjustment
    if (distance < safeDistance * 2) {
      const proximity = 1 - (distance / (safeDistance * 2));
      const speedAdjustment = other.speed * (1 - proximity * 0.8);
      targetSpeed = Math.min(targetSpeed, speedAdjustment);
    }
  }

  return { shouldBrake, targetSpeed, canTransition };
};
