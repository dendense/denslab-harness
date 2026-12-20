// Denah kantor pixel 30×18 tile (16 px), mengikuti gambar referensi Deny (Des 2026): ruang orchestrator,
// 2×4 kubikel, ruang rapat, dapur, lounge dengan TV, pojok server dan rak buku.
// Statis: dibangun sekali per jam (warna langit). Animasi (LED, lampu, TV, uap) ada di draw.ts.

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

/* ---------- tabrakan ----------
 * Dua layout: "photo" (dipetakan dari foto referensi, latar bawaan) dan "pixel" (denah yang digambar kode).
 * Meja agent (DESKS) dan pintu sama di keduanya; perabot lain berbeda. setLayout() memilih yang aktif. */
export type Layout = "photo" | "pixel"
const emptyGrid = () => Array.from({ length: ROWS }, () => Array<number>(COLS).fill(0))
const fill = (gr: number[][], x: number, y: number, w = 1, h = 1) => {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (gr[j] && i >= 0 && i < COLS) gr[j][i] = 1
}
const pixelGrid = emptyGrid()
const block = (x: number, y: number, w = 1, h = 1) => fill(pixelGrid, x, y, w, h)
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

// Kubikel: panel belakang di atas tiap deret meja dan sekat samping di antara meja.
for (const row of [4, 8]) {
  block(11, row - 1, 13, 1)
  for (const x of [11, 14, 17, 20, 23]) block(x, row, 1, 1)
}

block(1, 2, 2, 1) // rak buku ruang orchestrator
// Ruang rapat: meja panjang.
block(25, 4, 3, 3)
// Dapur: lemari atas + konter, mesin kopi, kulkas, rak camilan, dispenser.
block(1, 10, 5, 2)
block(1, 12, 1, 1)
block(6, 10, 1, 2)
block(7, 10, 1, 1)
block(8, 10, 1, 2)
block(4, 13, 3, 1) // meja makan
// Lounge: meja bundar kecil, konsol TV, meja kopi, lengan sofa L, lampu lantai.
block(14, 14, 1, 1)
block(19, 12, 2, 1)
block(19, 14, 2, 1)
block(21, 14, 1, 1)
block(22, 13, 1, 1)
// Pojok server dan rak buku.
block(27, 12, 2, 3)
block(25, 16, 3, 1)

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

const PIXEL_IDLE_SPOTS: IdleSpot[] = [
  { t: [2, 12], pose: "stand", dir: "up", note: "ngopi" },
  { t: [3, 12], pose: "stand", dir: "up", note: "ngopi" },
  { t: [8, 12], pose: "stand", dir: "up", note: "minum" },
  { t: [4, 15], pose: "sit", note: "istirahat" },
  { t: [6, 15], pose: "sit", note: "istirahat" },
  { t: [13, 13], pose: "sit", note: "santai" },
  { t: [15, 13], pose: "sit", note: "santai" },
  { t: [13, 15], pose: "sit", note: "ngobrol" },
  { t: [15, 15], pose: "sit", note: "ngobrol" },
  { t: [17, 14], pose: "sit", note: "membaca" },
  { t: [19, 15], pose: "sit", note: "nonton TV" },
  { t: [20, 15], pose: "sit", note: "main game" },
  { t: [24, 9], pose: "stand", dir: "up", note: "diskusi" },
  { t: [26, 8], pose: "stand", dir: "up", note: "rapat" },
  { t: [26, 15], pose: "stand", dir: "down", note: "cari buku" },
]

export const DOOR_TILE: [number, number] = [5, 9]

/* ---------- layout foto ----------
 * Foto 2000×1125: lantai x 81–1922, y 145–1061 = tile 1–28 × baris 2–16 (1 tile ≈ 65,75 × 61,07 px foto).
 * Setiap blok di bawah diukur dari perabot di foto. */
const photoGrid = emptyGrid()
const pb = (x: number, y: number, w = 1, h = 1) => fill(photoGrid, x, y, w, h)
pb(0, 0, COLS, 2)
pb(0, 0, 1, ROWS)
pb(COLS - 1, 0, 1, ROWS)
pb(0, ROWS - 1, COLS, 1)
// Ruang orchestrator: partisi kaca kanan (x 9) dan bawah (baris 8, pintu x 5–6), meja, rak buku, tanaman.
pb(9, 2, 1, 8)
pb(1, 8, 4, 1)
pb(7, 8, 2, 1)
pb(3, 4, 3, 1)
pb(1, 2, 2, 1)
pb(8, 2)
// Tanaman atas.
pb(10, 2)
pb(23, 2)
pb(28, 2)
// Kubikel: panel belakang (baris 3 dan 7), meja (baris 4 dan 8), sekat samping sampai baris kursi.
for (const [back, rows] of [
  [3, [3, 4, 5]],
  [7, [7, 8, 9, 10]],
] as const) {
  pb(11, back, 12, 1)
  for (const x of [11, 14, 17, 20, 22]) for (const r of rows) pb(x, r)
}
DESKS.forEach((d) => pb(d.x, d.y, d.w, 1))
// Ruang rapat: meja panjang dan 8 kursi (kursi bisa diduduki sebagai titik santai).
pb(25, 4, 3, 4)
for (const r of [4, 5, 6]) {
  pb(24, r)
  pb(28, r)
}
pb(26, 3)
pb(26, 8)
// Dapur: lemari + konter (x 1–4), kulkas (x 5), rak camilan (x 6), rak cangkir + tempat sampah (x 7),
// dispenser (x 8), konter L kiri dengan mesin kopi, meja makan, sofa.
pb(1, 10, 4, 3)
pb(5, 10, 1, 3)
pb(6, 11, 1, 2)
pb(7, 10, 1, 3)
pb(8, 11, 1, 2)
pb(1, 13, 2, 2)
pb(4, 14, 3, 1)
pb(4, 16, 3, 1)
// Lounge: meja bundar kecil, TV + konsol, meja kopi, lengan sofa L, lampu lantai.
pb(14, 15)
pb(18, 12, 3, 2)
pb(18, 14, 3, 1)
pb(19, 15, 2, 1)
pb(21, 15, 1, 2)
pb(22, 13, 1, 2)
// Rak server dan rak buku.
pb(27, 12, 2, 3)
pb(25, 16, 3, 1)

const PHOTO_IDLE_SPOTS: IdleSpot[] = [
  { t: [3, 13], pose: "stand", dir: "up", note: "masak" },
  { t: [2, 15], pose: "stand", dir: "up", note: "ngopi" },
  { t: [8, 13], pose: "stand", dir: "up", note: "minum" },
  { t: [5, 13], pose: "stand", dir: "down", note: "makan" },
  { t: [4, 16], pose: "sit", note: "istirahat" },
  { t: [6, 16], pose: "sit", note: "istirahat" },
  { t: [13, 14], pose: "sit", note: "santai" },
  { t: [15, 14], pose: "sit", note: "santai" },
  { t: [13, 15], pose: "sit", note: "ngobrol" },
  { t: [15, 15], pose: "sit", note: "ngobrol" },
  { t: [17, 15], pose: "sit", note: "membaca" },
  { t: [18, 16], pose: "sit", note: "nonton TV" },
  { t: [20, 16], pose: "sit", note: "main game" },
  { t: [24, 5], pose: "sit", note: "rapat" },
  { t: [28, 6], pose: "sit", note: "rapat" },
  { t: [24, 8], pose: "stand", dir: "up", note: "diskusi" },
  { t: [26, 13], pose: "stand", dir: "right", note: "cek server" },
  { t: [26, 15], pose: "stand", dir: "down", note: "cari buku" },
]

export const LAYOUTS: Record<Layout, { grid: number[][]; spots: IdleSpot[] }> = {
  photo: { grid: photoGrid, spots: PHOTO_IDLE_SPOTS },
  pixel: { grid: pixelGrid, spots: PIXEL_IDLE_SPOTS },
}
/** Layout aktif (ikut latar kantor). Diekspor sebagai binding hidup. */
export let grid = photoGrid
export let IDLE_SPOTS = PHOTO_IDLE_SPOTS
export let layout: Layout = "photo"
export function setLayout(l: Layout) {
  layout = l
  grid = LAYOUTS[l].grid
  IDLE_SPOTS = LAYOUTS[l].spots
}

/** Kubikel: batas kiri (px) tiap meja kerja, 3 tile lebar, berpusat di meja. */
export const cubicleX = (d: Desk) => d.x * T - T / 2
/** Lampu meja (menyala di malam hari): meja yang punya lampu di gambar referensi. */
export const DESK_LAMPS: Record<string, [number, number]> = { ws7: [19 * T + 13, 8 * T - 1], ws8: [22 * T + 12, 8 * T - 1] }
/** Posisi barang beranimasi (px). */
export const SPOTS = {
  tv: [19 * T + 2, 11 * T + 3, 2 * T - 4, 12] as [number, number, number, number],
  coffee: [1 * T + 5, 12 * T - 2] as [number, number],
  microwave: [4 * T + 10, 10 * T + 13] as [number, number],
  fridge: [6 * T + 11, 10 * T + 6] as [number, number],
  dispenser: [8 * T + 5, 10 * T + 3] as [number, number],
  racks: [27 * T + 2, 12 * T - 4] as [number, number],
  router: [27 * T + 12, 16 * T + 1] as [number, number],
  lamp: [22 * T + 8, 13 * T - 4] as [number, number],
  windows: [
    [11, 2],
    [14, 2],
    [18, 2],
    [21, 2],
  ] as [number, number][],
}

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

type G = CanvasRenderingContext2D

/**
 * Perabot 3/4 (gaya pixel modern, tidak flat): permukaan atas + garis highlight 1px, sisi depan lebih gelap
 * setinggi `fh`, garis dasar gelap. Tapak tetap (x, y, w, h), jadi tabrakan di grid tidak berubah.
 */
function box(g: G, x: number, y: number, w: number, h: number, top: string, front: string, fh = 4, light = "rgba(255,255,255,.28)") {
  g.fillStyle = top
  g.fillRect(x, y, w, h - fh)
  g.fillStyle = light
  g.fillRect(x, y, w, 1)
  g.fillRect(x, y, 1, h - fh)
  g.fillStyle = front
  g.fillRect(x, y + h - fh, w, fh)
  g.fillStyle = "rgba(255,255,255,.10)"
  g.fillRect(x, y + h - fh, w, 1)
  g.fillStyle = "rgba(0,0,0,.28)"
  g.fillRect(x, y + h - 1, w, 1)
}

const rect = (g: G, x: number, y: number, w: number, h: number, c: string) => {
  g.fillStyle = c
  g.fillRect(x, y, w, h)
}
const disc = (g: G, x: number, y: number, rx: number, ry: number, c: string) => {
  g.fillStyle = c
  g.beginPath()
  g.ellipse(x, y, rx, ry, 0, 0, 7)
  g.fill()
}

/** Tanaman pot: rim terang, sisi gelap, daun tiga nada. */
function plant(g: G, x: number, y: number) {
  box(g, x + 4, y + 9, 8, 6, "#b85d33", "#8c4423", 3)
  rect(g, x + 3, y + 9, 10, 1, "#cf7a4c")
  disc(g, x + 8, y + 6, 6, 6, "#25734a")
  disc(g, x + 7, y + 5, 5, 5, "#2f8f5b")
  disc(g, x + 5, y + 3, 3, 3, "#46b071")
  disc(g, x + 10, y + 4, 2, 2, "#5fc98a")
}

/** Kursi kantor dari atas (sandaran + dudukan + roda). */
function chair(g: G, cx: number, cy: number) {
  rect(g, cx - 6, cy + 1, 12, 2, "rgba(0,0,0,.18)")
  rect(g, cx - 5, cy - 7, 10, 5, "#2b3533")
  rect(g, cx - 5, cy - 7, 10, 1, "#46524f")
  rect(g, cx - 6, cy - 3, 12, 4, "#1b2221")
  rect(g, cx - 6, cy - 3, 12, 1, "#33403d")
  rect(g, cx - 5, cy + 1, 2, 1, "#111")
  rect(g, cx + 3, cy + 1, 2, 1, "#111")
}

export function buildBackground(night: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas")
  c.width = W
  c.height = H
  const g = c.getContext("2d")!
  const R = (x: number, y: number, w: number, h: number, col: string) => rect(g, x, y, w, h, col)
  const shadow = (x: number, y: number, w: number) => R(x + 2, y, w - 2, 3, "rgba(30,20,10,.16)")

  /* ----- lantai kayu ----- */
  for (let y = 2; y < ROWS - 1; y++)
    for (let x = 1; x < COLS - 1; x++) {
      const tone = (x * 7 + y * 13) % 5
      R(x * T, y * T, T, T, ["#e2cfa9", "#dcc8a2", "#dfcca6", "#d8c39d", "#e1cea8"][tone])
      R(x * T, y * T + T - 1, T, 1, "#c9b38d")
      if ((x + y) % 2 === 0) R(x * T + (y % 2 ? 5 : 11), y * T, 1, T - 1, "#cfba94")
      if (tone === 0) R(x * T + 3, y * T + 6, 2, 1, "#d3be98")
    }
  // Ambient occlusion di dekat dinding.
  const ao = (x0: number, y0: number, x1: number, y1: number, x: number, y: number, w: number, h: number) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1)
    gr.addColorStop(0, "rgba(40,28,14,.22)")
    gr.addColorStop(1, "rgba(40,28,14,0)")
    g.fillStyle = gr
    g.fillRect(x, y, w, h)
  }
  ao(0, 2 * T, 0, 2 * T + 12, T, 2 * T, W - 2 * T, 12)
  ao(T, 0, T + 10, 0, T, 2 * T, 10, H - 3 * T)
  ao(W - T, 0, W - T - 10, 0, W - T - 10, 2 * T, 10, H - 3 * T)
  ao(0, H - T, 0, H - T - 8, T, H - T - 8, W - 2 * T, 8)
  // Sinar jendela diagonal di lantai.
  SPOTS.windows.forEach(([x, w]) => {
    const gr = g.createLinearGradient(0, 2 * T, 0, 8 * T)
    gr.addColorStop(0, night ? "rgba(140,170,255,.10)" : "rgba(255,246,214,.34)")
    gr.addColorStop(1, "rgba(255,246,214,0)")
    g.fillStyle = gr
    g.beginPath()
    g.moveTo(x * T + 2, 2 * T)
    g.lineTo(x * T + w * T - 2, 2 * T)
    g.lineTo(x * T + w * T + 22, 8 * T)
    g.lineTo(x * T + 18, 8 * T)
    g.closePath()
    g.fill()
  })

  /* ----- ruang orchestrator (karpet teal, bingkai putus-putus) ----- */
  R(1 * T, 2 * T, 8 * T, 6 * T, "#0f6d6e")
  R(1 * T, 2 * T, 8 * T, 1, "rgba(255,255,255,.12)")
  R(1 * T, 8 * T - 2, 8 * T, 2, "rgba(0,0,0,.25)")
  g.strokeStyle = "#2a9a9b"
  g.lineWidth = 1
  g.setLineDash([5, 3])
  g.strokeRect(1 * T + 6.5, 2 * T + 6.5, 8 * T - 13, 6 * T - 13)
  g.setLineDash([])

  /* ----- ruang rapat (mint) ----- */
  R(24 * T, 3 * T, 5 * T, 6 * T, "#9fd6c0")
  g.strokeStyle = "#7fc3aa"
  g.lineWidth = 2
  g.strokeRect(24 * T + 2, 3 * T + 2, 5 * T - 4, 6 * T - 4)

  /* ----- dapur: lantai keramik ----- */
  for (let y = 10; y < ROWS - 1; y++) for (let x = 1; x < 9; x++) R(x * T, y * T, T, T, (x + y) % 2 ? "#f1f4f3" : "#dde5e2")

  /* ----- lounge: karpet ungu dengan jahitan putus-putus ----- */
  R(12 * T, 13 * T, 11 * T, 3 * T, "#6f5bb5")
  R(12 * T, 13 * T, 11 * T, 1, "#9584d4")
  R(12 * T, 16 * T - 2, 11 * T, 2, "#4d3d8f")
  g.strokeStyle = "#a89ae0"
  g.lineWidth = 1
  g.setLineDash([4, 3])
  g.strokeRect(12 * T + 4.5, 13 * T + 4.5, 11 * T - 9, 3 * T - 9)
  g.setLineDash([])

  /* ----- karpet lorong kubikel ----- */
  R(11 * T + 4, 6 * T + 2, 12 * T - 8, T - 4, "rgba(15,109,110,.08)")
  R(11 * T + 4, 10 * T + 2, 12 * T - 8, T - 4, "rgba(15,109,110,.08)")

  /* ----- dinding atas ----- */
  R(0, 0, W, T, "#1f2726")
  const wall = g.createLinearGradient(0, T, 0, 2 * T)
  wall.addColorStop(0, "#56635f")
  wall.addColorStop(1, "#3f4b48")
  g.fillStyle = wall
  g.fillRect(0, T, W, T)
  R(0, T, W, 1, "#6b7975")
  for (let x = T; x < W; x += 2 * T) R(x, T + 1, 1, T - 4, "rgba(0,0,0,.18)")
  R(0, 2 * T - 3, W, 3, "#2b3533")
  R(0, 2 * T - 3, W, 1, "#56635f")
  const h = new Date().getHours()
  const sky = night ? "#14234a" : h < 8 ? "#f6b98a" : h > 16 ? "#f29a6a" : "#8fd3e8"
  SPOTS.windows.forEach(([x, w]) => {
    R(x * T + 2, T + 2, w * T - 4, T - 7, "#cfd8d5")
    R(x * T + 4, T + 4, w * T - 8, T - 11, sky)
    R(x * T + (w * T) / 2 - 1, T + 4, 1, T - 11, "#cfd8d5")
    R(x * T + 2, T + 2, w * T - 4, 1, "#eef2f1")
  })
  // Papan nama.
  R(2 * T - 2, T + 3, 6 * T + 4, T - 7, "#0b1110")
  R(2 * T - 2, T + 3, 6 * T + 4, 1, "#2b3533")
  g.fillStyle = "#19c9ca"
  g.font = "bold 7px monospace"
  g.fillText("DENSLAB OFFICE", 2 * T + 18, T + 10)
  // Bendera merah-putih dan lukisan pemandangan.
  R(13 * T + 2, T + 2, 12, 9, "#7a5638")
  R(13 * T + 3, T + 3, 10, 4, "#e23b3b")
  R(13 * T + 3, T + 7, 10, 3, "#f5f7f6")
  R(20 * T + 2, T + 2, 12, 9, "#7a5638")
  R(20 * T + 3, T + 3, 10, 7, "#8fd3e8")
  R(20 * T + 3, T + 7, 10, 3, "#46b071")
  R(20 * T + 8, T + 5, 3, 2, "#f6e27a")
  // Papan tulis grafik.
  R(24 * T + 4, T + 2, 4 * T, T - 6, "#f5f7f6")
  R(24 * T + 4, T + 2, 4 * T, 1, "#ffffff")
  g.lineWidth = 1
  g.strokeStyle = "#0b3289"
  g.beginPath()
  g.moveTo(24 * T + 8, T + 8)
  g.lineTo(24 * T + 16, T + 5)
  g.lineTo(24 * T + 24, T + 8)
  g.lineTo(24 * T + 32, T + 4)
  g.lineTo(24 * T + 40, T + 7)
  g.stroke()
  g.strokeStyle = "#f74835"
  g.beginPath()
  g.moveTo(24 * T + 8, T + 10)
  g.lineTo(24 * T + 20, T + 8)
  g.lineTo(24 * T + 32, T + 10)
  g.lineTo(24 * T + 42, T + 7)
  g.stroke()
  R(24 * T + 48, T + 5, 10, 2, "#f74835")
  R(24 * T + 48, T + 8, 14, 1, "#008c8d")
  R(24 * T + 48, T + 10, 8, 1, "#2fbf71")

  /* ----- dinding samping & bawah ----- */
  R(0, 0, T / 2, H, "#1f2726")
  R(W - T / 2, 0, T / 2, H, "#1f2726")
  R(0, H - T / 2, W, T / 2, "#1f2726")
  R(T / 2, 2 * T, T / 2, H - 2.5 * T, "#2b3533")
  R(W - T, 2 * T, T / 2, H - 2.5 * T, "#2b3533")
  R(0, H - T, W, T / 2, "#2b3533")

  /* ----- partisi kaca ruang orchestrator ----- */
  g.fillStyle = "rgba(170,220,235,.45)"
  g.fillRect(9 * T + 5, 2 * T, 6, 7 * T)
  g.fillRect(1 * T, 8 * T + 5, 4 * T, 6)
  g.fillRect(7 * T, 8 * T + 5, 3 * T, 6)
  g.fillStyle = "#7d9a9a"
  g.fillRect(9 * T + 5, 2 * T, 1, 7 * T)
  g.fillRect(9 * T + 10, 2 * T, 1, 7 * T)
  g.fillRect(1 * T, 8 * T + 5, 4 * T, 1)
  g.fillRect(7 * T, 8 * T + 5, 3 * T, 1)
  g.fillStyle = "rgba(255,255,255,.55)"
  g.fillRect(9 * T + 6, 2 * T + 4, 1, 7 * T - 8)
  g.fillRect(1 * T + 2, 8 * T + 6, 4 * T - 4, 1)
  g.fillRect(7 * T + 2, 8 * T + 6, 3 * T - 4, 1)
  g.fillStyle = "rgba(0,0,0,.18)"
  g.fillRect(1 * T, 8 * T + 11, 4 * T, 2)
  g.fillRect(7 * T, 8 * T + 11, 3 * T, 2)
  // Rak buku ruang orchestrator.
  box(g, 1 * T + 2, 2 * T, 2 * T - 2, T, "#6e4c33", "#5a3d28", T - 3)
  ;["#f74835", "#008c8d", "#ebe3a5", "#53589a", "#ff8a00", "#c0ebd7"].forEach((cl, i) => R(1 * T + 4 + i * 4, 2 * T + 4, 3, 10, cl))

  /* ----- kubikel ----- */
  const panelTop = ["#9aa9a6", "#4fa3a4", "#9aa9a6", "#4f78b8"]
  for (const row of [4, 8]) {
    const y0 = row * T
    // Panel belakang (abu dengan pita warna) dan sekat samping.
    R(11 * T + 8, y0 - 12, 12 * T, 10, "#b9c4c1")
    DESKS.filter((d) => d.y === row && d.kind !== "boss").forEach((d, i) => {
      const cx = cubicleX(d)
      R(cx + 1, y0 - 12, 3 * T - 2, 4, panelTop[i % 4])
      R(cx + 1, y0 - 8, 3 * T - 2, 1, "rgba(255,255,255,.35)")
    })
    R(11 * T + 8, y0 - 2, 12 * T, 2, "rgba(0,0,0,.18)")
    for (const x of [11, 14, 17, 20, 23]) {
      box(g, x * T + 6, y0 - 13, 4, 2 * T + 3, "#c9d2cf", "#8f9b98", 2 * T - 2, "rgba(255,255,255,.5)")
      R(x * T + 6, y0 - 13, 4, 2, "#e4e9e7")
    }
  }
  DESKS.forEach((d) => drawDeskStatic(g, d))

  /* ----- ruang rapat: meja panjang, kertas, laptop, kursi ----- */
  ;(
    [
      [24, 4],
      [24, 5],
      [24, 6],
      [28, 4],
      [28, 5],
      [28, 6],
      [26, 3],
      [26, 7],
    ] as const
  ).forEach(([x, y]) => chair(g, x * T + 8, y * T + 11))
  shadow(25 * T + 2, 7 * T - 1, 3 * T - 4)
  box(g, 25 * T + 2, 4 * T, 3 * T - 4, 3 * T, "#9a7352", "#5a3d28", 5)
  ;(
    [
      [25 * T + 6, 4 * T + 5],
      [26 * T + 12, 5 * T + 10],
      [25 * T + 8, 6 * T + 2],
    ] as const
  ).forEach(([x, y]) => {
    R(x, y, 8, 6, "#f5f7f6")
    R(x + 1, y + 2, 6, 1, "#c3cac8")
  })
  ;(
    [
      [27 * T - 2, 4 * T + 4],
      [27 * T, 6 * T + 4],
    ] as const
  ).forEach(([x, y]) => {
    R(x, y, 9, 7, "#3d4745")
    R(x + 1, y + 1, 7, 4, "#8fc2d6")
  })

  /* ----- dapur ----- */
  // Lemari atas.
  box(g, 1 * T, 10 * T - 2, 5 * T, 9, "#8a6a4e", "#6a4a32", 6)
  for (let i = 0; i < 5; i++) {
    R(1 * T + i * T + 2, 10 * T + 2, T - 4, 4, "#7a5a40")
    R(1 * T + i * T + 7, 10 * T + 4, 2, 1, "#c9b48f")
  }
  // Konter: wastafel, kompor, microwave.
  box(g, 1 * T, 11 * T - 4, 5 * T, T + 4, "#d8dfdd", "#8a8f8e", 7)
  for (let i = 1; i < 5; i++) R(1 * T + i * T, 11 * T + 6, 1, 5, "#6f7473")
  R(2 * T + 2, 11 * T - 2, 12, 6, "#b9c4c9")
  R(2 * T + 4, 11 * T - 1, 8, 4, "#8fb4c4")
  R(2 * T + 7, 11 * T - 4, 2, 3, "#9aa7ab")
  R(3 * T + 1, 11 * T - 3, 14, 8, "#3a4442")
  disc(g, 3 * T + 5, 11 * T, 2, 1.5, "#1b1f1e")
  disc(g, 3 * T + 11, 11 * T, 2, 1.5, "#1b1f1e")
  box(g, 4 * T + 1, 10 * T + 9, 14, 9, "#e8eeec", "#b9c1bf", 3)
  R(4 * T + 3, 10 * T + 11, 8, 4, "#2b3533")
  // Mesin kopi (dinding kiri) dan cangkir.
  box(g, 1 * T + 2, 12 * T - 6, 11, 16, "#3a3a3a", "#222", 6)
  R(1 * T + 4, 12 * T - 3, 7, 3, "#c0392b")
  R(1 * T + 5, 12 * T + 5, 4, 3, "#f5f7f6")
  // Kulkas dua pintu.
  box(g, 6 * T, 10 * T - 4, T, 2 * T + 2, "#e3e8e6", "#b5bfbc", 2 * T - 6, "rgba(255,255,255,.7)")
  R(6 * T + 8, 10 * T + 2, 1, 2 * T - 10, "#9aa5a2")
  R(6 * T + 6, 10 * T + 8, 1, 6, "#7d8885")
  R(6 * T + 10, 10 * T + 8, 1, 6, "#7d8885")
  // Rak camilan.
  box(g, 7 * T + 1, 10 * T - 4, T - 2, T + 4, "#8a6a4e", "#6a4a32", T - 2)
  ;["#f74835", "#2fbf71", "#ff8a00", "#53589a", "#ebe3a5", "#19a3a4"].forEach((cl, i) => R(7 * T + 3 + (i % 3) * 4, 10 * T - 1 + Math.floor(i / 3) * 6, 3, 4, cl))
  // Tempat sampah pilah dan dispenser air.
  box(g, 7 * T + 1, 11 * T + 2, 6, 9, "#7d8885", "#5d6866", 3)
  box(g, 7 * T + 8, 11 * T + 2, 6, 9, "#2fbf71", "#228a52", 3)
  box(g, 8 * T + 2, 10 * T - 2, 12, 2 * T - 2, "#f5f7f6", "#d6dfdb", 2 * T - 12)
  R(8 * T + 3, 10 * T - 6, 10, 8, "#8fd3e8")
  R(8 * T + 4, 10 * T - 5, 3, 3, "rgba(255,255,255,.7)")
  // Meja makan dengan taplak, mangkuk buah, dan sofa.
  shadow(4 * T + 4, 14 * T - 2, 3 * T - 8)
  box(g, 4 * T + 2, 13 * T + 2, 3 * T - 4, 11, "#9a7352", "#5a3d28", 3)
  R(5 * T + 4, 13 * T + 3, 3, 7, "#f5f7f6")
  R(5 * T + 9, 13 * T + 4, 6, 3, "#f74835")
  R(5 * T + 11, 13 * T + 3, 3, 2, "#2fbf71")
  shadow(4 * T, 16 * T + 1, 3 * T)
  box(g, 4 * T, 15 * T - 3, 3 * T, 6, "#5d58b8", "#3d3a85", 2)
  box(g, 4 * T, 15 * T + 3, 3 * T, T - 2, "#5650ac", "#3d3a85", 4)
  R(4 * T + 1.5 * T, 15 * T + 4, 1, 6, "#46418f")
  box(g, 4 * T - 1, 15 * T - 3, 3, T + 3, "#4a4596", "#34306a", 3)
  box(g, 7 * T - 2, 15 * T - 3, 3, T + 3, "#4a4596", "#34306a", 3)

  /* ----- lounge ----- */
  // Bean bag.
  ;(
    [
      [13, 13, "#2fbf71", "#228a52"],
      [15, 13, "#ff8a00", "#d97200"],
      [13, 15, "#19a3a4", "#12807f"],
      [15, 15, "#f74835", "#c9372a"],
      [17, 14, "#9a6fd6", "#7550b0"],
    ] as const
  ).forEach(([x, y, cl, dk]) => {
    disc(g, x * T + 8, y * T + 14, 7, 2, "rgba(0,0,0,.2)")
    disc(g, x * T + 8, y * T + 10, 7, 6, dk)
    disc(g, x * T + 7, y * T + 9, 5, 4, cl)
    R(x * T + 4, y * T + 6, 3, 1, "rgba(255,255,255,.35)")
  })
  // Meja bundar kecil dengan minuman.
  disc(g, 14 * T + 8, 14 * T + 13, 6, 2, "rgba(0,0,0,.2)")
  disc(g, 14 * T + 8, 14 * T + 9, 6, 4, "#7a5638")
  disc(g, 14 * T + 8, 14 * T + 8, 5, 3, "#9a7352")
  R(14 * T + 5, 14 * T + 5, 2, 3, "#f5f7f6")
  R(14 * T + 9, 14 * T + 5, 2, 3, "#f74835")
  // Konsol TV + TV (layar dianimasikan di draw.ts) + konsol game.
  shadow(19 * T, 13 * T - 1, 2 * T)
  box(g, 19 * T - 2, 12 * T + 3, 2 * T + 4, 12, "#6e4c33", "#5a3d28", 6)
  R(19 * T + 1, 12 * T + 9, 8, 4, "#3a2a1c")
  R(20 * T + 7, 12 * T + 9, 8, 4, "#3a2a1c")
  box(g, 19 * T + 1, 11 * T + 1, 2 * T - 2, 15, "#1b1f1e", "#111", 2, "rgba(255,255,255,.15)")
  R(19 * T + 14, 12 * T + 1, 4, 3, "#2b3533")
  R(21 * T - 2, 11 * T + 8, 3, 10, "#e8eeec")
  R(19 * T - 1, 12 * T + 4, 4, 4, "#c9372a")
  // Meja kopi dengan stik game dan camilan.
  shadow(19 * T, 15 * T - 1, 2 * T)
  box(g, 19 * T + 1, 14 * T + 2, 2 * T - 2, 11, "#8a6446", "#5a3d28", 3)
  R(19 * T + 4, 14 * T + 4, 5, 3, "#2b3533")
  R(20 * T + 6, 14 * T + 4, 5, 3, "#2b3533")
  R(20 * T, 14 * T + 4, 4, 3, "#ff8a00")
  R(19 * T + 12, 14 * T + 6, 2, 2, "#f74835")
  // Sofa L (krem salem) dengan bantal.
  shadow(18 * T + 8, 16 * T + 1, 3 * T + 8)
  box(g, 18 * T + 8, 15 * T + 8, 3 * T + 8, 8, "#e0a48c", "#b97c66", 3)
  box(g, 18 * T + 8, 15 * T, 3 * T + 8, 9, "#eab49d", "#c98b74", 2)
  box(g, 21 * T + 4, 14 * T - 2, 12, 2 * T + 2, "#e0a48c", "#b97c66", 4)
  R(19 * T + 1, 15 * T + 2, 1, 6, "#c98b74")
  R(20 * T + 1, 15 * T + 2, 1, 6, "#c98b74")
  R(18 * T + 10, 15 * T + 1, 6, 5, "#19a3a4")
  R(21 * T + 6, 14 * T + 2, 6, 5, "#f74835")
  // Lampu lantai.
  R(22 * T + 7, 13 * T - 2, 2, 16, "#2b3533")
  R(22 * T + 3, 13 * T + 13, 10, 2, "#2b3533")
  g.fillStyle = night ? "#ffd58a" : "#f1e3c4"
  g.beginPath()
  g.moveTo(22 * T + 3, 13 * T + 2)
  g.lineTo(22 * T + 13, 13 * T + 2)
  g.lineTo(22 * T + 11, 13 * T - 6)
  g.lineTo(22 * T + 5, 13 * T - 6)
  g.closePath()
  g.fill()

  /* ----- pojok server: dua rak tinggi (LED dianimasikan di draw.ts) ----- */
  for (const x of [27, 28]) {
    shadow(x * T, 15 * T, T)
    box(g, x * T + 1, 12 * T - 8, T - 2, 3 * T + 8, "#2b3533", "#171c1b", 3 * T + 4, "rgba(255,255,255,.18)")
    for (let i = 0; i < 6; i++) {
      R(x * T + 3, 12 * T - 4 + i * 8, T - 6, 6, "#232b2a")
      R(x * T + 3, 12 * T - 4 + i * 8, T - 6, 1, "#3c4846")
    }
  }

  /* ----- dua rak buku ----- */
  for (const [px, w] of [
    [25 * T, 22],
    [26 * T + 8, 24],
  ]) {
    shadow(px, 17 * T - 3, w)
    box(g, px, 16 * T - 6, w, T + 6, "#7a5638", "#5a3d28", T)
    for (let s = 0; s < 2; s++)
      for (let i = 0; i < Math.floor((w - 4) / 4); i++) R(px + 2 + i * 4, 16 * T - 2 + s * 7, 3, 5, ["#ebe3a5", "#0b3289", "#c0ebd7", "#a42423", "#2fbf71", "#ff8a00"][(i + s * 2) % 6])
  }

  /* ----- tanaman ----- */
  PLANTS.forEach(([x, y]) => plant(g, x * T, y * T))

  // Vignette halus supaya ruangan terasa lebih dalam.
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.62)
  vg.addColorStop(0, "rgba(0,0,0,0)")
  vg.addColorStop(1, "rgba(0,0,0,.16)")
  g.fillStyle = vg
  g.fillRect(0, 0, W, H)
  return c
}

/* ---------- meja ---------- */

/** Variasi barang per meja yang tetap sama tiap kali digambar. */
const pick = (d: Desk, n: number, salt = 0) => (d.x * 7 + d.y * 13 + salt * 5) % n

function drawDeskStatic(g: G, d: Desk) {
  const x0 = d.x * T
  const y0 = d.y * T
  const w = d.w * T
  const cx = cubicleX(d)
  if (d.kind !== "boss") {
    // Kubikel: meja samping kiri (L) dengan laci, tempat sampah di kanan.
    box(g, cx + 10, y0 + 2, 8, T + 10, "#9a7352", "#6a4a32", 8)
    rect(g, cx + 11, y0 + T + 5, 6, 1, "#4f3726")
    rect(g, cx + 13, y0 + T + 2, 2, 1, "#c9b48f")
    box(g, cx + 3 * T - 14, y0 + T + 2, 7, 8, "#9aa5a2", "#6f7a77", 3)
    rect(g, cx + 3 * T - 13, y0 + T + 3, 5, 2, "#e8eeec")
  }
  box(g, x0 + 1, y0 + 2, w - 2, 14, "#9a7352", "#6a4a32", 4)
  rect(g, x0 + 2, y0 + 16, 2, 1, "#5a3d28")
  rect(g, x0 + w - 4, y0 + 16, 2, 1, "#5a3d28")
  // Keyboard dan mouse.
  rect(g, x0 + w / 2 - 6, y0 + 10, 12, 3, "#d9dedc")
  rect(g, x0 + w / 2 - 6, y0 + 10, 12, 1, "#f2f5f4")
  rect(g, x0 + w / 2 + 8, y0 + 10, 2, 3, "#2b3533")
  d.screens = []
  const mon = (mx: number, mw = 14) => {
    rect(g, mx - mw / 2, y0 - 3, mw, 10, "#1b1f1e")
    rect(g, mx - mw / 2, y0 - 3, mw, 1, "#3d4745")
    rect(g, mx - 1, y0 + 7, 2, 2, "#2b3533")
    rect(g, mx - 3, y0 + 9, 6, 1, "#2b3533")
    d.screens.push([mx - mw / 2 + 1, y0 - 2, mw - 2, 8])
  }
  if (d.kind === "trade") {
    mon(x0 + w / 2 - 12, 12)
    mon(x0 + w / 2, 12)
    mon(x0 + w / 2 + 12, 12)
  } else if (d.kind === "boss") {
    mon(x0 + w / 2 - 9, 16)
    mon(x0 + w / 2 + 9, 16)
    rect(g, x0 + w - 8, y0 + 4, 5, 6, "#f5f7f6")
    rect(g, x0 + w - 7, y0 + 6, 3, 1, "#c3cac8")
    rect(g, x0 + 4, y0 + 3, 4, 4, "#2f8f5b")
    rect(g, x0 + 4, y0 + 7, 4, 2, "#a24f2a")
    return
  } else if (d.kind === "art") {
    mon(x0 + w / 2 + 3, 14)
    rect(g, x0 + 2, y0 + 8, 8, 5, "#2b3533")
    rect(g, x0 + 3, y0 + 9, 6, 3, "#e489b4")
  } else mon(x0 + w / 2, 14)

  // Barang di meja (bervariasi): catatan tempel di panel, mug, tanaman, foto, buku.
  const notes = ["#f6e27a", "#f3a6c8", "#8fd3e8", "#b7e4a0"]
  for (let i = 0; i < 2 + pick(d, 2); i++) rect(g, cx + 5 + ((i * 11 + pick(d, 7)) % (3 * T - 12)), y0 - 11 + (i % 2) * 3, 4, 4, notes[(i + pick(d, 4)) % 4])
  const items = [
    () => {
      rect(g, x0 + w - 7, y0 + 4, 4, 5, "#f5f7f6")
      rect(g, x0 + w - 3, y0 + 5, 1, 2, "#f5f7f6")
      rect(g, x0 + w - 6, y0 + 4, 2, 1, "#6a4a32")
    },
    () => {
      rect(g, x0 + w - 7, y0 + 6, 4, 3, "#a24f2a")
      rect(g, x0 + w - 8, y0 + 2, 6, 4, "#46b071")
    },
    () => {
      rect(g, x0 + w - 8, y0 + 3, 6, 6, "#7a5638")
      rect(g, x0 + w - 7, y0 + 4, 4, 4, "#f3a6c8")
    },
    () => {
      rect(g, x0 + w - 9, y0 + 5, 7, 4, "#0b3289")
      rect(g, x0 + w - 9, y0 + 5, 7, 1, "#f5f7f6")
    },
  ]
  items[pick(d, 4)]()
  // Di meja samping: headphone, buku, atau botol minum.
  const side = [
    () => {
      g.strokeStyle = "#2b3533"
      g.lineWidth = 1.5
      g.beginPath()
      g.arc(cx + 14, y0 + T + 3, 3, Math.PI, 0)
      g.stroke()
    },
    () => {
      rect(g, cx + 11, y0 + T, 6, 4, "#f74835")
      rect(g, cx + 11, y0 + T, 6, 1, "#f5f7f6")
    },
    () => {
      rect(g, cx + 13, y0 + T - 2, 3, 6, "#19a3a4")
      rect(g, cx + 13, y0 + T - 3, 3, 1, "#e8eeec")
    },
  ]
  side[pick(d, 3, 1)]()
  const lamp = DESK_LAMPS[d.id]
  if (lamp) {
    const [lx, ly] = lamp
    rect(g, lx, ly + 4, 2, 7, "#2b3533")
    rect(g, lx - 2, ly + 10, 6, 2, "#2b3533")
    rect(g, lx - 3, ly + 1, 6, 4, "#3e7f7f")
  }
}
