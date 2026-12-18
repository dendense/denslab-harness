import * as React from "react"

import { SPRINGS, isAtRest, stepSpring, velocityFromSamples, type Sample, type SpringConfig } from "./spring"

/*
 * Dens-UI Pro motion kit: hooks. Everything writes to the DOM through callbacks
 * instead of React state, so a moving sheet or indicator never re-renders its tree.
 */

const REDUCED = "(prefers-reduced-motion: reduce)"

function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia(REDUCED)
  mq.addEventListener("change", cb)
  return () => mq.removeEventListener("change", cb)
}

/** True when the user asked the system for less motion. */
export function useReducedMotion() {
  return React.useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => false
  )
}

export interface SpringController {
  get(): number
  velocity(): number
  /** Jump to a value with no motion. */
  set(value: number): void
  /** Animate to a target. Interrupting an animation keeps its velocity. */
  to(target: number, opts?: { velocity?: number; config?: SpringConfig; onRest?: () => void }): void
  stop(): void
  isAnimating(): boolean
}

/**
 * An imperative spring. `onUpdate` runs every frame with the current value;
 * write it to a style there. Under reduced motion `to()` jumps straight to the target.
 */
export function useSpring(onUpdate: (value: number) => void, initial = 0, config: SpringConfig = SPRINGS.snappy): SpringController {
  const reduced = useReducedMotion()
  const live = React.useRef({ onUpdate, config, reduced })
  live.current = { onUpdate, config, reduced }

  const ctrl = React.useRef<SpringController | null>(null)
  if (!ctrl.current) {
    let value = initial
    let velocity = 0
    let target = initial
    let frame = 0
    let last = 0
    let cfg: SpringConfig = config
    let rest: (() => void) | undefined

    const stop = () => {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
    }
    const tick = (now: number) => {
      const dt = last ? (now - last) / 1000 : 1 / 60
      last = now
      const next = stepSpring({ value, velocity }, target, cfg, dt)
      value = next.value
      velocity = next.velocity
      if (isAtRest(next, target, cfg)) {
        value = target
        velocity = 0
        frame = 0
        live.current.onUpdate(value)
        const done = rest
        rest = undefined
        done?.()
        return
      }
      live.current.onUpdate(value)
      frame = requestAnimationFrame(tick)
    }
    ctrl.current = {
      get: () => value,
      velocity: () => velocity,
      set(v) {
        stop()
        value = v
        target = v
        velocity = 0
        live.current.onUpdate(v)
      },
      to(t, opts) {
        target = t
        cfg = opts?.config ?? live.current.config
        if (opts?.velocity !== undefined) velocity = opts.velocity
        rest = opts?.onRest
        if (live.current.reduced) {
          stop()
          value = t
          velocity = 0
          live.current.onUpdate(t)
          const done = rest
          rest = undefined
          done?.()
          return
        }
        if (!frame) {
          last = 0
          frame = requestAnimationFrame(tick)
        }
      },
      stop,
      isAnimating: () => frame !== 0,
    }
  }
  React.useEffect(() => () => ctrl.current?.stop(), [])
  return ctrl.current
}

export interface DragInfo {
  /** Movement since the drag started, in px. */
  dx: number
  dy: number
  /** Pointer velocity in px per second. */
  vx: number
  vy: number
  event: PointerEvent
}

export interface DragOptions {
  /** Lock to one axis. A gesture that starts along the other axis is left to the browser (scrolling). */
  axis?: "x" | "y"
  /** Pixels before a press becomes a drag. Default 6. */
  threshold?: number
  enabled?: boolean
  /** Return false to ignore a press, for example one that starts in a text field. */
  shouldStart?: (event: PointerEvent) => boolean
  onStart?: (info: DragInfo) => void
  onMove?: (info: DragInfo) => void
  onEnd?: (info: DragInfo) => void
  /** The browser took the pointer (pointercancel) after the drag began. */
  onCancel?: () => void
}

const INTERACTIVE = "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='slider'], [data-no-drag]"

/** Ignore presses on text fields, sliders and anything marked data-no-drag. */
export function startsOnInteractive(e: PointerEvent) {
  return e.target instanceof Element && e.target.closest(INTERACTIVE) !== null
}

/**
 * Pointer drag with axis lock, a start threshold and release velocity.
 * Set `touch-action` on the element yourself (pan-y for a horizontal drag, none for free drags).
 * A click that ends a real drag is swallowed, so dragging a card does not also open it.
 */
export function useDrag(target: React.RefObject<HTMLElement | null> | HTMLElement | null, options: DragOptions) {
  const opts = React.useRef(options)
  opts.current = options
  const enabled = options.enabled ?? true
  // Pass the element itself (from a callback ref) when it mounts later than the component.
  const node = target && "current" in target ? null : target
  const ref = target && "current" in target ? target : null

  React.useEffect(() => {
    const el = node ?? ref?.current
    if (!el || !enabled) return
    let id: number | null = null
    let sx = 0
    let sy = 0
    let active = false
    let xs: Sample[] = []
    let ys: Sample[] = []

    const info = (e: PointerEvent): DragInfo => ({
      dx: e.clientX - sx,
      dy: e.clientY - sy,
      vx: velocityFromSamples(xs),
      vy: velocityFromSamples(ys),
      event: e,
    })
    const record = (e: PointerEvent) => {
      xs.push({ t: e.timeStamp, x: e.clientX })
      ys.push({ t: e.timeStamp, x: e.clientY })
      if (xs.length > 12) {
        xs = xs.slice(-12)
        ys = ys.slice(-12)
      }
    }
    const swallowClick = (e: MouseEvent) => {
      e.stopPropagation()
      e.preventDefault()
    }
    const reset = () => {
      id = null
      active = false
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
    }
    const down = (e: PointerEvent) => {
      if (id !== null || e.button !== 0) return
      if (opts.current.shouldStart && !opts.current.shouldStart(e)) return
      id = e.pointerId
      sx = e.clientX
      sy = e.clientY
      xs = []
      ys = []
      record(e)
      window.addEventListener("pointermove", move)
      window.addEventListener("pointerup", up)
      window.addEventListener("pointercancel", cancel)
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      record(e)
      const dx = e.clientX - sx
      const dy = e.clientY - sy
      if (!active) {
        const t = opts.current.threshold ?? 6
        if (Math.hypot(dx, dy) < t) return
        const axis = opts.current.axis
        if (axis === "x" && Math.abs(dy) > Math.abs(dx)) return reset()
        if (axis === "y" && Math.abs(dx) > Math.abs(dy)) return reset()
        active = true
        try {
          el.setPointerCapture(e.pointerId)
        } catch {
          /* the pointer may already be gone */
        }
        opts.current.onStart?.(info(e))
      }
      opts.current.onMove?.(info(e))
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      const was = active
      const i = info(e)
      reset()
      if (!was) return
      el.addEventListener("click", swallowClick, { capture: true, once: true })
      window.setTimeout(() => el.removeEventListener("click", swallowClick, { capture: true }), 0)
      opts.current.onEnd?.(i)
    }
    const cancel = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      const was = active
      reset()
      if (was) opts.current.onCancel?.()
    }
    el.addEventListener("pointerdown", down)
    return () => {
      el.removeEventListener("pointerdown", down)
      reset()
    }
  }, [ref, node, enabled])
}

/**
 * Keep something mounted while it animates out. `present` is true while mounted;
 * `state` is "open" from the frame after mount, and "closed" during the exit, so CSS
 * transitions keyed on data-state run both ways.
 */
export function usePresence(show: boolean, exitMs = 200) {
  const reduced = useReducedMotion()
  const [present, setPresent] = React.useState(show)
  const [state, setState] = React.useState<"open" | "closed">(show ? "open" : "closed")
  React.useEffect(() => {
    if (show) {
      setPresent(true)
      const f = requestAnimationFrame(() => setState("open"))
      return () => cancelAnimationFrame(f)
    }
    setState("closed")
    const t = window.setTimeout(() => setPresent(false), reduced ? 0 : exitMs)
    return () => window.clearTimeout(t)
  }, [show, exitMs, reduced])
  return { present, state }
}

/**
 * FLIP: when `key` changes, animate the element from where it was to where it is now,
 * using only transform. Good for reordered list items and moved panels.
 */
export function useFlip(ref: React.RefObject<HTMLElement | null>, key: unknown, opts: { duration?: number; easing?: string } = {}) {
  const reduced = useReducedMotion()
  const last = React.useRef<DOMRect | null>(null)
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const next = el.getBoundingClientRect()
    const prev = last.current
    last.current = next
    if (!prev || reduced || !next.width || !next.height) return
    const dx = prev.left - next.left
    const dy = prev.top - next.top
    const sx = prev.width / next.width
    const sy = prev.height / next.height
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) return
    el.animate([{ transformOrigin: "top left", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transformOrigin: "top left", transform: "none" }], {
      duration: opts.duration ?? 240,
      easing: opts.easing ?? "cubic-bezier(0.16, 1, 0.3, 1)",
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
}

/** Re-measure an element whenever its size changes. */
export function useElementSize<T extends HTMLElement>(ref: React.RefObject<T | null>) {
  const [size, setSize] = React.useState({ width: 0, height: 0 })
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const box = entry.borderBoxSize?.[0]
      const width = box ? box.inlineSize : entry.contentRect.width
      const height = box ? box.blockSize : entry.contentRect.height
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}
