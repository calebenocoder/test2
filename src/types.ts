/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Point {
  x: number;
  y: number;
}

export interface LaneConnection {
  targetLaneId: string;
  probability: number; // 0 to 1
  atProgress: number; // 0 to 1 along the source lane where switch happens
  targetProgress: number; // 0 to 1 along the target lane where the car enters
}

export interface Lane {
  id: string;
  points: Point[];
  width: number; // Lane capacity (number of cars side-by-side)
  speed: number; // Target speed in pixels per second
  carsPerSecond: number; 
  direction: 1 | -1;
  name: string;
  connections: LaneConnection[];
  spawnProgress: number; // 0 to 1 where cars appear
}

export interface Car {
  id: string;
  laneId: string;
  progress: number; // 0 to 1 along the lane
  speed: number;
  targetSpeed: number; // The individual target speed for this car (includes variation)
  color: string;
  width: number;
  length: number;
  lateralOffset: number; // Lateral position within lane (-1 to 1 range across the lane width)
  lastTransitionPoint?: string; // ID of connection to prevent infinite switching at same spot
  switchIntentId?: string | null; // ID of the connection the car decided to take
  transition?: {
    fromLaneId: string;
    fromProgress: number;
    toLaneId: string;
    toProgress: number;
    progress: number; // 0 to 1 merging animation progress
  } | null;
}

export interface SimulationState {
  isRunning: boolean;
  backgroundImg: string | null;
  carImg: string | null;
  lanes: Lane[];
  fps: number;
  carCount: number;
  safetyLevel: 'min' | 'med' | 'max';
}
