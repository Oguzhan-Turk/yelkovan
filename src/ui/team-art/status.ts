import { CONFIG } from '../../engine';
import { clamp01, type Rgb } from '../scene/paint';

/** Colours of the floors, lowest first. Clear of the status colours amber, red and green. */
export const FLOOR_COLORS = ['#6fb7ff', '#b9a2ff', '#c3dc6a', '#ff9fc6'] as const;

export const floorColor = (index: number): string => FLOOR_COLORS[index % FLOOR_COLORS.length]!;

export type FloorStatus = 'healthy' | 'troubled' | 'critical' | 'fallen';

/** Below these shares of the way from the fall to a full meter the light changes. */
const TROUBLED = 0.55;
const CRITICAL = 0.22;

/** 1 with a full meter, 0 at the line where a floor falls. */
export function floorHealth(meter: number): number {
  const { max, floor } = CONFIG.meter;
  return clamp01((meter - floor) / (max - floor));
}

/** `meter` in thousandths of a percent, as the engine counts it. */
export function floorStatus(meter: number, fallen = false): FloorStatus {
  if (fallen || meter < CONFIG.meter.floor) return 'fallen';
  const health = floorHealth(meter);
  return health > TROUBLED ? 'healthy' : health > CRITICAL ? 'troubled' : 'critical';
}

export interface StatusLook {
  /** Light in the room, at the ceiling and at the floor. */
  readonly top: Rgb;
  readonly low: Rgb;
  /** Light that falls out of the window. */
  readonly spill: Rgb;
  readonly spillStrength: number;
  /** Numbers and bars. */
  readonly ink: string;
}

export const STATUS_LOOK: Readonly<Record<FloorStatus, StatusLook>> = {
  healthy: { top: [255, 236, 178], low: [250, 183, 78], spill: [255, 192, 92], spillStrength: 0.34, ink: '#ffd98a' },
  troubled: { top: [255, 176, 74], low: [206, 112, 40], spill: [255, 150, 50], spillStrength: 0.24, ink: '#ffab4a' },
  critical: { top: [226, 66, 58], low: [92, 20, 34], spill: [255, 70, 60], spillStrength: 0.3, ink: '#ff8a83' },
  fallen: { top: [30, 39, 68], low: [18, 24, 46], spill: [0, 0, 0], spillStrength: 0, ink: '#8d9cc0' },
};
