"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Kbd } from "@/components/ui/kbd"
import { formatCombo, matchCombo, parseShortcut, type Shortcut } from "./parse"
import { tt } from "@/lib/client/i18n"

/*
 * Keyboard shortcuts with a help panel.
 *  - useHotkeys registers shortcuts for as long as a component is mounted.
 *  - Typing in a field never triggers a shortcut unless it opts in (Escape, Ctrl+Enter).
 *  - Page shortcuts pause while a dialog or sheet is open; "global" ones keep working.
 *  - Sequences like "g i" work, with a second to type the next key.
 *  - <HotkeysProvider> collects every registered shortcut, and "?" opens a panel listing them.
 */

export interface Hotkey {
  /** See parse.ts: "mod+k", "shift+/", "g i", "escape", alternatives joined by ",". */
  keys: string
  /** Shown in the help panel. Leave out to keep a shortcut off the list. */
  description?: string
  /** Heading in the help panel, such as "Navigation" or "Actions". */
  group?: string
  handler: (event: KeyboardEvent) => void
  enabled?: boolean
  /** Fire inside text fields too. Default false. */
  allowInInputs?: boolean
  /** "page" (default) pauses while a dialog is open; "global" never does. */
  scope?: "page" | "global"
  /** Default true. */
  preventDefault?: boolean
}

export const isApple = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)

const editable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t.closest("input, textarea, select, [contenteditable='true']") !== null)

const dialogOpen = () => document.querySelector("[role=dialog][data-state=open], [role=alertdialog][data-state=open]") !== null

const SEQUENCE_MS = 1000

interface Registered extends Hotkey {
  id: number
}

const Registry = React.createContext<{ add(h: Registered): void; remove(id: number): void } | null>(null)
let nextId = 1

export function useHotkeys(hotkeys: Hotkey[]) {
  const live = React.useRef(hotkeys)
  live.current = hotkeys
  const registry = React.useContext(Registry)

  // Register what the help panel should list. Re-register when the list changes shape.
  const signature = hotkeys.map((h) => `${h.keys}|${h.description ?? ""}|${h.group ?? ""}|${h.enabled ?? true}`).join("\n")
  React.useEffect(() => {
    if (!registry) return
    const ids = live.current.map((h) => {
      const id = nextId++
      registry.add({ ...h, id })
      return id
    })
    return () => ids.forEach((id) => registry.remove(id))
  }, [registry, signature])

  React.useEffect(() => {
    const apple = isApple()
    const parsed = new Map<string, Shortcut[]>()
    const progress = new Map<string, { step: number; at: number }>()
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      for (const h of live.current) {
        if (h.enabled === false) continue
        if (!h.allowInInputs && editable(e.target)) continue
        if ((h.scope ?? "page") === "page" && dialogOpen()) continue
        let alts = parsed.get(h.keys)
        if (!alts) parsed.set(h.keys, (alts = parseShortcut(h.keys)))
        for (const [i, seq] of alts.entries()) {
          const key = `${h.keys}#${i}`
          const p = progress.get(key)
          const step = p && e.timeStamp - p.at < SEQUENCE_MS ? p.step : 0
          if (matchCombo(e, seq[step], apple)) {
            if (step === seq.length - 1) {
              progress.delete(key)
              if (h.preventDefault !== false) e.preventDefault()
              h.handler(e)
              return
            }
            progress.set(key, { step: step + 1, at: e.timeStamp })
            return
          }
          if (step) progress.delete(key)
        }
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
}

/** One shortcut as keycaps, for menus, tooltips and buttons. */
export function ShortcutKeys({ keys, className }: { keys: string; className?: string }) {
  const [apple, setApple] = React.useState(false)
  React.useEffect(() => {
    setApple(isApple())
  }, [])
  const first = parseShortcut(keys)[0] ?? []
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      {first.map((combo, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span className="text-[11px] text-muted-foreground">then</span>}
          {formatCombo(combo, apple).map((k) => (
            <Kbd key={k}>{k}</Kbd>
          ))}
        </React.Fragment>
      ))}
    </span>
  )
}

/**
 * Collects shortcuts for the help panel and opens it with "?".
 * Put it near the root, inside your theme provider.
 */
export function HotkeysProvider({ children, title }: { children: React.ReactNode; title?: string }) {
  const [list, setList] = React.useState<Registered[]>([])
  const [open, setOpen] = React.useState(false)
  const api = React.useMemo(
    () => ({
      add: (h: Registered) => setList((l) => [...l, h]),
      remove: (id: number) => setList((l) => l.filter((x) => x.id !== id)),
    }),
    []
  )
  return (
    <Registry.Provider value={api}>
      <HelpKey onOpen={() => setOpen(true)} />
      {children}
      <ShortcutHelp open={open} onOpenChange={setOpen} hotkeys={list} title={title} />
    </Registry.Provider>
  )
}

function HelpKey({ onOpen }: { onOpen: () => void }) {
  useHotkeys([{ keys: "?", description: "Tampilkan pintasan keyboard", group: "Umum", handler: onOpen }])
  return null
}

export function ShortcutHelp({
  open,
  onOpenChange,
  hotkeys,
  title,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  hotkeys: Hotkey[]
  title?: string
}) {
  const shown = hotkeys.filter((h) => h.description && h.enabled !== false)
  const groups = new Map<string, Hotkey[]>()
  for (const h of shown) {
    const g = h.group ?? "Umum"
    const seen = groups.get(g) ?? []
    if (!seen.some((x) => x.keys === h.keys)) seen.push(h)
    groups.set(g, seen)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title ?? tt("Pintasan keyboard")}</DialogTitle>
          <DialogDescription>Shortcuts on this screen. They do nothing while you type in a field.</DialogDescription>
        </DialogHeader>
        <div className="-mx-1 max-h-[60dvh] overflow-y-auto px-1">
          {[...groups].map(([group, items]) => (
            <section key={group} className="mt-4 first:mt-1">
              <h3 className="mb-1 text-xs font-semibold text-muted-foreground">{group}</h3>
              <dl className="divide-y divide-border/70">
                {items.map((h) => (
                  <div key={h.keys} className="flex items-center justify-between gap-4 py-2">
                    <dt className="text-sm">{h.description}</dt>
                    <dd>
                      <ShortcutKeys keys={h.keys} />
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
