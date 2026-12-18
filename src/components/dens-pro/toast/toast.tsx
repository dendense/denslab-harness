"use client"

import * as React from "react"
import { CheckIcon, LoaderCircleIcon, XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { startsOnInteractive, useDrag, useReducedMotion, useSpring } from "../motion-kit/hooks"
import { tt } from "@/lib/client/i18n"

/*
 * Toasts that stack, spread and can be thrown away.
 *  - Up to three at once. Collapsed, older toasts peek out behind the newest; hover,
 *    focus or a tap on the stack spreads them out.
 *  - Swipe sideways to dismiss. Timers pause while the stack is open, while a toast
 *    has focus and while the tab is hidden.
 *  - toast.promise() shows a loading toast and turns it into success or error.
 *  - Bottom left on wide screens, top centre on phones (clear of bottom sheets and tab bars).
 * Each toast is a status (an error is an alert), so screen readers hear it once, and again on update.
 */
export type ToastTone = "default" | "success" | "error" | "loading"

export interface ToastInput {
  title: string
  description?: string
  tone?: ToastTone
  action?: { label: string; onClick: () => void }
  /** ms. Default 5000, errors 8000, loading until updated. */
  duration?: number
}

type Message<T> = string | ToastInput | ((value: T) => string | ToastInput)

export interface ToastApi {
  (input: ToastInput): number
  dismiss(id: number): void
  update(id: number, patch: Partial<ToastInput>): void
  promise<T>(promise: Promise<T>, messages: { loading: string | ToastInput; success: Message<T>; error: Message<unknown> }): Promise<T>
}

interface Item extends ToastInput {
  id: number
  removing?: boolean
}

const MAX = 3
const GAP = 8
const PEEK = 12
const EXIT_MS = 220

const ToastContext = React.createContext<ToastApi | null>(null)

export function useToast() {
  const ctx = React.useContext(ToastContext)
  if (!ctx) throw new Error("useToast needs a <ToastProvider> above it")
  return ctx
}

function useWide() {
  return React.useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(min-width: 640px)")
      mq.addEventListener("change", cb)
      return () => mq.removeEventListener("change", cb)
    },
    () => window.matchMedia("(min-width: 640px)").matches,
    () => true
  )
}

function useDocumentHidden() {
  return React.useSyncExternalStore(
    (cb) => {
      document.addEventListener("visibilitychange", cb)
      return () => document.removeEventListener("visibilitychange", cb)
    },
    () => document.hidden,
    () => false
  )
}

const asInput = <T,>(m: Message<T>, value: T): ToastInput => {
  const r = typeof m === "function" ? m(value) : m
  return typeof r === "string" ? { title: r } : r
}

export function ToastProvider({ children, className }: { children: React.ReactNode; className?: string }) {
  const [items, setItems] = React.useState<Item[]>([])
  const [heights, setHeights] = React.useState<Record<number, number>>({})
  const [hovered, setHovered] = React.useState(false)
  const [focused, setFocused] = React.useState(false)
  const nextId = React.useRef(1)
  const wide = useWide()
  const hidden = useDocumentHidden()
  const edge = wide ? "bottom" : "top"

  const api = React.useMemo(() => {
    const dismiss = (id: number) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, removing: true } : x)))
    const push = ((input: ToastInput) => {
      const id = nextId.current++
      setItems((xs) => {
        const next = [{ ...input, id }, ...xs]
        let live = 0
        return next.map((x) => (x.removing ? x : ++live > MAX ? { ...x, removing: true } : x))
      })
      return id
    }) as ToastApi
    push.dismiss = dismiss
    push.update = (id, patch) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)))
    push.promise = (promise, m) => {
      const id = push({ ...asInput(m.loading, undefined), tone: "loading" })
      promise.then(
        (v) => push.update(id, { tone: "success", description: undefined, ...asInput(m.success, v) }),
        (e) => push.update(id, { tone: "error", description: undefined, ...asInput(m.error, e) })
      )
      return promise
    }
    return push
  }, [])

  // Remove toasts once their exit has played.
  React.useEffect(() => {
    if (!items.some((x) => x.removing)) return
    const t = window.setTimeout(() => {
      setItems((xs) => xs.filter((x) => !x.removing))
      setHeights((h) => {
        const keep = { ...h }
        for (const x of items) if (x.removing) delete keep[x.id]
        return keep
      })
    }, EXIT_MS)
    return () => window.clearTimeout(t)
  }, [items])

  const live = items.filter((x) => !x.removing)
  const expanded = (hovered || focused) && live.length > 1
  const onHeight = React.useCallback((id: number, h: number) => setHeights((hs) => (hs[id] === h ? hs : { ...hs, [id]: h })), [])

  const front = heights[live[0]?.id] ?? 0
  let acc = 0
  const offsets = new Map<number, number>()
  for (const x of live) {
    offsets.set(x.id, acc)
    acc += (heights[x.id] ?? 0) + GAP
  }
  const stackHeight = expanded ? Math.max(0, acc - GAP) : front + PEEK * Math.max(0, Math.min(live.length, MAX) - 1)

  return (
    <ToastContext.Provider value={api}>
      {children}
      <section aria-label="Notifications" className="contents">
        <ol
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
          onFocus={() => setFocused(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false)
          }}
          style={{ height: items.length ? stackHeight : 0 }}
          className={cn(
            "fixed inset-x-3 top-3 z-[60] mx-auto max-w-sm sm:inset-x-auto sm:left-4 sm:top-auto sm:bottom-4 sm:mx-0 sm:w-sm",
            !items.length && "pointer-events-none",
            className
          )}
        >
          {items.map((t) => {
            const index = live.indexOf(t)
            return (
              <Toast
                key={t.id}
                item={t}
                index={index < 0 ? 0 : index}
                edge={edge}
                expanded={expanded}
                offset={offsets.get(t.id) ?? 0}
                frontHeight={front}
                paused={expanded || hidden}
                onHeight={onHeight}
                dismiss={api.dismiss}
              />
            )
          })}
        </ol>
      </section>
    </ToastContext.Provider>
  )
}

interface ToastProps {
  item: Item
  index: number
  edge: "top" | "bottom"
  expanded: boolean
  offset: number
  frontHeight: number
  paused: boolean
  onHeight: (id: number, h: number) => void
  dismiss: (id: number) => void
}

function Toast({ item, index, edge, expanded, offset, frontHeight, paused, onHeight, dismiss }: ToastProps) {
  const reduced = useReducedMotion()
  const card = React.useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = React.useState(false)
  const [height, setHeight] = React.useState(0)
  const [focusWithin, setFocusWithin] = React.useState(false)
  const close = React.useCallback(() => dismiss(item.id), [dismiss, item.id])
  const tone = item.tone ?? "default"
  const ms = item.duration ?? (tone === "loading" ? Infinity : tone === "error" ? 8000 : 5000)

  React.useEffect(() => {
    const f = requestAnimationFrame(() => setMounted(true))
    return () => cancelAnimationFrame(f)
  }, [])

  React.useLayoutEffect(() => {
    const el = card.current
    if (!el) return
    const report = () => {
      setHeight(el.offsetHeight)
      onHeight(item.id, el.offsetHeight)
    }
    report()
    const ro = new ResizeObserver(report)
    ro.observe(el)
    return () => ro.disconnect()
  }, [item.id, onHeight])

  // The timer keeps what is left across pauses and restarts when the toast is updated.
  const remaining = React.useRef(ms)
  React.useEffect(() => {
    remaining.current = ms
  }, [ms, item.title, tone])
  React.useEffect(() => {
    if (paused || focusWithin || item.removing || !Number.isFinite(ms)) return
    const started = Date.now()
    const t = window.setTimeout(close, Math.max(0, remaining.current))
    return () => {
      window.clearTimeout(t)
      remaining.current -= Date.now() - started
    }
  }, [paused, focusWithin, item.removing, ms, item.title, tone, close])

  // Swipe sideways to dismiss.
  const swipe = useSpring((x) => {
    const el = card.current
    if (!el) return
    el.style.transform = x ? `translateX(${x}px)` : ""
    el.style.opacity = x ? String(Math.max(0, 1 - Math.abs(x) / 280)) : ""
  })
  useDrag(card, {
    axis: "x",
    shouldStart: (e) => !startsOnInteractive(e) && !(e.target instanceof Element && e.target.closest("button")),
    onStart: () => swipe.stop(),
    onMove: ({ dx }) => swipe.set(dx),
    onEnd: ({ dx, vx }) => {
      if (Math.abs(dx) > 90 || (Math.abs(vx) > 700 && Math.sign(vx) === Math.sign(dx))) {
        const out = Math.sign(dx || vx) * ((card.current?.offsetWidth ?? 360) + 40)
        swipe.to(out, { velocity: vx, config: { stiffness: 420, damping: 40, restDelta: 2, restSpeed: 40 }, onRest: close })
      } else swipe.to(0, { velocity: vx })
    },
    onCancel: () => swipe.to(0),
  })

  // Stack geometry. `inward` points from the screen edge into the page.
  const inward = edge === "bottom" ? -1 : 1
  const behind = !expanded && index > 0
  const y = !mounted ? -inward * (height + 24) : expanded ? inward * offset : inward * index * PEEK
  const scale = item.removing ? 0.94 : behind ? 1 - index * 0.05 : 1
  const cut = behind ? Math.max(0, height - frontHeight) : 0
  const clip = edge === "bottom" ? `inset(${cut}px -24px -24px -24px round 18px)` : `inset(-24px -24px ${cut}px -24px round 18px)`

  return (
    <li
      role={tone === "error" ? "alert" : "status"}
      aria-atomic="true"
      onFocus={() => setFocusWithin(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusWithin(false)
      }}
      style={{
        transform: `translateY(${y}px) scale(${scale})`,
        opacity: !mounted || item.removing || index >= MAX ? 0 : 1,
        clipPath: clip,
        zIndex: 100 - index,
        transformOrigin: edge === "bottom" ? "bottom center" : "top center",
        transition: reduced ? "opacity 150ms" : "transform 420ms cubic-bezier(0.16,1,0.3,1), opacity 200ms ease-out, clip-path 420ms cubic-bezier(0.16,1,0.3,1)",
      }}
      className={cn("absolute inset-x-0", edge === "bottom" ? "bottom-0" : "top-0", item.removing && "pointer-events-none")}
    >
      <div
        ref={card}
        className={cn(
          "flex touch-pan-y select-none items-center gap-3 rounded-[18px] py-2.5 pl-4 pr-2 shadow-raised ring-1",
          tone === "error" ? "bg-destructive text-white ring-destructive" : "bg-foreground text-background ring-foreground"
        )}
      >
        {tone === "loading" && <LoaderCircleIcon aria-hidden className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />}
        {tone === "success" && <CheckIcon aria-hidden className="size-4 shrink-0 text-[color-mix(in_oklab,var(--primary)_55%,white)]" />}
        <div className={cn("min-w-0 flex-1 transition-opacity duration-200", behind && "opacity-0")}>
          <p className="text-sm font-semibold">{item.title}</p>
          {item.description && <p className="mt-0.5 text-[13px] opacity-75">{item.description}</p>}
        </div>
        {item.action && (
          <button
            type="button"
            tabIndex={behind ? -1 : undefined}
            onClick={() => {
              item.action!.onClick()
              close()
            }}
            className="shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-current"
          >
            {item.action.label}
          </button>
        )}
        <button
          type="button"
          aria-label={tt("Tutup")}
          tabIndex={behind ? -1 : undefined}
          onClick={close}
          className="grid size-8 shrink-0 place-content-center rounded-full opacity-70 outline-none hover:opacity-100 focus-visible:ring-2 focus-visible:ring-current [&_svg]:size-4"
        >
          <XIcon />
        </button>
      </div>
    </li>
  )
}
