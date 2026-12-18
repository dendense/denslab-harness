"use client"

import * as React from "react"
import { ArrowLeftIcon, ChevronRightIcon, CornerDownLeftIcon, LoaderCircleIcon, SearchIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Kbd } from "@/components/ui/kbd"
import { splitByRanges } from "../combobox/filter"
import { ShortcutKeys, useHotkeys } from "../hotkeys/hotkeys"
import { RECENT_GROUP, loadRecent, pushRecent, saveRecent, searchCommands, toCommandRows, type Command, type CommandRow } from "./palette"
import { tt } from "@/lib/client/i18n"

export * from "./palette"

/*
 * Command Palette: a searchable list of everything the app can do, opened with Ctrl+K or ⌘K.
 *
 *  - Focus stays in the search field; the arrow keys move a highlight through the list (ARIA combobox).
 *  - Enter runs a command, or opens its page of more commands. Backspace in an empty field, Escape or the
 *    back button go up a page; Escape on the first page closes.
 *  - Async run() keeps the palette open with a spinner and shows the error if it fails.
 *  - Async pages load when they open, with loading and error states.
 *  - Recently used commands come first, and are remembered in localStorage under recentKey.
 */

export interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  commands: Command[]
  placeholder?: string
  /** localStorage key for recently used commands. null keeps nothing. */
  recentKey?: string | null
  /** Accessible name of the dialog. */
  label?: string
  className?: string
}

interface Page {
  command: Command | null
  commands: Command[] | null
  loading: boolean
  error: string | null
  query: string
}

const rootPage = (commands: Command[]): Page => ({ command: null, commands, loading: false, error: null, query: "" })

export function CommandPalette({ open, onOpenChange, commands, placeholder, recentKey = "dens-pro-command-recent", label: labelProp, className }: CommandPaletteProps) {
  const label = labelProp ?? tt("Palet perintah")
  const uid = React.useId()
  const listId = `${uid}-list`
  const inputRef = React.useRef<HTMLInputElement>(null)
  const listRef = React.useRef<HTMLDivElement>(null)
  const loader = React.useRef<AbortController | null>(null)

  const [stack, setStack] = React.useState<Page[]>(() => [rootPage(commands)])
  const [direction, setDirection] = React.useState<1 | -1 | 0>(0)
  const [active, setActive] = React.useState(0)
  const [running, setRunning] = React.useState<string | null>(null)
  const [failure, setFailure] = React.useState<string | null>(null)
  const [recent, setRecent] = React.useState<string[]>(() => loadRecent(recentKey))
  const [announce, setAnnounce] = React.useState("")

  // Every opening starts on the first page with an empty field.
  React.useEffect(() => {
    if (!open) return
    loader.current?.abort()
    setStack([rootPage(commands)])
    setDirection(0)
    setActive(0)
    setFailure(null)
    setRecent(loadRecent(recentKey))
    // Only on opening: a new commands array while open is picked up below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Keep the first page in step with the commands prop while it is open (labels can change, e.g. "Dark theme").
  React.useEffect(() => {
    setStack((s) => (s[0].commands === commands ? s : [{ ...s[0], commands }, ...s.slice(1)]))
  }, [commands])

  React.useEffect(() => () => loader.current?.abort(), [])

  const page = stack[stack.length - 1]
  const query = page.query
  const rows = React.useMemo<CommandRow[]>(() => {
    if (!page.commands) return []
    return toCommandRows(searchCommands(page.commands, query, recent), { query, recent: stack.length === 1 ? recent : [] })
  }, [page.commands, query, recent, stack.length])
  const options = React.useMemo(() => rows.filter((r): r is Extract<CommandRow, { kind: "command" }> => r.kind === "command"), [rows])
  const current = options[Math.min(active, options.length - 1)]
  const optionId = (key: string) => `${uid}-o-${key.replace(/[^\w-]/g, "_")}`

  // Keep the highlighted row in view.
  React.useLayoutEffect(() => {
    if (!current) return
    document.getElementById(optionId(current.key))?.scrollIntoView({ block: "nearest" })
    // optionId is stable for a given key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.key])

  // Announce the result count when the search changes, not on every render.
  React.useEffect(() => {
    if (!open || page.loading || page.error) return
    const n = options.length
    const t = setTimeout(() => setAnnounce(query ? (n ? tt("{n} hasil", { n }) : tt("Tidak ada hasil")) : ""), 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, open, page.loading, page.error])

  const setQuery = (q: string) => {
    setStack((s) => [...s.slice(0, -1), { ...s[s.length - 1], query: q }])
    setActive(0)
    setFailure(null)
  }

  const loadPage = (command: Command) => {
    const children = command.children
    if (!children) return
    loader.current?.abort()
    if (Array.isArray(children)) {
      setStack((s) => [...s, { command, commands: children, loading: false, error: null, query: "" }])
      return
    }
    const ctrl = new AbortController()
    loader.current = ctrl
    setStack((s) => [...s.filter((p) => p.command !== command), { command, commands: null, loading: true, error: null, query: "" }])
    children(ctrl.signal).then(
      (list) => {
        if (ctrl.signal.aborted) return
        setStack((s) => s.map((p) => (p.command === command ? { ...p, commands: list, loading: false } : p)))
      },
      (err: unknown) => {
        if (ctrl.signal.aborted) return
        const message = err instanceof Error ? err.message : tt("Daftar ini gagal dimuat.")
        setStack((s) => s.map((p) => (p.command === command ? { ...p, loading: false, error: message } : p)))
      }
    )
  }

  const enter = (command: Command) => {
    setDirection(1)
    setActive(0)
    setFailure(null)
    loadPage(command)
    remember(command.id)
  }

  const back = () => {
    if (stack.length === 1) return false
    loader.current?.abort()
    setDirection(-1)
    setStack((s) => s.slice(0, -1))
    setActive(0)
    setFailure(null)
    return true
  }

  const remember = (id: string) => {
    setRecent((r) => {
      const next = pushRecent(r, id)
      saveRecent(recentKey, next)
      return next
    })
  }

  const choose = (command: Command) => {
    if (command.disabled || running) return
    if (command.children) return enter(command)
    if (!command.run) return
    remember(command.id)
    setFailure(null)
    let result: void | Promise<unknown>
    try {
      result = command.run()
    } catch (err) {
      setFailure(err instanceof Error ? err.message : tt("Perintah gagal dijalankan."))
      return
    }
    if (result && typeof (result as Promise<unknown>).then === "function") {
      setRunning(command.id)
      ;(result as Promise<unknown>).then(
        () => {
          setRunning(null)
          if (!command.keepOpen) onOpenChange(false)
        },
        (err: unknown) => {
          setRunning(null)
          setFailure(`${command.label} did not work. ${err instanceof Error ? err.message : ""}`.trim())
          inputRef.current?.focus()
        }
      )
      return
    }
    if (!command.keepOpen) onOpenChange(false)
  }

  const move = (delta: number, e: React.KeyboardEvent) => {
    e.preventDefault()
    if (!options.length) return
    const enabled = options.map((o, i) => (o.match.command.disabled ? -1 : i)).filter((i) => i >= 0)
    if (!enabled.length) return
    const at = Math.max(0, enabled.indexOf(Math.min(active, options.length - 1)))
    const next = Math.abs(delta) > 1 ? Math.max(0, Math.min(enabled.length - 1, at + delta)) : (at + delta + enabled.length) % enabled.length
    setActive(enabled[next])
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    switch (e.key) {
      case "ArrowDown":
        return move(1, e)
      case "ArrowUp":
        return move(-1, e)
      case "PageDown":
        return move(8, e)
      case "PageUp":
        return move(-8, e)
      case "Home":
        if (!query) return move(-options.length, e)
        return
      case "End":
        if (!query) return move(options.length, e)
        return
      case "Enter":
        e.preventDefault()
        if (current) choose(current.match.command)
        return
      case "Backspace":
        if (!query && back()) e.preventDefault()
        return
      case "Escape":
        // Radix closes the dialog on Escape; on a nested page go up instead.
        if (back()) {
          e.preventDefault()
          e.stopPropagation()
        }
        return
      case "ArrowRight":
        if (current?.match.command.children && e.currentTarget.selectionStart === query.length) {
          e.preventDefault()
          choose(current.match.command)
        }
        return
      case "ArrowLeft":
        if (!query && stack.length > 1) {
          e.preventDefault()
          back()
        }
        return
    }
  }

  const crumbs = stack.slice(1).map((p) => p.command!.label)
  const pagePlaceholder = page.command?.placeholder ?? (page.command ? tt("Cari {what}", { what: page.command.label.toLowerCase() }) : (placeholder ?? tt("Cari perintah")))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          inputRef.current?.focus()
        }}
        className={cn(
          "top-2 flex max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-[640px] translate-y-0 flex-col gap-0 overflow-hidden rounded-[22px] p-0 sm:top-[12vh] sm:max-h-[min(76vh,560px)]",
          className
        )}
      >
        <DialogTitle className="sr-only">{label}</DialogTitle>
        <DialogDescription className="sr-only">Type to search. Use the arrow keys to move and Enter to run.</DialogDescription>

        <div className="flex items-center gap-2 border-b border-border/70 px-3 py-2.5 sm:px-4">
          {stack.length > 1 ? (
            <button
              type="button"
              onClick={() => {
                back()
                inputRef.current?.focus()
              }}
              className="grid size-8 shrink-0 place-content-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4"
            >
              <ArrowLeftIcon aria-hidden />
              <span className="sr-only">{tt("Kembali")}</span>
            </button>
          ) : (
            <SearchIcon aria-hidden className="mx-2 size-4 shrink-0 text-muted-foreground" />
          )}
          {crumbs.length > 0 && (
            <span className="flex min-w-0 max-w-[45%] shrink items-center gap-1 text-sm font-medium" aria-hidden>
              {crumbs.map((c, i) => (
                <span key={i} className="truncate rounded-full bg-muted px-2.5 py-1">
                  {c}
                </span>
              ))}
            </span>
          )}
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={current ? optionId(current.key) : undefined}
            aria-label={crumbs.length ? `${label}, ${crumbs.join(", ")}` : label}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={pagePlaceholder}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="h-9 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground sm:text-[15px]"
          />
          <Kbd className="hidden sm:inline-flex">Esc</Kbd>
        </div>

        <div
          key={stack.length}
          data-slot="command-page"
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain",
            direction === 1 && "animate-[dens-slide-from-right_220ms_cubic-bezier(0.16,1,0.3,1)]",
            direction === -1 && "animate-[dens-slide-from-left_220ms_cubic-bezier(0.16,1,0.3,1)]"
          )}
        >
          {page.loading ? (
            <div className="grid gap-1 p-2" aria-busy>
              <p className="sr-only" role="status">
                Loading
              </p>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex h-11 items-center gap-3 rounded-xl px-3">
                  <span className="size-4 animate-pulse rounded-md bg-muted" />
                  <span className="h-3 animate-pulse rounded-full bg-muted" style={{ width: `${48 - i * 7}%` }} />
                </div>
              ))}
            </div>
          ) : page.error ? (
            <div className="grid justify-items-start gap-3 px-5 py-8" role="alert">
              <p className="text-sm">
                <span className="font-semibold">Could not load {page.command?.label.toLowerCase()}.</span> <span className="text-muted-foreground">{page.error}</span>
              </p>
              <button
                type="button"
                onClick={() => page.command && loadPage(page.command)}
                className="h-8 rounded-full px-3.5 text-sm font-semibold ring-1 ring-inset ring-border outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                {tt("Coba lagi")}
              </button>
            </div>
          ) : (
            <div ref={listRef} id={listId} role="listbox" aria-label={crumbs.at(-1) ?? tt("Perintah")} className="p-2">
              {options.length === 0 && (
                <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                  {query ? (
                    <>
                      Nothing matches “<span className="font-medium text-foreground">{query}</span>”.
                    </>
                  ) : (
                    tt("Belum ada apa-apa di sini.")
                  )}
                </p>
              )}
              {rows.map((row) => {
                if (row.kind === "group") {
                  return (
                    <div key={row.key} role="presentation" className="px-3 pb-1 pt-3 text-xs font-semibold text-muted-foreground first:pt-1">
                      {row.label === RECENT_GROUP ? tt(RECENT_GROUP) : row.label}
                    </div>
                  )
                }
                const { command, path, ranges } = row.match
                const isActive = current?.key === row.key
                const isRunning = running === command.id
                return (
                  <div
                    key={row.key}
                    id={optionId(row.key)}
                    role="option"
                    aria-selected={isActive}
                    aria-disabled={command.disabled || undefined}
                    onPointerMove={() => {
                      if (!command.disabled && !isActive) setActive(options.indexOf(row))
                    }}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(command)}
                    className={cn(
                      "flex min-h-11 cursor-pointer select-none items-center gap-3 rounded-xl px-3 py-2 text-[15px] sm:text-sm",
                      isActive && "bg-accent",
                      command.disabled && "cursor-default opacity-45"
                    )}
                  >
                    <span aria-hidden className="grid size-5 shrink-0 place-content-center text-muted-foreground [&_svg]:size-4">
                      {isRunning ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" /> : command.icon}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {path.map((p) => (
                        <span key={p} className="text-muted-foreground">
                          {p}
                          <span aria-hidden> › </span>
                        </span>
                      ))}
                      {splitByRanges(command.label, ranges).map((part, i) =>
                        part.hit ? (
                          <mark key={i} className="bg-transparent font-semibold text-foreground underline decoration-primary/50 decoration-2 underline-offset-[3px]">
                            {part.text}
                          </mark>
                        ) : (
                          <React.Fragment key={i}>{part.text}</React.Fragment>
                        )
                      )}
                    </span>
                    {isRunning && <span className="sr-only">Berjalan</span>}
                    {command.hint && <span className="shrink-0 truncate text-[13px] text-muted-foreground">{command.hint}</span>}
                    {command.shortcut && <ShortcutKeys keys={command.shortcut} className="hidden shrink-0 sm:inline-flex" />}
                    {command.children && <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {failure && (
          <p role="alert" className="border-t border-border/70 bg-destructive/8 px-4 py-2.5 text-sm text-destructive">
            {failure}
          </p>
        )}
        <div className="hidden items-center gap-4 border-t border-border/70 px-4 py-2 text-xs text-muted-foreground sm:flex">
          <span className="flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> to move
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>
              <CornerDownLeftIcon className="size-3" aria-hidden />
              <span className="sr-only">Enter</span>
            </Kbd>
            {current?.match.command.children ? tt("untuk membuka") : tt("untuk menjalankan")}
          </span>
          {stack.length > 1 && (
            <span className="flex items-center gap-1.5">
              <Kbd>⌫</Kbd> to go back
            </span>
          )}
        </div>
        <p className="sr-only" role="status" aria-live="polite">
          {announce}
        </p>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Opens and closes the palette with a shortcut that works everywhere, in fields and dialogs too.
 * Default: Ctrl+K, or ⌘K on Apple devices.
 */
export function useCommandPaletteShortcut(onToggle: () => void, keys = "mod+k") {
  useHotkeys([{ keys, description: tt("Buka palet perintah"), group: tt("Umum"), handler: onToggle, allowInInputs: true, scope: "global" }])
}

/** Palette state plus the shortcut, for the common case. */
export function useCommandPalette(keys = "mod+k") {
  const [open, setOpen] = React.useState(false)
  useCommandPaletteShortcut(() => setOpen((o) => !o), keys)
  return { open, setOpen, toggle: () => setOpen((o) => !o) }
}
