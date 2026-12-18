/*
 * Dens-UI Pro motion kit: the maths. No DOM, no React, so it can be unit tested
 * and reused by every Pro component that moves.
 */

export interface SpringConfig {
  stiffness: number
  damping: number
  mass?: number
  /** Distance from the target under which the spring may stop. Default 0.01. */
  restDelta?: number
  /** Speed (units per second) under which the spring may stop. Default 0.05. */
  restSpeed?: number
}

/** The Dens-UI presets. Snappy for things the hand let go of, gentle for layout, bouncy only for playful moments. */
export const SPRINGS = {
  snappy: { stiffness: 420, damping: 40 },
  gentle: { stiffness: 220, damping: 30 },
  bouncy: { stiffness: 380, damping: 20 },
} as const satisfies Record<string, SpringConfig>

export interface SpringState {
  value: number
  velocity: number
}

/** Largest integration step; smaller steps keep stiff springs stable at low frame rates. */
const MAX_STEP = 1 / 240

/** Advance a spring towards `target` by `dt` seconds (semi-implicit Euler, sub-stepped). */
export function stepSpring(state: SpringState, target: number, config: SpringConfig, dt: number): SpringState {
  const mass = config.mass ?? 1
  let { value, velocity } = state
  let left = Math.min(dt, 0.064) // a long pause (tab switch) must not launch the spring
  while (left > 0) {
    const h = Math.min(MAX_STEP, left)
    const force = -config.stiffness * (value - target) - config.damping * velocity
    velocity += (force / mass) * h
    value += velocity * h
    left -= h
  }
  return { value, velocity }
}

export function isAtRest(state: SpringState, target: number, config: SpringConfig) {
  return Math.abs(state.value - target) < (config.restDelta ?? 0.01) && Math.abs(state.velocity) < (config.restSpeed ?? 0.05)
}

/**
 * Resistance past an edge, like iOS scroll views: the further you pull, the less it moves.
 * `overshoot` is how far past the edge the pointer is, `dimension` the size of the thing.
 */
export function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  if (dimension <= 0) return 0
  const sign = Math.sign(overshoot)
  const d = Math.abs(overshoot)
  return sign * ((d * dimension * constant) / (dimension + constant * d))
}

/** Where a thrown value would come to rest, for picking a snap point from a fling. */
export function project(value: number, velocity: number, seconds = 0.2) {
  return value + velocity * seconds
}

export interface Sample {
  t: number
  x: number
}

/** Velocity in units per second over the last `windowMs` of pointer samples. */
export function velocityFromSamples(samples: Sample[], windowMs = 100) {
  if (samples.length < 2) return 0
  const last = samples[samples.length - 1]
  let first = samples[samples.length - 2]
  for (let i = samples.length - 2; i >= 0; i--) {
    if (last.t - samples[i].t > windowMs) break
    first = samples[i]
  }
  const dt = last.t - first.t
  if (dt <= 0) return 0
  return ((last.x - first.x) / dt) * 1000
}

/** Index of the value in `values` closest to `x`. */
export function nearestIndex(values: readonly number[], x: number) {
  let best = 0
  for (let i = 1; i < values.length; i++) if (Math.abs(values[i] - x) < Math.abs(values[best] - x)) best = i
  return best
}

export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
