import { Point } from '../types';

export const getLaneLength = (points: Point[]) => {
  let length = 0;
  for (let i = 0; i < points.length - 1; i++) {
    length += Math.sqrt(
      Math.pow(points[i + 1].x - points[i].x, 2) + Math.pow(points[i + 1].y - points[i].y, 2)
    );
  }
  return length;
};

export const getPointAtProgress = (points: Point[], progress: number) => {
  if (points.length === 0) return { x: 0, y: 0, angle: 0 };
  if (points.length === 1) return { ...points[0], angle: 0 };
  
  const segmentLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const d = Math.sqrt(Math.pow(points[i + 1].x - points[i].x, 2) + Math.pow(points[i + 1].y - points[i].y, 2));
    segmentLengths.push(d);
    totalLength += d;
  }

  const targetDist = progress * totalLength;
  let currentDist = 0;

  for (let i = 0; i < segmentLengths.length; i++) {
    const d = segmentLengths[i];
    if (currentDist + d >= targetDist || i === segmentLengths.length - 1) {
      const segmentProgress = d === 0 ? 0 : Math.min(1, Math.max(0, (targetDist - currentDist) / d));
      const p1 = points[i];
      const p2 = points[i + 1];
      return {
        x: p1.x + (p2.x - p1.x) * segmentProgress,
        y: p1.y + (p2.y - p1.y) * segmentProgress,
        angle: Math.atan2(p2.y - p1.y, p2.x - p1.x)
      };
    }
    currentDist += d;
  }

  return { x: points[points.length - 1].x, y: points[points.length - 1].y, angle: 0 };
};

export interface Intersection {
  atProgress: number;
  targetProgress: number;
  distance: number;
}

export const getSharpestTurnAhead = (points: Point[], startProgress: number, endProgress: number): number => {
  if (points.length < 3) return 0;

  const segmentLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const d = Math.sqrt(Math.pow(points[i + 1].x - points[i].x, 2) + Math.pow(points[i + 1].y - points[i].y, 2));
    segmentLengths.push(d);
    totalLength += d;
  }

  const startDist = startProgress * totalLength;
  const endDist = endProgress * totalLength;

  let maxAngle = 0;
  let currentDist = 0;

  // Check each node (where two segments meet)
  for (let i = 1; i < points.length - 1; i++) {
    currentDist += segmentLengths[i - 1];
    
    // If this node is within our look-ahead range
    if (currentDist >= startDist && currentDist <= endDist) {
      const pPrev = points[i - 1];
      const pCurr = points[i];
      const pNext = points[i + 1];

      const angle1 = Math.atan2(pCurr.y - pPrev.y, pCurr.x - pPrev.x);
      const angle2 = Math.atan2(pNext.y - pCurr.y, pNext.x - pCurr.x);

      let diff = Math.abs(angle1 - angle2);
      if (diff > Math.PI) diff = 2 * Math.PI - diff;

      if (diff > maxAngle) {
        maxAngle = diff;
      }
    }
  }

  return (maxAngle * 180) / Math.PI; // Return in degrees
};

export const findIntersectionPoints = (laneA: Point[], laneB: Point[], threshold: number = 20): Intersection[] => {
  const intersections: Intersection[] = [];
  const lenA = getLaneLength(laneA);
  const lenB = getLaneLength(laneB);
  
  if (lenA === 0 || lenB === 0) return [];

  // Sample points along both lanes
  const samplesA = 50;
  const samplesB = 50;

  for (let i = 0; i < samplesA; i++) {
    const progA = i / (samplesA - 1);
    const posA = getPointAtProgress(laneA, progA);

    for (let j = 0; j < samplesB; j++) {
      const progB = j / (samplesB - 1);
      const posB = getPointAtProgress(laneB, progB);

      const d = Math.sqrt(Math.pow(posA.x - posB.x, 2) + Math.pow(posA.y - posB.y, 2));
      if (d < threshold) {
        // Check if we already have a nearby intersection to avoid duplicates
        const existing = intersections.find(inter => 
          Math.abs(inter.atProgress - progA) < 0.1 || 
          Math.abs(inter.targetProgress - progB) < 0.1
        );

        if (!existing) {
          intersections.push({ atProgress: progA, targetProgress: progB, distance: d });
        } else if (d < existing.distance) {
          // Update to the closest point in this region
          existing.atProgress = progA;
          existing.targetProgress = progB;
          existing.distance = d;
        }
      }
    }
  }

  return intersections;
};

export const getCar2DPosition = (car: any, lanes: any[]) => {
  const lane = lanes.find(l => l.id === car.laneId);
  if (!lane || lane.points.length < 2) return { x: 0, y: 0, angle: 0 };

  let x: number, y: number, angle: number;
  let offsetX = 0, offsetY = 0;

  if (car.transition) {
    const fromLane = lanes.find(l => l.id === car.transition.fromLaneId);
    const toLane = lanes.find(l => l.id === car.transition.toLaneId);
    
    if (fromLane && toLane) {
      const t = car.transition.progress;
      const fromIsReverse = fromLane.direction === -1;
      const toIsReverse = toLane.direction === -1;

      const pA = getPointAtProgress(fromLane.points, fromIsReverse ? 1 - car.transition.fromProgress : car.transition.fromProgress);
      const pB = getPointAtProgress(toLane.points, toIsReverse ? 1 - car.progress : car.progress);
      
      x = pA.x + (pB.x - pA.x) * t;
      y = pA.y + (pB.y - pA.y) * t;
      
      let angleA = pA.angle;
      if (fromIsReverse) angleA += Math.PI;
      let angleB = pB.angle;
      if (toIsReverse) angleB += Math.PI;

      let angleDiff = angleB - angleA;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      angle = angleA + angleDiff * t;

      const perpAngle = angle + Math.PI / 2;
      offsetX = Math.cos(perpAngle) * car.lateralOffset;
      offsetY = Math.sin(perpAngle) * car.lateralOffset;
    } else {
      const isReverse = lane.direction === -1;
      const pos = getPointAtProgress(lane.points, isReverse ? 1 - car.progress : car.progress);
      x = pos.x; y = pos.y; angle = pos.angle;
      if (isReverse) angle += Math.PI;
      const perpAngle = angle + Math.PI / 2;
      offsetX = Math.cos(perpAngle) * car.lateralOffset;
      offsetY = Math.sin(perpAngle) * car.lateralOffset;
    }
  } else {
    const isReverse = lane.direction === -1;
    const pos = getPointAtProgress(lane.points, isReverse ? 1 - car.progress : car.progress);
    x = pos.x; y = pos.y; angle = pos.angle;
    if (isReverse) angle += Math.PI;
    const perpAngle = angle + Math.PI / 2;
    offsetX = Math.cos(perpAngle) * car.lateralOffset;
    offsetY = Math.sin(perpAngle) * car.lateralOffset;
  }

  return { x: x + offsetX, y: y + offsetY, angle };
};

export const resolveIntersectionPriority = (
  carA: any, 
  carB: any, 
  intersection: Intersection
): 'A' | 'B' => {
  // Rule 1: Who arrived/will arrive first has priority
  const timeToIntersectionA = (intersection.atProgress - carA.progress) / (carA.speed / 100 || 0.1);
  const timeToIntersectionB = (intersection.targetProgress - carB.progress) / (carB.speed / 100 || 0.1);
  
  if (Math.abs(timeToIntersectionA - timeToIntersectionB) > 0.5) {
    return timeToIntersectionA < timeToIntersectionB ? 'A' : 'B';
  }
  
  // Rule 2: Stable tie-breaker
  return carA.id < carB.id ? 'A' : 'B';
};

export const checkCollision2D = (carA: any, carB: any, lanes: any[]): boolean => {
  const posA = getCar2DPosition(carA, lanes);
  const posB = getCar2DPosition(carB, lanes);
  
  const dist = Math.sqrt(Math.pow(posA.x - posB.x, 2) + Math.pow(posA.y - posB.y, 2));
  
  // Safe distance is roughly one car length
  const safeDist = (carA.length + carB.length) / 2 * 0.95;
  return dist < safeDist;
};

export const applyRepulsionForce = (carA: any, carB: any, lanes: any[]) => {
  const posA = getCar2DPosition(carA, lanes);
  const posB = getCar2DPosition(carB, lanes);
  
  const dx = posA.x - posB.x;
  const dy = posA.y - posB.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  
  const criticalDist = (carA.length + carB.length) / 2 * 1.1;
  
  if (dist < criticalDist && dist > 0) {
    const force = (criticalDist - dist) / criticalDist;
    
    // Calculate angle between cars
    const angle = Math.atan2(dy, dx);
    const relAngle = angle - posA.angle;
    
    // Lateral push component
    const lateralPush = Math.sin(relAngle) * force * 5;
    const speedAdjustment = -Math.cos(relAngle) * force * 20;
    
    return { lateralPush, speedAdjustment };
  }
  
  return { lateralPush: 0, speedAdjustment: 0 };
};
