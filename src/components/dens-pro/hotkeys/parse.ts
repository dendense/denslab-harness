/*
 * Keyboard shortcut strings, parsed and matched. No DOM beyond the event shape,
 * so it is unit tested.
 *
 * Syntax: modifiers and one key joined by "+", alternatives by ",".
 *   "mod+k"     Cmd+K on Apple devices, Ctrl+K elsewhere
 *   "shift+/"   also written "?"
 *   "g i"       a sequence: G, then I within a second
 *   "escape", "arrowup", "enter", "space", "delete", "backspace"
 */

export interface Combo {
  key: string
  mod: boolean
  ctrl: boolean
  meta: boolean
  alt: boolean
  shift: boolean
}

export type Shortcut = Combo[] // a sequence of one or more combos

const ALIAS: Record<string, string> = {
  esc: "escape",
  return: "enter",
  up: "arrowup",
  down: "arrowdown",
  left: "arrowleft",
  right: "arrowright",
  del: "delete",
  plus: "+",
  comma: ",",
  " ": "space",
}

/** Characters that need Shift on a US layout; matching ignores Shift for them. */
const SHIFTED = new Set("?!@#$%^&*()_+{}|:\"<>~".split(""))

export function parseCombo(text: string): Combo {
  const parts = text.toLowerCase().split("+").map((p) => p.trim())
  // "mod++" means mod and the plus key.
  if (text.endsWith("++")) parts.splice(parts.length - 2, 2, "+")
  const combo: Combo = { key: "", mod: false, ctrl: false, meta: false, alt: false, shift: false }
  for (const p of parts) {
    if (p === "mod") combo.mod = true
    else if (p === "ctrl" || p === "control") combo.ctrl = true
    else if (p === "cmd" || p === "meta" || p === "command") combo.meta = true
    else if (p === "alt" || p === "option") combo.alt = true
    else if (p === "shift") combo.shift = true
    else combo.key = ALIAS[p] ?? p
  }
  // "shift+/" is what produces "?" on a US layout.
  if (combo.shift && combo.key === "/") {
    combo.key = "?"
    combo.shift = false
  }
  return combo
}

/** "mod+k, ctrl+p" gives two alternatives; "g i" is a two-step sequence. */
export function parseShortcut(text: string): Shortcut[] {
  return text
    .split(/,(?!\s*$)/)
    .map((alt) => alt.trim())
    .filter(Boolean)
    .map((alt) => alt.split(/\s+/).map(parseCombo))
}

export interface KeyLike {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}

export function normaliseKey(key: string) {
  const k = key.toLowerCase()
  return k === " " ? "space" : k === "esc" ? "escape" : k
}

export function matchCombo(e: KeyLike, c: Combo, isApple: boolean) {
  const key = normaliseKey(e.key)
  if (key !== c.key) return false
  const wantCtrl = c.ctrl || (c.mod && !isApple)
  const wantMeta = c.meta || (c.mod && isApple)
  if (e.ctrlKey !== wantCtrl || e.metaKey !== wantMeta || e.altKey !== c.alt) return false
  // Shifted symbols already include Shift in the key itself.
  if (!SHIFTED.has(c.key) && e.shiftKey !== c.shift) return false
  return true
}

/** How a shortcut reads on screen: ⌘K on Apple devices, Ctrl K elsewhere. */
export function formatCombo(c: Combo, isApple: boolean): string[] {
  const out: string[] = []
  if (c.ctrl || (c.mod && !isApple)) out.push(isApple ? "⌃" : "Ctrl")
  if (c.alt) out.push(isApple ? "⌥" : "Alt")
  if (c.shift) out.push(isApple ? "⇧" : "Shift")
  if (c.meta || (c.mod && isApple)) out.push(isApple ? "⌘" : "Win")
  const names: Record<string, string> = {
    escape: "Esc",
    enter: "Enter",
    space: "Space",
    arrowup: "↑",
    arrowdown: "↓",
    arrowleft: "←",
    arrowright: "→",
    backspace: "Backspace",
    delete: "Delete",
    tab: "Tab",
  }
  out.push(names[c.key] ?? (c.key.length === 1 ? c.key.toUpperCase() : c.key[0].toUpperCase() + c.key.slice(1)))
  return out
}
