import type * as React from "react"

import { matchOption } from "../combobox/filter"

/** One entry in the palette: an action to run, or a page of more commands. */
export interface Command {
  id: string
  label: string
  /** Section heading. Commands without one go under "Commands". */
  group?: string
  /** Short hint on the right, such as the current value of a setting. */
  hint?: string
  /** Extra words that should find this command, such as synonyms. */
  keywords?: string[]
  /** Shortcut shown on the right, in the Hotkeys syntax: "mod+shift+n", "g i". Display only. */
  shortcut?: string
  icon?: React.ReactNode
  disabled?: boolean
  /**
   * Runs the command. Return a promise to keep the palette open with a spinner on the row until it settles;
   * a rejected promise shows its message and leaves the palette open.
   */
  run?: () => void | Promise<unknown>
  /** Opens a nested page instead of running. A function loads the page when it opens. */
  children?: Command[] | ((signal: AbortSignal) => Promise<Command[]>)
  /** Search placeholder on this command's page. */
  placeholder?: string
  /** Leave the palette open after run(), for toggles and settings. */
  keepOpen?: boolean
}

export interface CommandMatch {
  command: Command
  /** Labels of the pages above a nested match, outermost first. */
  path: string[]
  score: number
  ranges: [number, number][]
}

export type CommandRow =
  | { kind: "group"; key: string; label: string }
  | { kind: "command"; key: string; match: CommandMatch }

export const DEFAULT_GROUP = "Commands"
export const RECENT_GROUP = "Terakhir dipakai"

/**
 * Ranks the commands of one page for a query. With a query, the static children of each command are searched
 * too, so "dark" finds Theme › Dark without opening Theme first. Recently used commands win ties.
 */
export function searchCommands(commands: readonly Command[], query: string, recent: readonly string[] = []): CommandMatch[] {
  const q = query.trim()
  const flat: { command: Command; path: string[]; order: number }[] = []
  let order = 0
  const walk = (list: readonly Command[], path: string[]) => {
    for (const command of list) {
      flat.push({ command, path, order: order++ })
      if (q && Array.isArray(command.children) && path.length < 2) walk(command.children, [...path, command.label])
    }
  }
  walk(commands, [])
  if (!q) return flat.map(({ command, path }) => ({ command, path, score: 0, ranges: [] }))

  const recency = (id: string) => {
    const i = recent.indexOf(id)
    return i === -1 ? recent.length : i
  }
  const found: (CommandMatch & { order: number; rec: number })[] = []
  for (const { command, path, order } of flat) {
    const m = matchOption(
      { value: command.id, label: command.label, description: [...path, command.hint ?? ""].join(" "), keywords: command.keywords, group: command.group },
      q
    )
    if (!m) continue
    // A nested match ranks just below a top-level one of the same quality.
    found.push({ command, path, score: m.score + path.length * 0.5, ranges: m.ranges, order, rec: recency(command.id) })
  }
  found.sort((a, b) => a.score - b.score || a.rec - b.rec || a.order - b.order)
  return found.map(({ command, path, score, ranges }) => ({ command, path, score, ranges }))
}

/**
 * Turns matches into rows with group headings. Without a query, recently used commands come first under
 * "Recent" and the rest keep their order; with one, groups are ordered by their best match.
 */
export function toCommandRows(matches: readonly CommandMatch[], opts: { query: string; recent?: readonly string[]; maxRecent?: number }): CommandRow[] {
  const rows: CommandRow[] = []
  const groups = new Map<string, CommandMatch[]>()
  const taken = new Set<string>()

  if (!opts.query.trim() && opts.recent?.length) {
    const byId = new Map(matches.map((m) => [m.command.id, m]))
    const recent = opts.recent
      .map((id) => byId.get(id))
      .filter((m): m is CommandMatch => !!m && !m.command.disabled)
      .slice(0, opts.maxRecent ?? 4)
    if (recent.length) {
      groups.set(RECENT_GROUP, recent)
      recent.forEach((m) => taken.add(m.command.id))
    }
  }
  for (const m of matches) {
    if (taken.has(m.command.id)) continue
    const g = m.command.group ?? DEFAULT_GROUP
    const list = groups.get(g)
    if (list) list.push(m)
    else groups.set(g, [m])
  }
  for (const [label, list] of groups) {
    rows.push({ kind: "group", key: `g:${label}`, label })
    for (const m of list) rows.push({ kind: "command", key: [...m.path, m.command.id].join("/"), match: m })
  }
  return rows
}

/** Moves an id to the front of the recent list, without duplicates. */
export function pushRecent(list: readonly string[], id: string, max = 8): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, max)
}

export function loadRecent(key: string | null): string[] {
  if (!key || typeof localStorage === "undefined") return []
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]")
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

export function saveRecent(key: string | null, list: readonly string[]) {
  if (!key || typeof localStorage === "undefined") return
  try {
    localStorage.setItem(key, JSON.stringify(list))
  } catch {
    // Storage full or blocked: recent commands just are not kept.
  }
}
