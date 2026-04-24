/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect, useState } from 'react';
import { Lane, Car, Point } from '../types';
import { getLaneLength, getPointAtProgress, findIntersectionPoints, getCar2DPosition } from '../lib/trafficUtils';
import { renderDebugLayer } from '../lib/debugVisualizer';
import { updateCarCollisionState } from '../lib/collisionSystem';

interface SimulationCanvasProps {
  backgroundImg: string | null;
  carImg: string | null;
  lanes: Lane[];
  cars: Car[];
  onClick: (x: number, y: number) => void;
  addingLaneStep: { points: Point[] } | null;
  selectedLaneId: string | null;
  reservationSystem: any;
}

const SimulationCanvas: React.FC<SimulationCanvasProps> = ({
  backgroundImg,
  carImg,
  lanes,
  cars,
  onClick,
  addingLaneStep,
  selectedLaneId,
  reservationSystem,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [bgImageObj, setBgImageObj] = useState<HTMLImageElement | null>(null);
  const [carImageObj, setCarImageObj] = useState<HTMLImageElement | null>(null);
  const mouseRef = useRef({ x: 0, y: 0 });
  const [debugMode, setDebugMode] = useState(false);
  
  // Use refs for values that change every frame to avoid restarting the loop
  const carsRef = useRef(cars);
  const lanesRef = useRef(lanes);
  const addingLaneStepRef = useRef(addingLaneStep);
  const selectedLaneIdRef = useRef(selectedLaneId);
  const debugModeRef = useRef(debugMode);

  useEffect(() => { carsRef.current = cars; }, [cars]);
  useEffect(() => { lanesRef.current = lanes; }, [lanes]);
  useEffect(() => { addingLaneStepRef.current = addingLaneStep; }, [addingLaneStep]);
  useEffect(() => { selectedLaneIdRef.current = selectedLaneId; }, [selectedLaneId]);
  useEffect(() => { debugModeRef.current = debugMode; }, [debugMode]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'd' || e.key === 'D') {
        setDebugMode(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  // Load images
  useEffect(() => {
    if (backgroundImg) {
      const img = new Image();
      img.src = backgroundImg;
      img.onload = () => setBgImageObj(img);
    }
  }, [backgroundImg]);

  useEffect(() => {
    if (carImg) {
      const img = new Image();
      img.src = carImg;
      img.onload = () => setCarImageObj(img);
    } else {
      setCarImageObj(null);
    }
  }, [carImg]);

  // Handle Resize
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      if (entries[0]) {
        const rect = entries[0].contentRect;
        setDimensions({ width: rect.width, height: rect.height });
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // Mouse tracker
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      mouseRef.current = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  // Drawing Loop
  useEffect(() => {
    if (dimensions.width === 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let stayAlive = true;

    const render = () => {
      if (!stayAlive) return;

      ctx.clearRect(0, 0, dimensions.width, dimensions.height);

      // 1. Draw Background
      if (bgImageObj) {
        const imgRatio = bgImageObj.width / bgImageObj.height;
        const canvasRatio = dimensions.width / dimensions.height;
        let dWidth, dHeight, dX, dY;

        if (imgRatio > canvasRatio) {
          dHeight = dimensions.height;
          dWidth = dimensions.height * imgRatio;
          dX = (dimensions.width - dWidth) / 2;
          dY = 0;
        } else {
          dWidth = dimensions.width;
          dHeight = dimensions.width / imgRatio;
          dX = 0;
          dY = (dimensions.height - dHeight) / 2;
        }
        ctx.drawImage(bgImageObj, dX, dY, dWidth, dHeight);
      } else {
        // Blueprint Grid Style - Slightly darker for better visibility
        ctx.fillStyle = '#f1f5f9'; // Slate-100
        ctx.fillRect(0, 0, dimensions.width, dimensions.height);

        // Major Grid Lines & Labels
        ctx.strokeStyle = '#cbd5e1'; // Slate-300
        ctx.lineWidth = 1;
        ctx.fillStyle = '#64748b'; // Slate-500
        ctx.font = 'bold 9px JetBrains Mono, monospace';
        ctx.textAlign = 'left';

        for (let x = 0; x <= dimensions.width; x += 100) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, dimensions.height);
          ctx.stroke();
          if (x > 0) ctx.fillText(`${x}px`, x + 4, 12);
        }
        for (let y = 0; y <= dimensions.height; y += 100) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(dimensions.width, y);
          ctx.stroke();
          if (y > 0) ctx.fillText(`${y}px`, 4, y - 4);
        }

        // Minor Grid Lines
        ctx.strokeStyle = '#e2e8f0'; // Slate-200
        ctx.lineWidth = 0.5;
        for (let x = 0; x < dimensions.width; x += 20) {
          if (x % 100 === 0) continue;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, dimensions.height);
          ctx.stroke();
        }
        for (let y = 0; y < dimensions.height; y += 20) {
          if (y % 100 === 0) continue;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(dimensions.width, y);
          ctx.stroke();
        }
      }

      // 2. Draw Lanes
      lanesRef.current.forEach((lane) => {
        if (lane.points.length < 2) return;
        const isSelected = lane.id === selectedLaneIdRef.current;
        
        ctx.beginPath();
        ctx.moveTo(lane.points[0].x, lane.points[0].y);
        for (let i = 1; i < lane.points.length; i++) {
          ctx.lineTo(lane.points[i].x, lane.points[i].y);
        }
        
        ctx.strokeStyle = isSelected ? 'rgba(20, 20, 20, 0.5)' : 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = lane.width * 28; // Scale visual width by car capacity
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();

        // Draw arrows along the path for direction
        if (isSelected) {
          const totalLength = getLaneLength(lane.points);
          const arrowSpacing = 60; // Space between arrows
          const numArrows = Math.max(1, Math.floor(totalLength / arrowSpacing));
          
          for (let i = 0; i < numArrows; i++) {
            const dist = (i + 0.5) * (totalLength / numArrows);
            const pos = getPointAtProgress(lane.points, dist / totalLength);
            let angle = pos.angle;
            if (lane.direction === -1) angle += Math.PI;

            ctx.save();
            ctx.translate(pos.x, pos.y);
            ctx.rotate(angle);
            ctx.beginPath();
            ctx.moveTo(-8, -6);
            ctx.lineTo(4, 0);
            ctx.lineTo(-8, 6);
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 3;
            ctx.lineCap = 'round';
            ctx.stroke();
            ctx.restore();
          }
        } else {
          // Subtle single arrow for non-selected lanes
          const midIdx = Math.floor(lane.points.length / 2);
          const p1 = lane.points[midIdx - 1];
          const p2 = lane.points[midIdx];
          let angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
          if (lane.direction === -1) angle += Math.PI;

          ctx.save();
          ctx.translate((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.moveTo(-6, -4);
          ctx.lineTo(0, 0);
          ctx.lineTo(-6, 4);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }
      });

      // 2.1 Draw Intersection Markers for Selected Lane
      const selectedLane = lanesRef.current.find(l => l.id === selectedLaneIdRef.current);
      if (selectedLane) {
        lanesRef.current.forEach(otherLane => {
          if (otherLane.id === selectedLane.id) return;
          const intersections = findIntersectionPoints(selectedLane.points, otherLane.points, 40);
          intersections.forEach(intersection => {
            const pos = getPointAtProgress(selectedLane.points, intersection.atProgress);
            
            // Outer glow
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, 12, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(99, 102, 241, 0.2)';
            ctx.fill();

            // Inner point
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#6366F1';
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.fill();
            ctx.stroke();

            // Label
            ctx.fillStyle = '#1e293b';
            ctx.font = 'bold 10px Inter';
            ctx.textAlign = 'center';
            ctx.fillText('SWITCH ZONE', pos.x, pos.y - 18);
          });
        });

        // 2.2 Draw Spawn Point Marker
        if (selectedLane.spawnProgress > 0) {
          const spawnPos = getPointAtProgress(selectedLane.points, selectedLane.spawnProgress);
          // Pulse effect using time
          const pulse = Math.sin(Date.now() / 200) * 2;
          
          ctx.beginPath();
          ctx.arc(spawnPos.x, spawnPos.y, 8 + pulse, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(244, 63, 94, 0.3)';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(spawnPos.x, spawnPos.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#f43f5e';
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 2;
          ctx.fill();
          ctx.stroke();
          
          ctx.fillStyle = '#f43f5e';
          ctx.font = 'bold 9px Inter';
          ctx.textAlign = 'center';
          ctx.fillText('SPAWN PORTAL', spawnPos.x, spawnPos.y + 18);
        }
      }

      // 3. Adding Preview
      if (addingLaneStepRef.current && addingLaneStepRef.current.points.length > 0) {
        ctx.beginPath();
        const pts = addingLaneStepRef.current.points;
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.lineTo(mouseRef.current.x, mouseRef.current.y);
        ctx.strokeStyle = 'rgba(20, 20, 20, 0.8)';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 4. Draw Cars
      carsRef.current.forEach((car) => {
        const lane = lanesRef.current.find((l) => l.id === car.laneId);
        if (!lane || lane.points.length < 2) return;

        const { x: drawX, y: drawY, angle: drawAngle } = getCar2DPosition(car, lanesRef.current);

        ctx.save();
        ctx.translate(drawX, drawY);
        ctx.rotate(drawAngle);

        if (carImageObj) {
          ctx.drawImage(carImageObj, -car.length / 2, -car.width / 2, car.length, car.width);
        } else {
          // Shadow
          ctx.shadowBlur = 4;
          ctx.shadowColor = 'rgba(0,0,0,0.1)';
          ctx.shadowOffsetY = 2;

          // Body
          ctx.fillStyle = car.color;
          ctx.beginPath();
          ctx.roundRect(-car.length / 2, -car.width / 2, car.length, car.width, 4);
          ctx.fill();
          
          ctx.shadowBlur = 0;
          ctx.shadowColor = 'transparent';

          // Windshield / Windows
          ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
          // Front windshield
          ctx.fillRect(car.length * 0.1, -car.width * 0.35, car.length * 0.15, car.width * 0.7);
          // Rear window
          ctx.fillRect(-car.length * 0.25, -car.width * 0.3, car.length * 0.1, car.width * 0.6);

          // Headlights (facing direction of angle)
          ctx.fillStyle = '#fff9c4';
          ctx.fillRect(car.length / 2 - 3, -car.width / 2 + 2, 4, 4);
          ctx.fillRect(car.length / 2 - 3, car.width / 2 - 6, 4, 4);

          // Braking effect
          if (car.speed < 10) {
             ctx.fillStyle = '#f44336';
             ctx.fillRect(-car.length / 2 - 1, -car.width / 2 + 2, 2, 4);
             ctx.fillRect(-car.length / 2 - 1, car.width / 2 - 6, 2, 4);
          }
        }
        ctx.restore();
      });

      // 8. Debug Layer
      if (debugModeRef.current) {
        renderDebugLayer(
          ctx,
          carsRef.current,
          lanesRef.current,
          updateCarCollisionState,
          reservationSystem,
          true
        );
      }

      requestAnimationFrame(render);
    };

    const animReq = requestAnimationFrame(render);
    return () => {
      stayAlive = false;
      cancelAnimationFrame(animReq);
    };
  }, [dimensions, bgImageObj, carImageObj]);

  return (
    <div ref={containerRef} className="w-full h-full flex items-center justify-center overflow-hidden bg-slate-100">
      <div className="relative shadow-[0_32px_64px_-16px_rgba(0,0,0,0.1)] bg-white rounded-[32px] overflow-hidden border-8 border-white" style={{ width: dimensions.width, height: dimensions.height }}>
        <canvas
          ref={canvasRef}
          width={dimensions.width}
          height={dimensions.height}
          onClick={(e) => {
            const rect = canvasRef.current?.getBoundingClientRect();
            if (rect) onClick(e.clientX - rect.left, e.clientY - rect.top);
          }}
          className="cursor-crosshair block"
        />
        {!backgroundImg && lanes.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none flex-col gap-6">
            <div className="absolute inset-0 opacity-5" style={{ backgroundImage: 'radial-gradient(#6366F1 2px, transparent 2px)', backgroundSize: '40px 40px' }}></div>
            <div className="text-center space-y-2 relative">
              <span className="text-[11px] uppercase font-bold tracking-[0.2em] text-slate-800">Map Visualizer Engine</span>
              <p className="text-[9px] uppercase font-bold tracking-widest text-indigo-400">Click to add path nodes | Enter to finish</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SimulationCanvas;
