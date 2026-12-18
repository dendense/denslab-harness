"use client"

import * as React from "react"
import { Dialog as SheetPrimitive } from "radix-ui"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { startsOnInteractive, useDrag, useSpring } from "../motion-kit/hooks"
import { SPRINGS, clamp, nearestIndex, project, rubberband } from "../motion-kit/spring"
import { tt } from "@/lib/client/i18n"

/*
 * Sheet: a dialog that slides in from an edge, and that the hand can move.
 *  - Drag it back towards its edge to close; a quick flick is enough. Pulling the
 *    other way meets resistance instead of a hard stop.
 *  - Bottom sheets can rest at snap points (for example half and full height).
 *  - The overlay fades with the distance dragged.
 *  - Focus is trapped and returned like Dialog; Escape and the overlay close it.
 * Needs motion-kit/motion.css for the open and close keyframes.
 */
const Sheet = SheetPrimitive.Root
const SheetTrigger = SheetPrimitive.Trigger
const SheetClose = SheetPrimitive.Close

const SIDE = {
  right:
    "inset-y-2 right-2 w-[calc(100%-1rem)] max-w-md rounded-[26px] touch-pan-y data-[state=open]:animate-[dens-sheet-right_260ms_cubic-bezier(0.16,1,0.3,1)] data-[state=closed]:animate-[dens-sheet-right-out_180ms_ease-in_forwards]",
  left: "inset-y-2 left-2 w-[calc(100%-1rem)] max-w-xs rounded-[26px] touch-pan-y data-[state=open]:animate-[dens-sheet-left_260ms_cubic-bezier(0.16,1,0.3,1)] data-[state=closed]:animate-[dens-sheet-left-out_180ms_ease-in_forwards]",
  bottom:
    "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-[28px] pt-2 [&_[data-slot=sheet-header]]:touch-none data-[state=open]:animate-[dens-sheet-up_280ms_cubic-bezier(0.16,1,0.3,1)] data-[state=closed]:animate-[dens-sheet-up-out_180ms_ease-in_forwards]",
} as const

/** A gap so a sheet thrown off-screen clears its rounded corner and shadow. */
const OFF = 24
const DISMISS = { ...SPRINGS.snappy, restDelta: 1, restSpeed: 20 }

export interface SheetContentProps extends React.ComponentProps<typeof SheetPrimitive.Content> {
  side?: keyof typeof SIDE
  showClose?: boolean
  /** Drag towards the edge to close. Default true. Escape and the close button work either way. */
  dismissible?: boolean
  /**
   * Bottom sheets only: heights it can rest at, as fractions of its full height, smallest first.
   * `[0.5, 1]` opens at half height and can be pulled up to full.
   */
  snapPoints?: number[]
  /** Index into snapPoints to open at. Default 0. */
  defaultSnap?: number
  onSnapChange?: (index: number) => void
}

function SheetContent({
  side = "right",
  className,
  children,
  showClose = true,
  dismissible = true,
  snapPoints,
  defaultSnap = 0,
  onSnapChange,
  onOpenAutoFocus,
  ...props
}: SheetContentProps) {
  const content = React.useRef<HTMLDivElement>(null)
  // The content only exists while the sheet is open; effects below wait for it.
  const [node, setNode] = React.useState<HTMLDivElement | null>(null)
  const setContent = React.useCallback((el: HTMLDivElement | null) => {
    content.current = el
    setNode(el)
  }, [])
  const overlay = React.useRef<HTMLDivElement>(null)
  const close = React.useRef<HTMLButtonElement>(null)
  const axis = side === "bottom" ? "y" : "x"
  const sign = side === "left" ? -1 : 1
  const snaps = side === "bottom" && snapPoints?.length ? snapPoints : null

  /** Offsets in px from fully open, one per snap point (largest fraction first = smallest offset). */
  const offsets = React.useRef<number[]>([0])
  const size = React.useRef(0)
  const snap = React.useRef(snaps ? clamp(defaultSnap, 0, snaps.length - 1) : 0)
  const start = React.useRef(0)

  const apply = React.useCallback(
    (pos: number) => {
      const el = content.current
      if (!el) return
      el.style.transform = axis === "y" ? `translateY(${pos}px)` : `translateX(${sign * pos}px)`
      if (overlay.current && size.current) overlay.current.style.opacity = String(clamp(1 - pos / size.current, 0, 1))
    },
    [axis, sign]
  )
  const spring = useSpring(apply, 0)

  const measure = React.useCallback(() => {
    const el = content.current
    if (!el) return
    size.current = axis === "y" ? el.offsetHeight : el.offsetWidth
    offsets.current = snaps ? snaps.map((p) => (1 - p) * size.current) : [0]
  }, [axis, snaps])

  // Place the sheet at its opening snap before the first paint, so the open keyframe lands there.
  React.useLayoutEffect(() => {
    if (!node) return
    snap.current = snaps ? clamp(defaultSnap, 0, snaps.length - 1) : 0
    measure()
    spring.set(offsets.current[snap.current] ?? 0)
    const onResize = () => {
      measure()
      spring.set(offsets.current[snap.current] ?? 0)
    }
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node])

  const canDrag = dismissible || (snaps?.length ?? 0) > 1

  useDrag(node, {
    axis,
    enabled: canDrag,
    shouldStart: (e) => {
      if (startsOnInteractive(e)) return false
      // Let a scrolled body keep scrolling instead of moving the sheet.
      const body = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-slot=sheet-body]") : null
      return !(axis === "y" && body && body.scrollTop > 0)
    },
    onStart: () => {
      // Finish the open animation so the inline transform takes over without a jump.
      content.current?.getAnimations().forEach((a) => a.finish())
      measure()
      spring.stop()
      start.current = spring.get()
    },
    onMove: ({ dx, dy }) => {
      const raw = start.current + (axis === "y" ? dy : sign * dx)
      const top = offsets.current[offsets.current.length - 1]
      const bottom = offsets.current[0]
      let pos = raw
      if (raw < top) pos = top - rubberband(top - raw, size.current)
      else if (!dismissible && raw > bottom) pos = bottom + rubberband(raw - bottom, size.current)
      spring.set(pos)
    },
    onEnd: ({ vx, vy }) => {
      const v = axis === "y" ? vy : sign * vx
      const stops = dismissible ? [...offsets.current, size.current + OFF] : offsets.current
      const i = nearestIndex(stops, project(spring.get(), v))
      if (dismissible && i === stops.length - 1) {
        spring.to(size.current + OFF, { velocity: v, config: DISMISS, onRest: () => close.current?.click() })
        return
      }
      spring.to(stops[i], { velocity: v })
      if (snaps && i !== snap.current) {
        snap.current = i
        onSnapChange?.(i)
      }
    },
    onCancel: () => spring.to(offsets.current[snap.current] ?? 0),
  })

  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay
        ref={overlay}
        className="fixed inset-0 z-50 bg-[rgb(12_11_11/0.42)] backdrop-blur-[2px] data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out motion-reduce:!animate-none"
      />
      <SheetPrimitive.Content
        ref={setContent}
        data-slot="sheet-content"
        data-side={side}
        // Focus the sheet itself on open, so screen readers start at the title instead of a control.
        onOpenAutoFocus={
          onOpenAutoFocus ??
          ((e) => {
            e.preventDefault()
            ;(e.currentTarget as HTMLElement | null)?.focus()
          })
        }
        className={cn(
          "fixed z-50 flex flex-col bg-card text-card-foreground shadow-raised ring-1 ring-border/60 outline-none will-change-transform motion-reduce:!animate-none",
          SIDE[side],
          snaps && "h-[88dvh]",
          canDrag && "select-none [&_input]:select-text [&_textarea]:select-text",
          className
        )}
        {...props}
      >
        {side === "bottom" && <div aria-hidden className="mx-auto mb-1 h-1.5 w-10 shrink-0 touch-none rounded-full bg-border" />}
        {children}
        {showClose && (
          <SheetPrimitive.Close
            className="absolute right-3 top-3 grid size-9 place-content-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4"
            aria-label={tt("Tutup")}
          >
            <XIcon />
          </SheetPrimitive.Close>
        )}
        {/* Closed programmatically after a drag; never focusable. */}
        <SheetPrimitive.Close ref={close} hidden tabIndex={-1} aria-hidden />
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sheet-header" className={cn("flex flex-col gap-1 px-5 pb-3 pr-14 pt-5", className)} {...props} />
}
function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return <SheetPrimitive.Title className={cn("text-[17px] font-bold tracking-[-0.02em]", className)} {...props} />
}
function SheetDescription({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return <SheetPrimitive.Description className={cn("text-sm text-muted-foreground", className)} {...props} />
}
function SheetBody({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sheet-body" className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5", className)} {...props} />
}
function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-2 border-t border-border/70 px-5 py-4", className)} {...props} />
}

export { Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetBody, SheetFooter }
