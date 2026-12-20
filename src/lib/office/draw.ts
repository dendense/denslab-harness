// Menggambar satu frame kantor dari state simulasi.
import { DESKS, DESK_LAMPS, H, SPOTS, T, W, buildBackground, isNightHour } from "./map"
import type { Agent, OfficeWorld } from "./world"

export type NightMode = "auto" | "day" | "night"
/** Latar kantor: foto referensi Deny (dengan efek cahaya saja) atau denah pixel yang digambar kode. */
export type OfficeBg = "photo" | "pixel"

/** Resolusi internal canvas (×W, ×H): foto tetap detail, pixel art tetap tajam. */
export const RES = 2

/* ---------- latar foto ---------- */
let photo: HTMLImageElement | null = null
let photoReady = false
function getPhoto() {
  if (!photo && typeof Image !== "undefined") {
    photo = new Image()
    photo.onload = () => {
      photoReady = true
    }
    photo.src = "/office/office-photo.jpg"
  }
  return photoReady ? photo : null
}
/**
 * Foto 2000×1125 dipetakan supaya lantainya (x 81–1922, y 145–1061) tepat menutupi lantai denah
 * (tile 1–28 × baris 2–16); sama dengan pemetaan tabrakan di map.ts.
 */
const PSX = (1922 - 81) / (W - 2 * T)
const PSY = (1061 - 145) / (H - 2 * T - T)
const PHOTO_RECT: [number, number, number, number] = [T - 81 / PSX, 2 * T - 145 / PSY, 2000 / PSX, 1125 / PSY]
/** Titik di foto asli (2000×1125) → koordinat kantor (W×H). */
const P = (x: number, y: number): [number, number] => [T + (x - 81) / PSX, 2 * T + (y - 145) / PSY]
const PHOTO = {
  windows: [752, 947, 1212, 1407].map((x) => P(x, 145)[0]),
  windowW: 108 / PSX,
  floorY: P(0, 145)[1],
  clock: P(1101, 108),
  lamp: P(1494, 856),
  deskLamps: [P(1297, 532), P(1477, 534)],
  tv: P(1300, 826),
  /** LED rak server persis di lampu foto: tiap unit punya 3 LED status + 1 LED biru di kiri. */
  rackLeds: [
    { xs: [1830, 1836, 1841], blue: 1803, ys: [814, 828, 843, 857, 871, 885] },
    { xs: [1894, 1900, 1906], blue: 1868, ys: [814, 828, 843, 857, 871] },
  ].map((r) => ({ xs: r.xs.map((x) => P(x, 0)[0]), blue: P(r.blue, 0)[0], ys: r.ys.map((y) => P(0, y)[1]) })),
  racks: [P(1830, 850), P(1900, 850)],
  coffee: [P(115, 714), P(110, 788)],
  kitchen: P(300, 760),
  orch: P(330, 330),
  microwave: P(327, 740),
}

let bg: (HTMLCanvasElement & { night?: boolean; hour?: number }) | null = null

export function isNight(mode: NightMode) {
  return mode === "auto" ? isNightHour() : mode === "night"
}

export function drawFrame(g: CanvasRenderingContext2D, sim: OfficeWorld, t: number, opts: { night: NightMode; bg?: OfficeBg; selected?: Agent | null; hovered?: Agent | null }) {
  const night = isNight(opts.night)
  const res = g.canvas.width / W
  g.setTransform(res, 0, 0, res, 0, 0)
  const img = opts.bg === "pixel" ? null : getPhoto()
  if (img) return drawPhotoFrame(g, img, sim, t, night, opts)
  const hr = new Date().getHours()
  if (!bg || bg.hour !== hr || bg.night !== night) {
    bg = buildBackground(night)
    bg.night = night
    bg.hour = hr
  }
  g.imageSmoothingEnabled = false
  g.drawImage(bg, 0, 0)
  drawScreens(g, sim, t)

  const now = new Date()
  g.fillStyle = "#f5f7f6"
  g.beginPath()
  g.arc(16 * T + 8, T + 8, 6, 0, 7)
  g.fill()
  g.strokeStyle = "#0f1716"
  g.lineWidth = 1
  g.beginPath()
  g.moveTo(16 * T + 8, T + 8)
  const ha = (((now.getHours() % 12) + now.getMinutes() / 60) / 12) * Math.PI * 2
  const ma = (now.getMinutes() / 60) * Math.PI * 2
  g.lineTo(16 * T + 8 + Math.sin(ha) * 3, T + 8 - Math.cos(ha) * 3)
  g.moveTo(16 * T + 8, T + 8)
  g.lineTo(16 * T + 8 + Math.sin(ma) * 5, T + 8 - Math.cos(ma) * 5)
  g.stroke()

  drawAmbient(g, t, night)
  DESKS.forEach((d) => {
    if (!sim.agents.some((a) => a.seated && a.desk === d.id)) {
      // Kursi kosong: sandaran dengan highlight, dudukan, bayangan.
      g.fillStyle = "rgba(0,0,0,.18)"
      g.fillRect(d.seat[0] - 6, d.seat[1], 12, 2)
      g.fillStyle = "#2b3533"
      g.fillRect(d.seat[0] - 5, d.seat[1] - 6, 10, 6)
      g.fillStyle = "#3f4a48"
      g.fillRect(d.seat[0] - 5, d.seat[1] - 6, 10, 1)
      g.fillStyle = "#1b2221"
      g.fillRect(d.seat[0] - 6, d.seat[1] - 4, 12, 4)
      g.fillStyle = "#2e3836"
      g.fillRect(d.seat[0] - 6, d.seat[1] - 4, 12, 1)
    }
  })
  ;[...sim.agents].sort((a, b) => a.py - b.py).forEach((a) => drawAgent(g, a, t, a === opts.selected, a === opts.hovered))
  drawPlanes(g, sim)

  if (night) {
    g.fillStyle = "rgba(10,18,44,.42)"
    g.fillRect(0, 0, W, H)
    g.globalCompositeOperation = "lighter"
    sim.agents.forEach((a) => {
      if (!(a.seated && (a.state === "working" || a.state === "waiting"))) return
      const d = sim.deskOf(a)
      const cx = d.x * T + (d.w * T) / 2
      const cy = d.y * T + 4
      const gr = g.createRadialGradient(cx, cy, 2, cx, cy, 26)
      gr.addColorStop(0, "rgba(25,163,164,.35)")
      gr.addColorStop(1, "rgba(25,163,164,0)")
      g.fillStyle = gr
      g.fillRect(cx - 26, cy - 26, 52, 52)
    })
    const glow = (x: number, y: number, r: number, c: string, a: number) => {
      const gr = g.createRadialGradient(x, y, 1, x, y, r)
      gr.addColorStop(0, `rgba(${c},${a})`)
      gr.addColorStop(1, `rgba(${c},0)`)
      g.fillStyle = gr
      g.fillRect(x - r, y - r, r * 2, r * 2)
    }
    const flick = 1 + Math.sin(t * 9) * 0.04 + Math.sin(t * 23) * 0.03
    // Lampu lantai lounge, lampu meja, lampu dapur (hangat, sedikit berkedip).
    glow(SPOTS.lamp[0], SPOTS.lamp[1], 46, "255,196,120", 0.32 * flick)
    Object.values(DESK_LAMPS).forEach(([x, y]) => glow(x, y + 6, 22, "255,206,140", 0.28 * flick))
    glow(3 * T + 8, 10 * T + 8, 40, "255,226,170", 0.14)
    glow(5 * T + 8, 2 * T + 8, 44, "255,200,120", 0.12)
    // TV dan rak server memancarkan cahaya dingin.
    const [tx, ty, tw] = SPOTS.tv
    glow(tx + tw / 2, ty + 8, 34, "120,170,255", 0.18 + Math.sin(t * 3) * 0.04)
    glow(SPOTS.racks[0] + T, SPOTS.racks[1] + 24, 30, "60,220,140", 0.1 + Math.sin(t * 5) * 0.03)
    g.globalCompositeOperation = "source-over"
  }
}

/** Pelengkap yang hidup: LED, TV, uap kopi, gelembung dispenser, awan/bintang, debu di sinar jendela. */
function drawAmbient(g: CanvasRenderingContext2D, t: number, night: boolean) {
  const R = (x: number, y: number, w: number, h: number, c: string) => {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }
  const blink = (seed: number, rate: number) => Math.sin(t * rate + seed * 12.9898) > 0.1
  // Awan bergerak (siang) atau bintang berkelip (malam) di jendela.
  SPOTS.windows.forEach(([x, w], wi) => {
    const x0 = x * T + 4
    const y0 = T + 4
    const ww = w * T - 8
    g.save()
    g.beginPath()
    g.rect(x0, y0, ww, T - 11)
    g.clip()
    if (night) {
      for (let s = 0; s < 3; s++) {
        const a = 0.4 + 0.6 * Math.abs(Math.sin(t * (1.3 + s * 0.7) + wi * 2 + s))
        R(x0 + ((s * 11 + wi * 7) % ww), y0 + (s % 2) * 2 + 1, 1, 1, `rgba(255,255,255,${a.toFixed(2)})`)
      }
    } else {
      const cx = x0 + ((t * 2.2 + wi * 17) % (ww + 16)) - 8
      R(cx, y0 + 1, 6, 2, "rgba(255,255,255,.85)")
      R(cx + 2, y0, 3, 1, "rgba(255,255,255,.85)")
    }
    g.restore()
  })
  // Debu berkilau di sinar jendela (siang).
  if (!night)
    for (let i = 0; i < 14; i++) {
      const [wx] = SPOTS.windows[i % 4]
      const p = (t * 0.05 + i * 0.137) % 1
      const x = wx * T + 6 + ((i * 9) % 24) + p * 16 + Math.sin(t + i) * 2
      const y = 2 * T + 4 + p * 5 * T
      R(Math.round(x), Math.round(y), 1, 1, `rgba(255,250,225,${(0.55 * Math.sin(p * Math.PI)).toFixed(2)})`)
    }
  // Rak server: LED status acak + lampu jaringan yang berlari.
  const [rx, ry] = SPOTS.racks
  for (let rack = 0; rack < 2; rack++)
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++) {
        const on = blink(rack * 31 + i * 7 + j, 3 + ((i + j + rack) % 5))
        R(rx + rack * T + 2 + j * 3, ry + i * 8 + 2, 1, 1, on ? (j === 2 ? "#ff8a00" : "#2fbf71") : "#1b2a24")
      }
  const run = Math.floor(t * 8) % 12
  for (let rack = 0; rack < 2; rack++) R(rx + rack * T + 11, ry + 2 + ((run + rack * 6) % 12) * 4, 1, 2, "#19c9ca")
  // TV: game kecil (langit, tanah, karakter melompat), berkedip saat ganti adegan.
  const [tx, ty, tw, th] = SPOTS.tv
  const scene = Math.floor(t / 6) % 3
  R(tx, ty, tw, th, ["#4a8fe0", "#1f2a5a", "#e07b4a"][scene])
  R(tx, ty + th - 3, tw, 3, ["#2fbf71", "#3a4a8a", "#a85a32"][scene])
  const px = tx + 2 + ((t * 10) % (tw - 6))
  const jump = Math.abs(Math.sin(t * 4)) * 4
  R(Math.round(px), Math.round(ty + th - 7 - jump), 3, 4, "#ff8a00")
  R(tx + tw - 7, ty + th - 6, 3, 3, "#f74835")
  if (Math.floor(t * 6) % 36 === 0) R(tx, ty, tw, th, "rgba(255,255,255,.5)")
  R(tx, ty, tw, 1, "rgba(255,255,255,.18)")
  // Uap mesin kopi.
  const [kx, ky] = SPOTS.coffee
  for (let i = 0; i < 4; i++) {
    const p = (t * 0.7 + i / 4) % 1
    R(Math.round(kx + 2 + Math.sin(p * 6 + i) * 2), Math.round(ky - p * 12), 1, 1, `rgba(255,255,255,${(0.65 * (1 - p)).toFixed(2)})`)
  }
  // Jam microwave (titik dua berkedip) dan LED kulkas.
  const [mx, my] = SPOTS.microwave
  R(mx, my, 3, 1, "#2fbf71")
  if (Math.floor(t * 2) % 2) R(mx + 4, my, 1, 1, "#2fbf71")
  const [fx, fy] = SPOTS.fridge
  R(fx, fy, 1, 1, `rgba(120,200,255,${(0.5 + 0.5 * Math.sin(t * 2)).toFixed(2)})`)
  // Gelembung naik di galon dispenser.
  const [dx, dy] = SPOTS.dispenser
  for (let i = 0; i < 2; i++) {
    const p = (t * 0.45 + i * 0.5) % 1
    R(dx + 2 + i * 3, Math.round(dy + 6 - p * 7), 1, 1, `rgba(255,255,255,${(0.8 * (1 - p)).toFixed(2)})`)
  }
  // LED router di rak buku.
  const [ox, oy] = SPOTS.router
  R(ox, oy, 8, 3, "#2b3533")
  for (let i = 0; i < 3; i++) R(ox + 1 + i * 2, oy + 1, 1, 1, blink(90 + i, 6 + i * 2) ? "#2fbf71" : "#123")
}

function drawScreens(g: CanvasRenderingContext2D, sim: OfficeWorld, t: number) {
  DESKS.forEach((d) => {
    const owner = sim.agents.find((a) => a.desk === d.id)
    const working = owner && owner.seated && (owner.state === "working" || owner.state === "waiting")
    const asking = owner?.state === "waiting"
    d.screens.forEach(([x, y, w, h], si) => {
      g.fillStyle = working ? "#0e2a2a" : owner ? "#13201f" : "#0e1514"
      g.fillRect(x, y, w, h)
      if (asking) {
        // Menunggu izin: layar oranye berkedip.
        g.fillStyle = Math.floor(t * 2) % 2 ? "#5a3208" : "#3a2206"
        g.fillRect(x, y, w, h)
        g.fillStyle = "#ff8a00"
        g.fillRect(x + 1, y + 1, Math.max(1, w - 2), 1)
        return
      }
      if (!working) {
        if (owner) {
          g.fillStyle = "#19a3a4"
          g.fillRect(x + ((Math.floor(t * 2) + si * 3) % (w - 2)), y + h - 2, 2, 1)
        }
        return
      }
      if (d.kind === "trade") {
        for (let i = 0; i < w - 1; i += 2) {
          const v = Math.sin(i * 0.9 + t * 2 + si * 2) * 2 + Math.sin(i * 0.37 + si) * 1.5
          g.fillStyle = Math.sin(i * 1.7 + t + si) > 0 ? "#2fbf71" : "#f74835"
          g.fillRect(x + i, y + 3 + Math.round(v / 2), 1, 2 + (i % 3))
        }
      } else if (d.kind === "art") {
        g.fillStyle = "#fbe3ee"
        g.fillRect(x, y, w, h)
        g.fillStyle = "#e489b4"
        g.fillRect(x + 3, y + 2, 4, 4)
        g.fillStyle = "#f74835"
        g.fillRect(x + 2 + (Math.floor(t * 6) % (w - 4)), y + h - 2, 2, 1)
      } else if (d.kind === "boss") {
        g.fillStyle = "#ff8a00"
        g.fillRect(x + 1, y + 1, 4, 2)
        g.fillStyle = "#19a3a4"
        g.fillRect(x + 6, y + 1, w - 8, 2)
        for (let i = 0; i < 4; i++) {
          const k = (Math.floor(t * 3) + i) % 4
          g.fillStyle = "#c0ebd7"
          g.fillRect(x + 1 + i * 3, y + h - 1 - k, 2, 1 + k)
        }
      } else {
        const off = Math.floor(t * 6)
        for (let r = 0; r < 4; r++) {
          const ln = (((r + off) * 7) % (w - 3)) + 2
          g.fillStyle = ["#19a3a4", "#ff9a1f", "#c0ebd7", "#53a3ff"][(r + off) % 4]
          g.fillRect(x + 1 + (r % 2) * 2, y + 1 + r * 2, Math.min(ln, w - 3), 1)
        }
      }
    })
  })
}

export function drawAgent(g: CanvasRenderingContext2D, a: Agent, t: number, selected = false, hovered = false) {
  const x = Math.round(a.px)
  const y = Math.round(a.py)
  const R = (dx: number, dy: number, w: number, h: number, c: string) => {
    g.fillStyle = c
    g.fillRect(x + dx, y + dy, w, h)
  }
  g.fillStyle = "rgba(0,0,0,.22)"
  g.beginPath()
  g.ellipse(x, y, 5, 2, 0, 0, 7)
  g.fill()
  if (selected || hovered) {
    g.strokeStyle = selected ? "#ff8a00" : "rgba(255,255,255,.7)"
    g.lineWidth = 1
    g.setLineDash([2, 2])
    g.beginPath()
    g.ellipse(x, y, 8, 3.5, 0, 0, 7)
    g.stroke()
    g.setLineDash([])
  }
  const pants = "#2b3533"
  const orch = a.kind === "orchestrator"
  if (a.seated) {
    R(-5, -6, 10, 6, "#2b3533")
    const typing = a.state === "working" ? Math.floor(t * 10 + a.px) % 2 : 0
    R(-4, -12, 8, 7, a.shirt)
    R(-5, -12 + typing, 1, 4, a.shirt)
    if (a.state === "waiting") {
      // Menunggu izin pengguna: tangan kanan terangkat miring keluar dari balik monitor, melambai pelan.
      const wave = Math.floor(t * 3 + a.px) % 2
      R(4, -12, 1, 2, a.shirt)
      R(5, -15, 1, 3, a.shirt)
      R(6, -18, 1, 3, a.shirt)
      R(7, -21, 1, 3, a.shirt)
      R(7 + wave, -24, 2, 3, a.skin)
    } else R(4, -12 + (1 - typing), 1, 4, a.shirt)
    R(-4, -19, 8, 7, a.skin)
    R(-4, -19, 8, 6, a.hair)
    R(-2, -13, 4, 1, a.skin)
    if (orch) {
      R(-5, -17, 1, 3, "#ff8a00")
      R(4, -17, 1, 3, "#ff8a00")
      R(-4, -20, 8, 1, "#ff8a00")
    }
    R(-6, -4, 12, 4, "#1b2221")
    return
  }
  if (a.pose === "sit") {
    R(-3, -3, 2, 2, pants)
    R(1, -3, 2, 2, pants)
    R(-4, -9, 8, 6, a.shirt)
    R(-4, -16, 8, 7, a.skin)
    R(-4, -16, 8, 3, a.hair)
    R(-4, -13, 1, 2, a.hair)
    R(3, -13, 1, 2, a.hair)
    R(-2, -12, 1, 1, "#1b1f1e")
    R(1, -12, 1, 1, "#1b1f1e")
    if (orch) R(-4, -17, 8, 1, "#ff8a00")
    return
  }
  const f = a.path.length > 0 ? Math.floor(a.anim * 8) % 2 : 0
  R(-3, -4, 2, f ? 3 : 4, pants)
  R(1, -4, 2, f ? 4 : 3, pants)
  R(-4, -10, 8, 6, a.shirt)
  if (a.dir === "left" || a.dir === "right") R(-1, -10 + f, 2, 5, a.shirt)
  else {
    R(-5, -10, 1, 5, a.shirt)
    R(4, -10, 1, 5, a.shirt)
    R(-5, -6, 1, 1, a.skin)
    R(4, -6, 1, 1, a.skin)
  }
  R(-4, -17, 8, 7, a.skin)
  if (a.dir === "up") R(-4, -17, 8, 6, a.hair)
  else if (a.dir === "left") {
    R(-4, -17, 8, 3, a.hair)
    R(1, -14, 3, 3, a.hair)
    R(-3, -13, 1, 1, "#1b1f1e")
  } else if (a.dir === "right") {
    R(-4, -17, 8, 3, a.hair)
    R(-4, -14, 3, 3, a.hair)
    R(2, -13, 1, 1, "#1b1f1e")
  } else {
    R(-4, -17, 8, 3, a.hair)
    R(-4, -14, 1, 2, a.hair)
    R(3, -14, 1, 2, a.hair)
    R(-2, -13, 1, 1, "#1b1f1e")
    R(1, -13, 1, 1, "#1b1f1e")
  }
  if (orch) {
    R(-5, -15, 1, 3, "#ff8a00")
    R(4, -15, 1, 3, "#ff8a00")
    R(-4, -18, 8, 1, "#ff8a00")
  }
}

export function drawPortrait(cv: HTMLCanvasElement, a: { orch?: boolean; shirt: string; skin: string; hair: string }) {
  const g = cv.getContext("2d")
  if (!g) return
  cv.width = 16
  cv.height = 16
  g.imageSmoothingEnabled = false
  g.clearRect(0, 0, 16, 16)
  const R = (x: number, y: number, w: number, h: number, c: string) => {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }
  R(3, 11, 10, 5, a.shirt)
  R(4, 3, 8, 8, a.skin)
  R(4, 2, 8, 3, a.hair)
  R(4, 5, 1, 3, a.hair)
  R(11, 5, 1, 3, a.hair)
  R(6, 7, 1, 1, "#1b1f1e")
  R(9, 7, 1, 1, "#1b1f1e")
  R(7, 9, 2, 1, "#c46a5a")
  if (a.orch) {
    R(3, 4, 1, 4, "#ff8a00")
    R(12, 4, 1, 4, "#ff8a00")
    R(4, 1, 8, 1, "#ff8a00")
  }
}

/* ---------- mode foto: foto referensi + efek cahaya ---------- */
function drawPhotoFrame(g: CanvasRenderingContext2D, img: HTMLImageElement, sim: OfficeWorld, t: number, night: boolean, opts: { selected?: Agent | null; hovered?: Agent | null }) {
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = "high"
  g.drawImage(img, ...PHOTO_RECT)
  g.imageSmoothingEnabled = false
  const R = (x: number, y: number, w: number, h: number, c: string) => {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }
  const glow = (x: number, y: number, r: number, c: string, a: number) => {
    const gr = g.createRadialGradient(x, y, 1, x, y, r)
    gr.addColorStop(0, `rgba(${c},${a.toFixed(3)})`)
    gr.addColorStop(1, `rgba(${c},0)`)
    g.fillStyle = gr
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const h = new Date().getHours()

  // Jam dinding yang hidup di atas jam foto.
  const [cx, cy] = PHOTO.clock
  const now = new Date()
  g.strokeStyle = "#1b1f1e"
  g.lineWidth = 0.8
  g.beginPath()
  const ha = (((now.getHours() % 12) + now.getMinutes() / 60) / 12) * Math.PI * 2
  const ma = (now.getMinutes() / 60) * Math.PI * 2
  R(cx - 4, cy - 4, 8, 8, "#f5f7f6")
  g.moveTo(cx, cy)
  g.lineTo(cx + Math.sin(ha) * 2.5, cy - Math.cos(ha) * 2.5)
  g.moveTo(cx, cy)
  g.lineTo(cx + Math.sin(ma) * 3.6, cy - Math.cos(ma) * 3.6)
  g.stroke()

  // Berkas cahaya jendela yang berdenyut + debu berkilau (siang).
  if (!night) {
    g.globalCompositeOperation = "lighter"
    PHOTO.windows.forEach((x, i) => {
      const a = 0.07 + 0.03 * Math.sin(t * 0.6 + i * 1.7)
      const gr = g.createLinearGradient(0, PHOTO.floorY, 0, PHOTO.floorY + 6 * T)
      gr.addColorStop(0, `rgba(255,236,190,${a.toFixed(3)})`)
      gr.addColorStop(1, "rgba(255,236,190,0)")
      g.fillStyle = gr
      g.beginPath()
      g.moveTo(x, PHOTO.floorY)
      g.lineTo(x + PHOTO.windowW, PHOTO.floorY)
      g.lineTo(x + PHOTO.windowW + 26, PHOTO.floorY + 6 * T)
      g.lineTo(x + 22, PHOTO.floorY + 6 * T)
      g.closePath()
      g.fill()
    })
    g.globalCompositeOperation = "source-over"
    for (let i = 0; i < 16; i++) {
      const wx = PHOTO.windows[i % 4]
      const p = (t * 0.05 + i * 0.137) % 1
      const x = wx + ((i * 9) % 24) + p * 18 + Math.sin(t + i) * 2
      const y = PHOTO.floorY + 2 + p * 5 * T
      R(Math.round(x), Math.round(y), 1, 1, `rgba(255,250,225,${(0.6 * Math.sin(p * Math.PI)).toFixed(2)})`)
    }
  }
  // Uap kopi.
  PHOTO.coffee.forEach(([kx, ky], k) => {
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.7 + i / 3 + k * 0.5) % 1
      R(Math.round(kx + Math.sin(p * 6 + i) * 1.5), Math.round(ky - p * 10), 1, 1, `rgba(255,255,255,${(0.7 * (1 - p)).toFixed(2)})`)
    }
  })
  // LED rak server berkedip tepat di lampu foto (hijau = aktivitas, oranye sesekali, biru berdenyut).
  PHOTO.rackLeds.forEach((r, ri) =>
    r.ys.forEach((y, i) => {
      r.xs.forEach((x, j) => {
        const v = Math.sin(t * (3 + ((i + j + ri) % 5)) + (ri * 31 + i * 7 + j) * 12.9898)
        if (v > 0.15) R(x - 0.6, y - 0.6, 1.3, 1.3, v > 0.93 ? "#ffb347" : "#7dffb0")
        else R(x - 0.6, y - 0.6, 1.3, 1.3, "rgba(0,0,0,.45)")
      })
      const b = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.5 + i * 0.7 + ri))
      R(r.blue - 0.5, y - 1, 1, 2, `rgba(120,190,255,${b.toFixed(2)})`)
    }),
  )
  // Jam microwave berkedip.
  if (Math.floor(t * 2) % 2) R(PHOTO.microwave[0], PHOTO.microwave[1], 2, 1, "#5dff9c")

  // Agent.
  ;[...sim.agents].sort((a, b) => a.py - b.py).forEach((a) => drawAgent(g, a, t, a === opts.selected, a === opts.hovered))
  drawPlanes(g, sim)

  // Nuansa waktu: pagi/senja hangat, malam gelap dengan lampu menyala.
  if (!night && (h < 8 || h >= 16)) R(0, 0, W, H, "rgba(255,140,60,.08)")
  if (night) {
    R(0, 0, W, H, "rgba(10,18,44,.46)")
    g.globalCompositeOperation = "lighter"
    const flick = 1 + Math.sin(t * 9) * 0.04 + Math.sin(t * 23) * 0.03
    glow(PHOTO.lamp[0], PHOTO.lamp[1], 50, "255,196,120", 0.34 * flick)
    PHOTO.deskLamps.forEach(([x, y]) => glow(x, y + 4, 24, "255,206,140", 0.3 * flick))
    glow(PHOTO.kitchen[0], PHOTO.kitchen[1], 44, "255,226,170", 0.16)
    glow(PHOTO.orch[0], PHOTO.orch[1], 50, "255,200,120", 0.12)
    const tvA = 0.2 + Math.sin(t * 3) * 0.05 + (Math.sin(t * 17) > 0.8 ? 0.06 : 0)
    glow(PHOTO.tv[0], PHOTO.tv[1], 36, "120,170,255", tvA)
    PHOTO.racks.forEach(([x, y]) => glow(x, y, 20, "60,220,140", 0.1 + Math.sin(t * 5) * 0.03))
    g.globalCompositeOperation = "source-over"
  }
  // Cahaya monitor saat agent bekerja (lebih terasa di malam hari).
  g.globalCompositeOperation = "lighter"
  sim.agents.forEach((a) => {
    if (!(a.seated && (a.state === "working" || a.state === "waiting"))) return
    const d = sim.deskOf(a)
    const asking = a.state === "waiting"
    glow(d.x * T + (d.w * T) / 2, d.y * T + 2, night ? 26 : 16, asking ? "255,138,0" : "25,190,190", (night ? 0.32 : 0.14) * (asking ? 0.8 + 0.4 * Math.abs(Math.sin(t * 4)) : 1))
  })
  g.globalCompositeOperation = "source-over"
}

/** Pesawat kertas dari meja orchestrator saat tugas baru dibagikan. */
function drawPlanes(g: CanvasRenderingContext2D, sim: OfficeWorld) {
  sim.planes.forEach((p) => {
    const k = Math.min(1, p.t / p.dur)
    const x = p.x0 + (p.x1 - p.x0) * k
    const y = p.y0 + (p.y1 - p.y0) * k - Math.sin(Math.PI * k) * 28
    g.fillStyle = "rgba(0,0,0,.2)"
    g.fillRect(Math.round(x) - 2, Math.round(p.y0 + (p.y1 - p.y0) * k), 4, 1)
    g.fillStyle = "#ffffff"
    g.beginPath()
    g.moveTo(x + 4, y)
    g.lineTo(x - 3, y - 3)
    g.lineTo(x - 1, y)
    g.lineTo(x - 3, y + 3)
    g.closePath()
    g.fill()
  })
}
