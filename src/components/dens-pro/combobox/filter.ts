// Matching and ranking for Combobox and Multi-select. No React, so it can be tested alone.

export interface ComboOption {
  value: string
  label: string
  /** Second line under the label. Searched too. */
  description?: string
  /** Options with the same group are listed under one heading. */
  group?: string
  /** Extra words that should find this option, e.g. a city's airport code. */
  keywords?: string[]
  disabled?: boolean
}

export interface Match {
  option: ComboOption
  /** Lower is better: 0 label starts with the query, 1 a word starts with it, 2 inside a word, 3 only other fields match. */
  score: number
  /** Character ranges of the label to highlight, [start, end). */
  ranges: [number, number][]
}

/** Lower-cases and strips accents, so "kopi" finds "Kopí" and "cafe" finds "Café". Keeps the length of precomposed text. */
export function normalise(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").normalize("NFC").toLowerCase()
}

const WORD_EDGE = /[\s\-_/(.,&]/

export function matchOption(option: ComboOption, query: string): Match | null {
  const q = normalise(query.trim())
  if (!q) return { option, score: 0, ranges: [] }
  const label = normalise(option.label)

  const at = label.indexOf(q)
  if (at >= 0) {
    // Prefer a hit at the start of a word over one inside a word ("ar" → "Arabica" before "Sugar").
    let i = at
    let score = 2
    while (i >= 0) {
      if (i === 0) {
        score = 0
        break
      }
      if (WORD_EDGE.test(label[i - 1])) {
        score = 1
        break
      }
      i = label.indexOf(q, i + 1)
    }
    const start = score === 2 ? at : i
    return { option, score, ranges: [[start, start + q.length]] }
  }

  // Several words: each must appear somewhere, in any order ("bali kintamani" finds "Kintamani, Bali").
  const words = q.split(/\s+/)
  const extra = normalise([option.description ?? "", ...(option.keywords ?? [])].join(" "))
  const ranges: [number, number][] = []
  for (const w of words) {
    const j = label.indexOf(w)
    if (j >= 0) ranges.push([j, j + w.length])
    else if (!extra.includes(w)) return null
  }
  return { option, score: ranges.length === words.length ? 2 : 3, ranges: ranges.sort((a, b) => a[0] - b[0]) }
}

/** Matches in rank order; equal ranks keep the order the options were given in. */
export function filterOptions(options: readonly ComboOption[], query: string): Match[] {
  const out: (Match & { i: number })[] = []
  options.forEach((o, i) => {
    const m = matchOption(o, query)
    if (m) out.push({ ...m, i })
  })
  return out.sort((a, b) => a.score - b.score || a.i - b.i).map(({ i: _i, ...m }) => m)
}

export type Row =
  | { kind: "group"; label: string; key: string }
  | { kind: "option"; match: Match; key: string }
  | { kind: "create"; query: string; key: string }

/**
 * Flattens matches into rows for one scrolling list. Groups keep together and come in the
 * order of their best match, so the best result is still near the top while searching.
 */
export function toRows(matches: readonly Match[]): Row[] {
  const order: string[] = []
  const byGroup = new Map<string, Match[]>()
  for (const m of matches) {
    const g = m.option.group ?? ""
    if (!byGroup.has(g)) {
      byGroup.set(g, [])
      order.push(g)
    }
    byGroup.get(g)!.push(m)
  }
  const rows: Row[] = []
  for (const g of order) {
    if (g) rows.push({ kind: "group", label: g, key: `g:${g}` })
    for (const m of byGroup.get(g)!) rows.push({ kind: "option", match: m, key: `o:${m.option.value}` })
  }
  return rows
}

/** Splits text into plain and highlighted parts for the given ranges. */
export function splitByRanges(text: string, ranges: readonly [number, number][]) {
  const parts: { text: string; hit: boolean }[] = []
  let at = 0
  for (const [s, e] of ranges) {
    const start = Math.max(at, Math.min(s, text.length))
    const end = Math.min(e, text.length)
    if (end <= start) continue
    if (start > at) parts.push({ text: text.slice(at, start), hit: false })
    parts.push({ text: text.slice(start, end), hit: true })
    at = end
  }
  if (at < text.length) parts.push({ text: text.slice(at), hit: false })
  return parts
}
