"use client"

import * as React from "react"
import { ArrowLeftIcon, MenuIcon, PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useHotkeys } from "../hotkeys/hotkeys"
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "../sheet/sheet"
import { dragPanel, keyPanel, loadPanel, savePanel, shownSize, type PanelLimits, type PanelState } from "./panels"
import { tt } from "@/lib/client/i18n"

export * from "./panels"

/*
 * App Shell: a sidebar you can widen, narrow or fold to an icon rail (by dragging, by keyboard, or with
 * Cmd/Ctrl+B), a header, and the page. Widths are remembered. On phones the sidebar opens as a sheet.
 * SplitView adds the list-and-detail pair a mail or inbox screen needs, with its own resizable divider.
 */

/* ---------- resizable panel ---------- */

export interface ResizablePanelOptions extends PanelLimits {
  defaultSize: number
  defaultCollapsed?: boolean
  /** localStorage key. Leave out to keep the size for this visit only. */
  storageKey?: string
  /** Which edge the handle sits on, seen from the panel. "end" for a left sidebar. Default "end". */
  edge?: "start" | "end"
}

export interface ResizablePanel {
  /** Width on screen, after folding. */
  size: number
  state: PanelState
  dragging: boolean
  limits: PanelLimits
  setCollapsed(collapsed: boolean): void
  toggle(): void
  /** Spread on the element that draws the handle. */
  handleProps: React.HTMLAttributes<HTMLDivElement>
}

export function useResizablePanel(options: ResizablePanelOptions): ResizablePanel {
  const { defaultSize, defaultCollapsed = false, storageKey, edge = "end", min, max, collapsible, collapsedSize } = options
  const limits = React.useMemo<PanelLimits>(() => ({ min, max, collapsible, collapsedSize }), [min, max, collapsible, collapsedSize])
  const fallback: PanelState = { size: defaultSize, collapsed: defaultCollapsed }
  // Read the saved size after mounting, so server and first client render agree.
  const [state, setState] = React.useState<PanelState>(fallback)
  const [dragging, setDragging] = React.useState(false)
  React.useEffect(() => {
    setState(loadPanel(storageKey, { size: defaultSize, collapsed: defaultCollapsed }, limits))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey])

  const commit = React.useCallback(
    (next: PanelState) => {
      setState(next)
      savePanel(storageKey, next)
    },
    [storageKey]
  )

  const live = React.useRef(state)
  live.current = state
  const dir = edge === "end" ? 1 : -1

  const handleProps: React.HTMLAttributes<HTMLDivElement> = {
    onPointerDown(e) {
      if (e.button !== 0) return
      e.preventDefault()
      const el = e.currentTarget
      el.setPointerCapture(e.pointerId)
      const startX = e.clientX
      const start = live.current
      let last = start
      setDragging(true)
      const prevCursor = document.body.style.cursor
      document.body.style.cursor = "col-resize"
      document.body.style.userSelect = "none"
      const move = (ev: PointerEvent) => {
        last = dragPanel(start, (ev.clientX - startX) * dir, limits)
        setState(last)
      }
      const up = () => {
        el.removeEventListener("pointermove", move)
        el.removeEventListener("pointerup", up)
        el.removeEventListener("pointercancel", up)
        document.body.style.cursor = prevCursor
        document.body.style.userSelect = ""
        setDragging(false)
        commit(last)
      }
      el.addEventListener("pointermove", move)
      el.addEventListener("pointerup", up)
      el.addEventListener("pointercancel", up)
    },
    onKeyDown(e) {
      const next = keyPanel(live.current, e.key, limits, { shift: e.shiftKey, dir })
      if (!next) return
      e.preventDefault()
      commit(next)
    },
    onDoubleClick() {
      commit({ size: defaultSize, collapsed: false })
    },
  }

  return {
    size: shownSize(state, limits),
    state,
    dragging,
    limits,
    setCollapsed: (collapsed) => commit({ ...live.current, collapsed }),
    toggle: () => commit({ ...live.current, collapsed: !live.current.collapsed }),
    handleProps,
  }
}

export interface ResizeHandleProps extends React.HTMLAttributes<HTMLDivElement> {
  panel: ResizablePanel
  /** Names the panel it resizes, such as "Sidebar". */
  label: string
  /** id of the panel element. */
  controls?: string
}

/** A vertical window splitter: drag it, or focus it and use the arrow keys, Home, End and Enter. */
export function ResizeHandle({ panel, label, controls, className, ...rest }: ResizeHandleProps) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={tt("Ubah lebar {label}", { label })}
      aria-controls={controls}
      aria-valuemin={panel.limits.collapsible ? (panel.limits.collapsedSize ?? 0) : panel.limits.min}
      aria-valuemax={panel.limits.max}
      aria-valuenow={Math.round(panel.size)}
      tabIndex={0}
      title={tt("Seret untuk mengubah lebar. Klik dua kali untuk reset.")}
      data-dragging={panel.dragging || undefined}
      {...panel.handleProps}
      {...rest}
      className={cn(
        "group/handle relative z-10 -mx-1.5 w-3 shrink-0 cursor-col-resize touch-none outline-none",
        "before:absolute before:inset-y-0 before:left-1/2 before:w-px before:-translate-x-1/2 before:bg-border before:transition-[background-color,width] before:duration-150",
        "hover:before:w-0.5 hover:before:bg-primary/60 focus-visible:before:w-0.5 focus-visible:before:bg-ring data-dragging:before:w-0.5 data-dragging:before:bg-primary",
        className
      )}
    />
  )
}

/* ---------- navigation ---------- */

export interface NavItem {
  id: string
  label: string
  icon?: React.ReactNode
  /** A count or short word. On the rail a count becomes a dot. */
  badge?: number | string
  href?: string
  onSelect?: () => void
  disabled?: boolean
}

export interface NavGroup {
  label?: string
  items: NavItem[]
}

function Badge({ value, rail }: { value: number | string; rail?: boolean }) {
  if (rail) return <span aria-hidden className="absolute right-1.5 top-1.5 size-2 rounded-full bg-primary ring-2 ring-sidebar" />
  return <span className="ml-auto shrink-0 rounded-full bg-sidebar-border/70 px-1.5 py-px text-xs font-semibold tabular-nums text-sidebar-foreground/80">{typeof value === "number" && value > 99 ? "99+" : value}</span>
}

function NavLink({ item, active, rail, onNavigate }: { item: NavItem; active: boolean; rail: boolean; onNavigate?: () => void }) {
  const cls = cn(
    "relative flex h-9 w-full items-center gap-3 rounded-xl text-sm font-medium text-sidebar-foreground/75 outline-none transition-colors",
    "hover:bg-sidebar-accent/70 hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring aria-disabled:pointer-events-none aria-disabled:opacity-45",
    "[&_svg]:size-[18px] [&_svg]:shrink-0",
    rail ? "justify-center px-0" : "px-2.5",
    active && "bg-sidebar-accent text-sidebar-accent-foreground shadow-[0_1px_2px_rgb(15_23_22/0.06)]"
  )
  const badgeLabel = item.badge !== undefined ? `, ${item.badge}` : ""
  const body = (
    <>
      {item.icon && <span aria-hidden>{item.icon}</span>}
      <span className={cn("truncate", rail && "sr-only")}>
        {item.label}
        {rail && badgeLabel}
      </span>
      {item.badge !== undefined && (rail ? <Badge value={item.badge} rail /> : <Badge value={item.badge} />)}
    </>
  )
  const onClick = () => {
    item.onSelect?.()
    onNavigate?.()
  }
  const el = item.href ? (
    <a href={item.disabled ? undefined : item.href} aria-current={active ? "page" : undefined} aria-disabled={item.disabled || undefined} onClick={onClick} className={cls}>
      {body}
    </a>
  ) : (
    <button type="button" aria-current={active ? "page" : undefined} aria-disabled={item.disabled || undefined} disabled={item.disabled} onClick={onClick} className={cls}>
      {body}
    </button>
  )
  if (!rail) return el
  return (
    <Tooltip>
      <TooltipTrigger asChild>{el}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  )
}

export function AppNav({ groups, activeId, rail = false, label = "Main", onNavigate }: { groups: NavGroup[]; activeId?: string; rail?: boolean; label?: string; onNavigate?: () => void }) {
  return (
    <nav aria-label={label} className="grid gap-5">
      {groups.map((g, gi) => (
        <div key={g.label ?? gi} role="group" aria-label={g.label}>
          {g.label &&
            (rail ? (
              gi > 0 && <div aria-hidden className="mx-auto mb-3 h-px w-6 bg-sidebar-border" />
            ) : (
              <p aria-hidden className="mb-1.5 px-2.5 text-xs font-semibold text-sidebar-foreground/55">
                {g.label}
              </p>
            ))}
          <ul className="grid gap-0.5">
            {g.items.map((item) => (
              <li key={item.id}>
                <NavLink item={item} active={item.id === activeId} rail={rail} onNavigate={onNavigate} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

/* ---------- shell ---------- */

/** Where a slot is drawn: `rail` when the sidebar is folded, `sheet` when it is the phone sheet, which `closeSheet` closes. */
export interface SlotState {
  rail: boolean
  sheet: boolean
  closeSheet: () => void
}
type Slot = React.ReactNode | ((state: SlotState) => React.ReactNode)
const noop = () => undefined
const render = (slot: Slot | undefined, rail: boolean, state: Partial<SlotState> = {}) =>
  typeof slot === "function" ? slot({ rail, sheet: false, closeSheet: noop, ...state }) : slot

export interface AppShellProps {
  /** Brand or workspace switcher at the top of the sidebar. A function gets `{ rail }`. */
  brand?: Slot
  nav?: NavGroup[]
  activeId?: string
  /** More sidebar content under the nav, such as a list of recent items. A function gets `{ rail, sheet, closeSheet }`. */
  sidebar?: Slot
  /** Account menu or usage at the bottom of the sidebar. A function gets `{ rail }`. */
  sidebarFooter?: Slot
  /** Title and actions in the bar above the page. */
  header?: React.ReactNode
  children: React.ReactNode
  /** Remembers the sidebar width and whether it is folded. */
  storageKey?: string
  defaultSidebarSize?: number
  minSidebarSize?: number
  maxSidebarSize?: number
  defaultCollapsed?: boolean
  /** Keys that fold and unfold the sidebar. Default "mod+b"; null turns it off. */
  toggleKeys?: string | null
  className?: string
}

const RAIL = 68

export function AppShell({
  brand,
  nav = [],
  activeId,
  sidebar,
  sidebarFooter,
  header,
  children,
  storageKey,
  defaultSidebarSize = 256,
  minSidebarSize = 208,
  maxSidebarSize = 360,
  defaultCollapsed,
  toggleKeys = "mod+b",
  className,
}: AppShellProps) {
  const id = React.useId()
  const panel = useResizablePanel({
    defaultSize: defaultSidebarSize,
    min: minSidebarSize,
    max: maxSidebarSize,
    collapsible: true,
    collapsedSize: RAIL,
    defaultCollapsed,
    storageKey,
  })
  const [sheetOpen, setSheetOpen] = React.useState(false)
  const rail = panel.state.collapsed

  useHotkeys(toggleKeys ? [{ keys: toggleKeys, description: tt("Lipat atau buka sidebar"), group: tt("Tata letak"), handler: () => panel.toggle(), allowInInputs: true }] : [])

  // A sheet left open when the window grows past the phone layout would cover the page.
  React.useEffect(() => {
    const mq = matchMedia("(min-width: 768px)")
    const on = () => mq.matches && setSheetOpen(false)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])

  const foldButton = (
    <button
      type="button"
      onClick={panel.toggle}
      aria-expanded={!rail}
      aria-controls={`${id}-sidebar`}
      title={rail ? tt("Buka sidebar") : tt("Lipat sidebar")}
      className="hidden size-8 shrink-0 place-content-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:grid [&_svg]:size-[18px]"
    >
      {rail ? <PanelLeftOpenIcon aria-hidden /> : <PanelLeftCloseIcon aria-hidden />}
      <span className="sr-only">{rail ? "Unfold sidebar" : "Fold sidebar"}</span>
    </button>
  )

  return (
    <div data-slot="app-shell" className={cn("flex h-full min-h-0 bg-background text-foreground", className)}>
      <aside
        id={`${id}-sidebar`}
        aria-label="Sidebar"
        data-rail={rail || undefined}
        style={{ width: panel.size }}
        className={cn(
          "hidden shrink-0 flex-col overflow-hidden bg-sidebar text-sidebar-foreground md:flex",
          !panel.dragging && "transition-[width] duration-300 ease-out-expo motion-reduce:transition-none"
        )}
      >
        {brand && <div className={cn("flex h-14 shrink-0 items-center", rail ? "justify-center px-2" : "px-4")}>{render(brand, rail)}</div>}
        <div className={cn("min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-3", rail ? "px-3" : "px-3")}>
          {nav.length > 0 && <AppNav groups={nav} activeId={activeId} rail={rail} />}
          {render(sidebar, rail)}
        </div>
        {sidebarFooter && <div className={cn("shrink-0 border-t border-sidebar-border p-3", rail && "flex justify-center")}>{render(sidebarFooter, rail)}</div>}
      </aside>
      <ResizeHandle panel={panel} label="sidebar" controls={`${id}-sidebar`} className="hidden md:block" />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border/70 px-3 sm:px-4">
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className="grid size-9 shrink-0 place-content-center rounded-lg text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:hidden [&_svg]:size-5"
            >
              <MenuIcon aria-hidden />
              <span className="sr-only">Open menu</span>
            </button>
            <SheetContent side="left" className="w-[min(86vw,320px)] bg-sidebar text-sidebar-foreground">
              <SheetHeader>
                <SheetTitle className="flex items-center">{render(brand, false, { sheet: true, closeSheet: () => setSheetOpen(false) }) ?? "Menu"}</SheetTitle>
              </SheetHeader>
              <SheetBody className="flex flex-col px-3">
                {nav.length > 0 && <AppNav groups={nav} activeId={activeId} onNavigate={() => setSheetOpen(false)} />}
                {render(sidebar, false, { sheet: true, closeSheet: () => setSheetOpen(false) })}
                {sidebarFooter && <div className="mt-auto border-t border-sidebar-border pt-3">{render(sidebarFooter, false, { sheet: true, closeSheet: () => setSheetOpen(false) })}</div>}
              </SheetBody>
            </SheetContent>
          </Sheet>
          {foldButton}
          <div className="flex min-w-0 flex-1 items-center gap-2">{header}</div>
        </header>
        <main className="min-h-0 flex-1 overflow-auto">{children}</main>
      </div>
    </div>
  )
}

/* ---------- list and detail ---------- */

export interface SplitViewProps {
  list: React.ReactNode
  detail: React.ReactNode
  /** On phones only one pane shows: the detail when this is true. */
  detailOpen: boolean
  /** Phones: the back button on the detail pane. */
  onBack: () => void
  backLabel?: string
  /** Shown in the detail pane on wide screens when nothing is open. */
  placeholder?: React.ReactNode
  storageKey?: string
  defaultListSize?: number
  minListSize?: number
  maxListSize?: number
  listLabel?: string
  className?: string
}

export function SplitView({
  list,
  detail,
  detailOpen,
  onBack,
  backLabel,
  placeholder,
  storageKey,
  defaultListSize = 360,
  minListSize = 280,
  maxListSize = 560,
  listLabel = "Daftar",
  className,
}: SplitViewProps) {
  const id = React.useId()
  const panel = useResizablePanel({ defaultSize: defaultListSize, min: minListSize, max: maxListSize, storageKey })
  return (
    <div data-slot="split-view" className={cn("flex h-full min-h-0", className)} style={{ ["--list-size" as string]: `${panel.size}px` }}>
      <section
        id={`${id}-list`}
        aria-label={listLabel}
        className={cn("min-h-0 w-full shrink-0 flex-col overflow-hidden md:flex md:w-(--list-size)", detailOpen ? "hidden" : "flex")}
      >
        {list}
      </section>
      <ResizeHandle panel={panel} label={listLabel.toLowerCase()} controls={`${id}-list`} className="hidden md:block" />
      <section className={cn("min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex", detailOpen ? "flex" : "hidden")}>
        {detailOpen && (
          <div className="flex h-12 shrink-0 items-center border-b border-border/70 px-2 md:hidden">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4"
            >
              <ArrowLeftIcon aria-hidden /> {backLabel ?? tt("Kembali")}
            </button>
          </div>
        )}
        {detailOpen ? detail : placeholder}
      </section>
    </div>
  )
}
