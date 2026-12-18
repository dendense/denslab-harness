/*
 * Size rules for resizable panels, kept apart from React so they can be tested.
 * Sizes are in CSS pixels. A collapsible panel snaps shut when it is dragged well below its minimum.
 */

export interface PanelLimits {
  min: number
  max: number
  /** Can the panel fold away (to a rail of `collapsedSize`, or to nothing)? */
  collapsible?: boolean
  /** Width when folded. Default 0. */
  collapsedSize?: number
}

export interface PanelState {
  size: number
  collapsed: boolean
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/**
 * The panel after a drag that moved its edge by `delta` pixels from where it started.
 * Pass the size the drag started from, not the live size, so the edge stays under the pointer.
 */
export function dragPanel(start: PanelState, delta: number, limits: PanelLimits): PanelState {
  const from = start.collapsed ? (limits.collapsedSize ?? 0) : start.size
  const raw = from + delta
  if (limits.collapsible) {
    const rail = limits.collapsedSize ?? 0
    // Fold once the edge passes halfway between the rail and the minimum.
    if (raw < rail + (limits.min - rail) / 2) return { size: start.size, collapsed: true }
  }
  return { size: clamp(raw, limits.min, limits.max), collapsed: false }
}

/**
 * The panel after a key press on its resize handle, as the ARIA window splitter pattern describes:
 * arrows step, Shift makes the step bigger, Home and End go to the limits, Enter folds and unfolds.
 * Returns null for keys the handle does not use. `dir` is 1 when the panel grows to the right.
 */
export function keyPanel(state: PanelState, key: string, limits: PanelLimits, opts: { step?: number; shift?: boolean; dir?: 1 | -1 } = {}): PanelState | null {
  const step = (opts.step ?? 16) * (opts.shift ? 4 : 1)
  const dir = opts.dir ?? 1
  const grow = (n: number): PanelState => {
    if (state.collapsed) return n > 0 ? { size: state.size, collapsed: false } : state
    const next = state.size + n
    if (limits.collapsible && n < 0 && state.size <= limits.min) return { size: state.size, collapsed: true }
    return { size: clamp(next, limits.min, limits.max), collapsed: false }
  }
  switch (key) {
    case "ArrowRight":
      return grow(step * dir)
    case "ArrowLeft":
      return grow(-step * dir)
    case "Home":
      return { size: limits.min, collapsed: false }
    case "End":
      return { size: limits.max, collapsed: false }
    case "Enter":
      return limits.collapsible ? { size: state.size, collapsed: !state.collapsed } : null
    default:
      return null
  }
}

/** The width the panel takes up on screen. */
export const shownSize = (state: PanelState, limits: PanelLimits) => (state.collapsed ? (limits.collapsedSize ?? 0) : state.size)

/** Reads a saved panel. Anything missing, broken or out of range falls back to the default. */
export function loadPanel(key: string | undefined, fallback: PanelState, limits: PanelLimits): PanelState {
  if (!key || typeof localStorage === "undefined") return fallback
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<PanelState> | null
    if (!raw || typeof raw.size !== "number" || !Number.isFinite(raw.size)) return fallback
    return { size: clamp(raw.size, limits.min, limits.max), collapsed: Boolean(raw.collapsed) && Boolean(limits.collapsible) }
  } catch {
    return fallback
  }
}

export function savePanel(key: string | undefined, state: PanelState) {
  if (!key || typeof localStorage === "undefined") return
  try {
    localStorage.setItem(key, JSON.stringify({ size: Math.round(state.size), collapsed: state.collapsed }))
  } catch {
    // Private mode or a full quota: the layout still works, it just is not remembered.
  }
}
