"use client"

import * as React from "react"
import { CheckIcon, Loader2Icon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { tt } from "@/lib/client/i18n"

/*
 * Multi-step form. Each step can check itself before the next one opens (sync or async); a
 * failed check shows its message and puts focus on the first field marked aria-invalid. Panels
 * slide in the direction of travel, and focus moves to the new step's heading so screen reader
 * users hear where they are. On wide screens the steps sit in a row; on a phone they shrink to
 * "Step 2 of 4" with a progress bar. useFormDraft keeps the answers if the page reloads.
 */

type StepCheck = string | false | null | undefined | void

export interface StepDef {
  id: string
  title: string
  description?: string
  optional?: boolean
  /**
   * Return an error message to stay on the step, `false` to stay without a message (the fields
   * already say what is wrong), or nothing to go on.
   */
  validate?: () => StepCheck | Promise<StepCheck>
}

interface Ctx {
  steps: StepDef[]
  index: number
  dir: number
  error: string | null
  checking: boolean
  done: Set<number>
  linear: boolean
  next: () => Promise<boolean>
  back: () => void
  goTo: (i: number) => Promise<void>
}

const StepperContext = React.createContext<Ctx | null>(null)

export function useStepper() {
  const ctx = React.useContext(StepperContext)
  if (!ctx) throw new Error("useStepper needs a <Stepper> above it")
  return ctx
}

export interface StepperProps {
  steps: StepDef[]
  /** Controlled step index. */
  index?: number
  onIndexChange?: (index: number) => void
  defaultIndex?: number
  /** When true (default), later steps open only after the earlier ones pass. */
  linear?: boolean
  /** Runs when Next is pressed on the last step and it passes. */
  onComplete?: () => void | Promise<void>
  className?: string
  children: React.ReactNode
}

export function Stepper({ steps, index: controlled, onIndexChange, defaultIndex = 0, linear = true, onComplete, className, children }: StepperProps) {
  const [own, setOwn] = React.useState(defaultIndex)
  const index = controlled ?? own
  const [dir, setDir] = React.useState(0)
  const [error, setError] = React.useState<string | null>(null)
  const [checking, setChecking] = React.useState(false)
  const [done, setDone] = React.useState(() => new Set<number>(Array.from({ length: defaultIndex }, (_, i) => i)))
  const root = React.useRef<HTMLDivElement>(null)

  const setIndex = (i: number) => {
    setDir(i > index ? 1 : -1)
    setError(null)
    if (controlled === undefined) setOwn(i)
    onIndexChange?.(i)
    // Announce the new step: focus its heading once it has rendered.
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>("[data-slot=stepper-panel] [data-step-heading]")?.focus({ preventScroll: false }))
  }

  const check = async (i: number) => {
    const v = steps[i]?.validate
    if (!v) return true
    setChecking(true)
    try {
      const msg = await v()
      if (msg || msg === false) {
        setError(msg || null)
        requestAnimationFrame(() => root.current?.querySelector<HTMLElement>("[data-slot=stepper-panel] [aria-invalid=true]")?.focus())
        return false
      }
      return true
    } finally {
      setChecking(false)
    }
  }

  const next = async () => {
    if (checking) return false
    if (!(await check(index))) return false
    setDone((d) => new Set(d).add(index))
    if (index < steps.length - 1) setIndex(index + 1)
    else await onComplete?.()
    return true
  }

  const back = () => index > 0 && setIndex(index - 1)

  const goTo = async (i: number) => {
    if (i === index || i < 0 || i >= steps.length) return
    if (i < index || !linear) return setIndex(i)
    // Forward: every step in between has to pass.
    for (let s = index; s < i; s++) {
      if (s !== index && !done.has(s)) return
    }
    if (await check(index)) {
      setDone((d) => new Set(d).add(index))
      setIndex(i)
    }
  }

  return (
    <StepperContext.Provider value={{ steps, index, dir, error, checking, done, linear, next, back, goTo }}>
      <div ref={root} data-slot="stepper" className={cn("flex min-w-0 flex-col", className)}>
        {children}
      </div>
    </StepperContext.Provider>
  )
}

/** The row of steps (wide screens) or "Step 2 of 4" with a bar (phones). */
export function StepperNav({ className, label }: { className?: string; label?: string }) {
  const { steps, index, done, linear, goTo } = useStepper()
  const reachable = (i: number) => i <= index || !linear || done.has(i - 1)
  return (
    <nav aria-label={label ?? tt("Langkah")} className={className}>
      <div className="sm:hidden">
        {/* The panel's heading already names this step, so say what comes next. */}
        <p className="flex items-baseline justify-between gap-3 text-xs font-medium text-muted-foreground">
          <span>
            {tt("Langkah {i} dari {n}", { i: index + 1, n: steps.length })}
          </span>
          {index < steps.length - 1 && <span className="truncate">Berikutnya: {steps[index + 1].title}</span>}
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full origin-left rounded-full bg-primary transition-transform duration-500 ease-out-expo motion-reduce:transition-none"
            style={{ transform: `scaleX(${(index + 1) / steps.length})` }}
          />
        </div>
      </div>
      <ol className="hidden items-start sm:flex">
        {steps.map((s, i) => {
          const state = i === index ? "current" : done.has(i) && i < index ? "done" : i < index ? "done" : "upcoming"
          const last = i === steps.length - 1
          return (
            <li key={s.id} className={cn("relative flex min-w-0 flex-1 flex-col", last && "flex-none")}>
              <div className="flex items-center">
                <button
                  type="button"
                  disabled={!reachable(i)}
                  aria-current={i === index ? "step" : undefined}
                  onClick={() => void goTo(i)}
                  className="group flex min-w-0 items-center gap-2.5 rounded-full pr-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:cursor-default"
                >
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold tabular-nums transition-[background-color,color,box-shadow] duration-300",
                      state === "done" && "bg-primary text-primary-foreground",
                      state === "current" && "bg-primary/12 text-primary ring-2 ring-primary",
                      state === "upcoming" && "bg-muted text-muted-foreground"
                    )}
                  >
                    {state === "done" ? <CheckIcon className="size-4 animate-[dens-pop_200ms_cubic-bezier(0.16,1,0.3,1)]" strokeWidth={3} /> : i + 1}
                    <span className="sr-only">{state === "done" ? `, ${tt("selesai")}` : state === "current" ? `, ${tt("sekarang")}` : ""}</span>
                  </span>
                </button>
                {!last && (
                  <span aria-hidden className="mx-2 h-0.5 flex-1 overflow-hidden rounded-full bg-border">
                    <span
                      className="block h-full origin-left bg-primary transition-transform duration-500 ease-out-expo motion-reduce:transition-none"
                      style={{ transform: `scaleX(${i < index ? 1 : 0})` }}
                    />
                  </span>
                )}
              </div>
              <span className={cn("mt-2 pr-4 text-sm font-semibold leading-tight", state === "upcoming" && "text-muted-foreground")}>{s.title}</span>
              {s.optional ? <span className="text-xs text-muted-foreground">Opsional</span> : s.description && <span className="pr-4 text-xs text-muted-foreground">{s.description}</span>}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/** Content for one step. Only the current one renders; it slides in from the side you came from. */
export function StepperPanel({ id, className, children }: { id: string; className?: string; children: React.ReactNode }) {
  const { steps, index, dir, error } = useStepper()
  const step = steps[index]
  if (step?.id !== id) return null
  return (
    <section
      data-slot="stepper-panel"
      aria-labelledby={`step-${id}`}
      className={cn("min-w-0", className)}
      style={{ animation: dir ? `${dir > 0 ? "dens-slide-from-right" : "dens-slide-from-left"} 280ms cubic-bezier(0.16, 1, 0.3, 1)` : undefined }}
    >
      <h3 id={`step-${id}`} data-step-heading tabIndex={-1} className="text-lg font-bold tracking-[-0.02em] outline-none">
        {step.title}
      </h3>
      {step.description && <p className="mt-1 text-sm text-muted-foreground">{step.description}</p>}
      <div className="mt-5">{children}</div>
      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}

/** Back and Next (or the finish label on the last step). */
export function StepperFooter({ finishLabel = "Selesai", className, children }: { finishLabel?: React.ReactNode; className?: string; children?: React.ReactNode }) {
  const { steps, index, checking, next, back } = useStepper()
  const last = index === steps.length - 1
  return (
    <div className={cn("mt-6 flex items-center gap-2 border-t border-border/70 pt-4", className)}>
      {children}
      <div className="ml-auto flex gap-2">
        {index > 0 && (
          <Button variant="ghost" onClick={back} disabled={checking}>
            {tt("Kembali")}
          </Button>
        )}
        <Button onClick={() => void next()} disabled={checking}>
          {checking && <Loader2Icon className="animate-spin" />}
          {last ? finishLabel : "Lanjut"}
        </Button>
      </div>
    </div>
  )
}

/** State saved to localStorage, so a reload does not lose a half-filled form. */
export function useFormDraft<T extends object>(key: string | null, initial: T) {
  const [data, setData] = React.useState<T>(() => {
    if (!key || typeof localStorage === "undefined") return initial
    try {
      const saved = localStorage.getItem(key)
      return saved ? { ...initial, ...JSON.parse(saved) } : initial
    } catch {
      return initial
    }
  })
  React.useEffect(() => {
    if (!key) return
    const t = setTimeout(() => {
      try {
        localStorage.setItem(key, JSON.stringify(data))
      } catch {
        // Storage full or blocked: the form still works, it just is not saved.
      }
    }, 300)
    return () => clearTimeout(t)
  }, [key, data])
  const update = React.useCallback((patch: Partial<T>) => setData((d) => ({ ...d, ...patch })), [])
  const clear = React.useCallback(() => {
    if (key) localStorage.removeItem(key)
    setData(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return [data, update, clear] as const
}
