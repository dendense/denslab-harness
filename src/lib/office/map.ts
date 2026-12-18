// Denah kantor pixel 30×18 tile (16 px). Statis: dibangun sekali per jam (warna langit).

export const T = 16
export const COLS = 30
export const ROWS = 18
export const W = COLS * T
export const H = ROWS * T

export type DeskKind = "boss" | "code" | "art" | "trade"
export interface Desk {
  id: string
  x: number
  y: number
  w: number
  kind: DeskKind
  seatTile: [number, number]
  seat: [number, number]
  screens: [number, number, number, number][]
}
export interface IdleSpot {
  t: [number, number]
  pose: "stand" | "sit"
  dir?: Dir
  note: string
}
export type Dir = "up" | "down" | "left" | "right"

export const grid: number[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(0))
const block = (x: number, y: number, w = 1, h = 1) => {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (grid[j] && i >= 0 && i < COLS) grid[j][i] = 1
}
block(0, 0, COLS, 2)
block(0, 0, 1, ROWS)
block(COLS - 1, 0, 1, ROWS)
block(0, ROWS - 1, COLS, 1)
block(9, 2, 1, 7)
block(1, 8, 4, 1)
block(7, 8, 3, 1) // partisi ruang orchestrator, pintu di x = 5..6

export const DESKS: Desk[] = (
  [
    { id: "orch", x: 3, y: 4, w: 3, kind: "boss" },
    { id: "ws1", x: 12, y: 4, w: 2, kind: "code" },
    { id: "ws2", x: 15, y: 4, w: 2, kind: "code" },
    { id: "ws3", x: 18, y: 4, w: 2, kind: "art" },
    { id: "ws4", x: 21, y: 4, w: 2, kind: "trade" },
    { id: "ws5", x: 12, y: 8, w: 2, kind: "code" },
    { id: "ws6", x: 15, y: 8, w: 2, kind: "code" },
    { id: "ws7", x: 18, y: 8, w: 2, kind: "code" },
    { id: "ws8", x: 21, y: 8, w: 2, kind: "code" },
  ] as const
).map((d) => {
  block(d.x, d.y, d.w, 1)
  return {
    ...d,
    seatTile: [d.x + (d.w > 2 ? 1 : 0), d.y + 1] as [number, number],
    seat: [d.x * T + (d.w * T) / 2, (d.y + 1) * T + 11] as [number, number],
    screens: [],
  }
})

block(1, 2, 2, 1)
block(25, 4, 3, 3)
block(1, 11, 5, 1)
block(4, 13, 3, 1)
block(27, 12, 2, 2)
block(24, 12, 1, 1)
block(22, 16, 3, 1)
block(17, 3, 1, 1)
export const PLANTS: [number, number][] = [
  [8, 2],
  [10, 2],
  [23, 2],
  [28, 2],
  [1, 16],
  [10, 16],
  [28, 16],
]
PLANTS.forEach(([x, y]) => block(x, y))

export const IDLE_SPOTS: IdleSpot[] = [
  { t: [2, 12], pose: "stand", dir: "up", note: "ngopi" },
  { t: [3, 12], pose: "stand", dir: "up", note: "ngopi" },
  { t: [4, 15], pose: "sit", note: "istirahat" },
  { t: [6, 15], pose: "sit", note: "istirahat" },
  { t: [13, 14], pose: "sit", note: "santai" },
  { t: [16, 14], pose: "sit", note: "santai" },
  { t: [19, 14], pose: "sit", note: "membaca" },
  { t: [24, 9], pose: "stand", dir: "up", note: "diskusi" },
  { t: [26, 8], pose: "stand", dir: "up", note: "rapat" },
  { t: [25, 13], pose: "stand", dir: "left", note: "minum" },
  { t: [20, 11], pose: "stand", dir: "down", note: "jalan-jalan" },
]

export const DOOR_TILE: [number, number] = [5, 9]

export function bfs(from: [number, number], to: [number, number]): [number, number][] {
  const [sx, sy] = from
  const [tx, ty] = to
  const key = (x: number, y: number) => y * COLS + x
  const prev = new Map<number, [number, number] | null>([[key(sx, sy), null]])
  const q: [number, number][] = [[sx, sy]]
  while (q.length) {
    const [x, y] = q.shift()!
    if (x === tx && y === ty) break
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx
      const ny = y + dy
      const k = key(nx, ny)
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || prev.has(k)) continue
      if (grid[ny][nx] && !(nx === tx && ny === ty)) continue
      prev.set(k, [x, y])
      q.push([nx, ny])
    }
  }
  if (!prev.has(key(tx, ty))) return []
  const path: [number, number][] = []
  let c: [number, number] | null | undefined = [tx, ty]
  while (c) {
    path.unshift(c)
    c = prev.get(key(c[0], c[1]))
  }
  return path.slice(1).map(([x, y]) => [x * T + 8, y * T + 12])
}

export const tileOf = (px: number, py: number): [number, number] => [
  Math.max(1, Math.min(COLS - 2, Math.floor(px / T))),
  Math.max(2, Math.min(ROWS - 2, Math.floor((py - 4) / T))),
]

export function isNightHour(h = new Date().getHours()) {
  return h >= 18 || h < 6
}

/* ---------- latar statis ---------- */
export function buildBackground(night: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas")
  c.width = W
  c.height = H
  const g = c.getContext("2d")!
  const R = (x: number, y: number, w: number, h: number, col: string) => {
    g.fillStyle = col
    g.fillRect(x, y, w, h)
  }
  for (let y = 2; y < ROWS - 1; y++)
    for (let x = 1; x < COLS - 1; x++) {
      R(x * T, y * T, T, T, y % 2 ? "#d9c7a6" : "#d3c09e")
      R(x * T, y * T + T - 1, T, 1, "#c2ad89")
      if ((x + y) % 3 === 0) R(x * T + ((y * 7) % T), y * T, 1, T - 1, "#c8b490")
    }
  R(1 * T, 2 * T, 8 * T, 6 * T, "#0f6d6e")
  g.strokeStyle = "#0b5657"
  g.lineWidth = 2
  g.strokeRect(1 * T + 3, 2 * T + 3, 8 * T - 6, 6 * T - 6)
  for (let i = 0; i < 8; i++) R(1 * T + 8 + i * 15, 7 * T + 6, 6, 2, "#138a8b")
  for (let y = 11; y < ROWS - 1; y++) for (let x = 1; x < 9; x++) R(x * T, y * T, T, T, (x + y) % 2 ? "#e9eeec" : "#d6dfdb")
  R(24 * T, 3 * T, 5 * T, 6 * T, "#9fd6c0")
  g.strokeStyle = "#7fc3aa"
  g.strokeRect(24 * T + 2, 3 * T + 2, 5 * T - 4, 6 * T - 4)
  R(12 * T, 13 * T, 9 * T, 3 * T, "#6c71b5")
  for (let x = 12 * T + 4; x < 21 * T - 4; x += 8) {
    R(x, 13 * T + 3, 4, 1, "#8a8fd0")
    R(x + 4, 16 * T - 4, 4, 1, "#8a8fd0")
  }
  R(0, 0, W, T, "#1f2726")
  R(0, T, W, T, "#45524f")
  R(0, 2 * T - 3, W, 3, "#2b3533")
  const h = new Date().getHours()
  const sky = night ? "#14234a" : h < 8 ? "#f6b98a" : h > 16 ? "#f29a6a" : "#8fd3e8"
  ;(
    [
      [11, 2],
      [14, 2],
      [18, 2],
      [21, 2],
    ] as const
  ).forEach(([x, w]) => {
    R(x * T + 2, T + 2, w * T - 4, T - 7, "#cfd8d5")
    R(x * T + 4, T + 4, w * T - 8, T - 11, sky)
    if (night) {
      R(x * T + 8, T + 6, 1, 1, "#fff")
      R(x * T + 20, T + 8, 1, 1, "#fff")
    } else R(x * T + 6, T + 6, 6, 2, "rgba(255,255,255,.7)")
    R(x * T + (w * T) / 2 - 1, T + 4, 1, T - 11, "#cfd8d5")
  })
  R(2 * T, T + 4, 5 * T, T - 9, "#0b1110")
  g.fillStyle = "#19a3a4"
  g.font = "bold 7px monospace"
  g.fillText("DENSLAB", 2 * T + 12, T + 11)
  R(24 * T + 4, T + 2, 4 * T, T - 6, "#f5f7f6")
  g.strokeStyle = "#0b3289"
  g.lineWidth = 1
  g.beginPath()
  g.moveTo(24 * T + 10, T + 8)
  g.lineTo(24 * T + 30, T + 5)
  g.lineTo(24 * T + 44, T + 9)
  g.stroke()
  R(24 * T + 50, T + 5, 10, 2, "#f74835")
  R(24 * T + 50, T + 9, 14, 1, "#008c8d")
  R(0, 0, T / 2, H, "#1f2726")
  R(W - T / 2, 0, T / 2, H, "#1f2726")
  R(0, H - T / 2, W, T / 2, "#1f2726")
  R(T / 2, 2 * T, T / 2, H - 2.5 * T, "#2b3533")
  R(W - T, 2 * T, T / 2, H - 2.5 * T, "#2b3533")
  R(0, H - T, W, T / 2, "#2b3533")
  g.fillStyle = "rgba(170,220,235,.45)"
  g.fillRect(9 * T + 5, 2 * T, 6, 7 * T)
  g.fillRect(1 * T, 8 * T + 5, 4 * T, 6)
  g.fillRect(7 * T, 8 * T + 5, 3 * T, 6)
  g.fillStyle = "#7d9a9a"
  g.fillRect(9 * T + 5, 2 * T, 1, 7 * T)
  g.fillRect(9 * T + 10, 2 * T, 1, 7 * T)
  g.fillRect(1 * T, 8 * T + 5, 4 * T, 1)
  g.fillRect(7 * T, 8 * T + 5, 3 * T, 1)
  R(1 * T, 2 * T, 2 * T, T, "#5a3d28")
  ;["#f74835", "#008c8d", "#ebe3a5", "#53589a", "#ff8a00", "#c0ebd7"].forEach((c, i) => R(1 * T + 2 + i * 5, 2 * T + 2, 4, 11, c))
  DESKS.forEach((d) => drawDeskStatic(g, d))
  R(25 * T + 2, 4 * T + 2, 3 * T - 4, 3 * T - 4, "#7a5638")
  R(25 * T + 2, 7 * T - 4, 3 * T - 4, 2, "#5a3d28")
  R(25 * T + 10, 5 * T + 6, 10, 6, "#f5f7f6")
  ;(
    [
      [24, 5],
      [28, 5],
      [26, 3],
      [26, 7],
    ] as const
  ).forEach(([x, y]) => R(x * T + 4, y * T + 4, 8, 8, "#2b3533"))
  R(1 * T, 11 * T, 5 * T, T, "#8a8f8e")
  R(1 * T, 11 * T, 5 * T, 3, "#b9c1bf")
  R(1 * T + 3, 11 * T - 4, 10, 14, "#2f2f2f")
  R(1 * T + 5, 11 * T + 2, 6, 4, "#c0392b")
  R(3 * T + 2, 11 * T + 4, 12, 7, "#cfd8d5")
  R(3 * T + 5, 11 * T + 6, 6, 3, "#8fc2d6")
  R(5 * T + 1, 10 * T + 2, 14, T + 12, "#e8eeec")
  R(5 * T + 1, 11 * T + 3, 14, 1, "#b9c1bf")
  R(5 * T + 12, 10 * T + 6, 1, 4, "#888")
  R(4 * T, 15 * T, 3 * T, T, "#53589a")
  R(4 * T, 16 * T - 4, 3 * T, 4, "#3e4277")
  R(4 * T, 15 * T, 2, T, "#3e4277")
  R(7 * T - 2, 15 * T, 2, T, "#3e4277")
  R(4 * T + 4, 13 * T + 4, 3 * T - 8, 8, "#7a5638")
  ;(
    [
      [13, 14],
      [16, 14],
      [19, 14],
    ] as const
  ).forEach(([x, y], i) => {
    g.fillStyle = ["#ff8a00", "#19a3a4", "#f74835"][i]
    g.beginPath()
    g.ellipse(x * T + 8, y * T + 10, 7, 6, 0, 0, 7)
    g.fill()
  })
  R(27 * T, 12 * T - 6, 2 * T, 2 * T + 6, "#1b1f1e")
  for (let i = 0; i < 5; i++) R(27 * T + 3, 12 * T - 3 + i * 7, 2 * T - 6, 4, "#2b3533")
  R(24 * T + 3, 12 * T - 6, 10, 20, "#e8eeec")
  R(24 * T + 4, 12 * T - 5, 8, 8, "#8fd3e8")
  R(22 * T, 16 * T, 3 * T, T, "#5a3d28")
  for (let i = 0; i < 9; i++) R(22 * T + 2 + i * 5, 16 * T + 2, 4, 11, ["#ebe3a5", "#0b3289", "#c0ebd7", "#a42423"][i % 4])
  R(17 * T + 3, 3 * T, 10, 12, "#fff4f8")
  R(17 * T + 5, 3 * T + 2, 6, 6, "#f3a6c8")
  R(17 * T + 7, 3 * T + 12, 2, 4, "#7a5638")
  PLANTS.forEach(([x, y]) => {
    R(x * T + 4, y * T + 9, 8, 6, "#a24f2a")
    g.fillStyle = "#2f8f5b"
    g.beginPath()
    g.arc(x * T + 8, y * T + 6, 6, 0, 7)
    g.fill()
    g.fillStyle = "#46b071"
    g.beginPath()
    g.arc(x * T + 6, y * T + 4, 3, 0, 7)
    g.fill()
  })
  return c
}

function drawDeskStatic(g: CanvasRenderingContext2D, d: Desk) {
  const x0 = d.x * T
  const y0 = d.y * T
  const w = d.w * T
  g.fillStyle = "#8a6446"
  g.fillRect(x0 + 1, y0 + 2, w - 2, 12)
  g.fillStyle = "#6a4a32"
  g.fillRect(x0 + 1, y0 + 14, w - 2, 2)
  g.fillStyle = "#d9dedc"
  g.fillRect(x0 + w / 2 - 5, y0 + 10, 10, 2)
  g.fillStyle = ["#ff8a00", "#f5f7f6", "#19a3a4"][d.x % 3]
  g.fillRect(x0 + 3, y0 + 6, 3, 3)
  d.screens = []
  const mon = (cx: number, mw = 14) => {
    g.fillStyle = "#1b1f1e"
    g.fillRect(cx - mw / 2, y0 - 3, mw, 10)
    g.fillRect(cx - 1, y0 + 7, 2, 2)
    d.screens.push([cx - mw / 2 + 1, y0 - 2, mw - 2, 8])
  }
  if (d.kind === "trade") {
    mon(x0 + w / 2 - 12, 12)
    mon(x0 + w / 2, 12)
    mon(x0 + w / 2 + 12, 12)
  } else if (d.kind === "boss") {
    mon(x0 + w / 2 - 9, 16)
    mon(x0 + w / 2 + 9, 16)
    g.fillStyle = "#ebe3a5"
    g.fillRect(x0 + w - 8, y0 + 4, 4, 4)
    g.fillStyle = "#2f8f5b"
    g.fillRect(x0 + 4, y0 + 3, 4, 4)
  } else if (d.kind === "art") {
    mon(x0 + w / 2 + 3, 14)
    g.fillStyle = "#2b3533"
    g.fillRect(x0 + 4, y0 + 8, 8, 5)
  } else mon(x0 + w / 2, 14)
}
