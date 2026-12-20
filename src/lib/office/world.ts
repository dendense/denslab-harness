// Dunia kantor pixel: posisi, jalan dan pose sprite. Tidak punya data sendiri: sync() menyalin agent dan
// tugas nyata dari server, lalu sprite berjalan ke meja saat tugasnya berjalan dan kembali santai setelahnya.
// Mode demo (halaman login) memutar tugas palsu supaya kantor terlihat hidup.
import type { AgentDTO, TaskDTO } from "@/lib/types"

import { DESKS, DOOR_TILE, IDLE_SPOTS, T, bfs, tileOf, type Desk, type Dir, type IdleSpot } from "./map"

export type AgentState = "idle" | "walking" | "working" | "waiting" | "done" | "error" | "offline"

export interface SpriteTask {
  id: number
  title: string
  progress: number
  status: TaskDTO["status"]
  activity?: string
  /** Ada permintaan izin menulis yang menunggu keputusan pengguna (docs/KONFIRMASI.md). */
  asking?: boolean
}

export interface Agent {
  id: string
  name: string
  role: string
  kind: AgentDTO["kind"]
  desk: string
  hair: string
  shirt: string
  skin: string
  paused: boolean
  // gerak
  px: number
  py: number
  path: [number, number][]
  after: (() => void) | null
  dir: Dir
  anim: number
  seated: boolean
  pose: "stand" | "sit"
  state: AgentState
  task: SpriteTask | null
  wander: number
  note: string
  doneT: number
  doneOk: boolean
  spot: IdleSpot | null
}

export interface Plane {
  x0: number
  y0: number
  x1: number
  y1: number
  t: number
  dur: number
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <X,>(a: X[]) => a[Math.floor(Math.random() * a.length)]

export class OfficeWorld {
  agents: Agent[] = []
  planes: Plane[] = []
  private demo: boolean
  private synced = false
  private seenTasks = new Set<number>()

  constructor({ demo = false }: { demo?: boolean } = {}) {
    this.demo = demo
    if (demo) this.seedDemo()
  }

  agent(id: string) {
    return this.agents.find((a) => a.id === id)
  }
  deskOf(a: Agent): Desk {
    return DESKS.find((d) => d.id === a.desk) ?? DESKS[1]
  }

  /* ---------- data nyata ---------- */
  sync(list: AgentDTO[], tasks: TaskDTO[], activity: Map<number, string>, asking: ReadonlySet<number> = new Set()) {
    const ids = new Set(list.map((a) => a.id))
    this.agents = this.agents.filter((a) => ids.has(a.id))
    const orch = list.find((a) => a.kind === "orchestrator")
    for (const dto of list) {
      let a = this.agent(dto.id)
      const live = tasks.find((t) => t.agentId === dto.id && t.status === "running")
      if (!a) {
        const at = !this.synced ? (live || dto.kind === "orchestrator" ? "desk" : IDLE_SPOTS[this.agents.length % IDLE_SPOTS.length]) : DOOR_TILE
        a = this.spawn(dto, at)
        this.agents.push(a)
        if (this.synced) this.goIdle(a)
      }
      Object.assign(a, { name: dto.name, role: dto.role, kind: dto.kind, hair: dto.sprite.hair, shirt: dto.sprite.shirt, skin: dto.sprite.skin, desk: dto.sprite.desk, paused: dto.paused })
      if (live) {
        const fresh = !a.task || a.task.id !== live.id
        a.task = { id: live.id, title: live.title, progress: live.progress, status: live.status, activity: activity.get(live.id), asking: asking.has(live.id) }
        if (fresh) {
          a.doneT = 0
          a.spot = null
          a.note = ""
          if (!a.seated) this.goDesk(a)
        }
      } else if (a.task) {
        const ended = tasks.find((t) => t.id === a!.task!.id)
        a.doneOk = ended?.status !== "failed"
        a.task = null
        a.doneT = 2.4
      }
    }
    // Pesawat kertas dari meja orchestrator saat tugas baru masuk untuk agent lain.
    for (const t of tasks) {
      if (this.seenTasks.has(t.id)) continue
      this.seenTasks.add(t.id)
      if (!this.synced || !orch || t.agentId === orch.id || t.status !== "queued") continue
      const to = this.agent(t.agentId)
      const from = this.agent(orch.id)
      if (to && from) {
        const d = this.deskOf(from)
        this.planes.push({ x0: d.seat[0], y0: d.seat[1] - 14, x1: to.px, y1: to.py - 14, t: 0, dur: 1.1 })
      }
    }
    this.synced = true
  }

  private spawn(dto: AgentDTO, at: IdleSpot | "desk" | [number, number]): Agent {
    const d = DESKS.find((d) => d.id === dto.sprite.desk) ?? DESKS[1]
    const a: Agent = {
      id: dto.id,
      name: dto.name,
      role: dto.role,
      kind: dto.kind,
      desk: d.id,
      hair: dto.sprite.hair,
      shirt: dto.sprite.shirt,
      skin: dto.sprite.skin,
      paused: dto.paused,
      px: 0,
      py: 0,
      path: [],
      after: null,
      dir: "down",
      anim: 0,
      seated: false,
      pose: "stand",
      state: "idle",
      task: null,
      wander: rnd(3, 9),
      note: "",
      doneT: 0,
      doneOk: true,
      spot: null,
    }
    if (at === "desk") {
      a.px = d.seat[0]
      a.py = d.seat[1]
      a.seated = true
      a.pose = "sit"
      a.dir = "up"
    } else if (Array.isArray(at)) {
      a.px = at[0] * T + 8
      a.py = at[1] * T + 12
    } else {
      a.px = at.t[0] * T + 8
      a.py = at.t[1] * T + 12
      a.pose = at.pose
      a.dir = at.dir ?? "down"
      a.note = at.note
      a.spot = at
    }
    return a
  }

  /* ---------- gerak ---------- */
  private goTo(a: Agent, tile: [number, number], after?: () => void) {
    a.path = bfs(tileOf(a.px, a.py), tile)
    a.after = after ?? null
    a.seated = false
    a.pose = "stand"
    if (!a.path.length) after?.()
  }
  private goDesk(a: Agent) {
    const d = this.deskOf(a)
    this.goTo(a, d.seatTile, () => {
      a.path = [[d.seat[0], d.seat[1]]]
      a.after = () => {
        a.seated = true
        a.pose = "sit"
        a.dir = "up"
      }
    })
  }
  /** Layout tabrakan berganti (latar foto ↔ pixel): agent yang santai pindah ke titik santai layout baru. */
  relayout() {
    for (const a of this.agents) if (!a.task && !a.seated && a.spot && !IDLE_SPOTS.includes(a.spot)) this.goIdle(a)
  }
  private goIdle(a: Agent) {
    const taken = new Set(this.agents.filter((o) => o !== a && o.spot).map((o) => o.spot))
    const s = pick(IDLE_SPOTS.filter((s) => !taken.has(s))) ?? IDLE_SPOTS[0]
    a.spot = s
    a.note = ""
    this.goTo(a, s.t, () => {
      a.pose = s.pose
      a.dir = s.dir ?? "down"
      a.note = s.note
    })
  }

  tick(dt: number) {
    for (const a of this.agents) {
      if (a.path.length) {
        const [tx, ty] = a.path[0]
        const dx = tx - a.px
        const dy = ty - a.py
        const dist = Math.hypot(dx, dy)
        const sp = 46 * dt
        a.anim += dt
        if (Math.abs(dx) > Math.abs(dy)) a.dir = dx > 0 ? "right" : "left"
        else a.dir = dy > 0 ? "down" : "up"
        if (dist <= sp) {
          a.px = tx
          a.py = ty
          a.path.shift()
          if (!a.path.length && a.after) {
            const f = a.after
            a.after = null
            f()
          }
        } else {
          a.px += (dx / dist) * sp
          a.py += (dy / dist) * sp
        }
      }
      if (a.task) {
        if (this.demo) {
          a.task.progress += dt * 2.5
          if (a.task.progress >= 100) a.task.progress = 4
        }
        a.state = !a.seated ? "walking" : a.task.asking ? "waiting" : "working"
        continue
      }
      if (a.doneT > 0) {
        a.doneT -= dt
        a.state = a.doneOk ? "done" : "error"
        if (a.doneT <= 0 && a.kind !== "orchestrator") this.goIdle(a)
        continue
      }
      a.state = a.paused ? "offline" : a.path.length ? "walking" : "idle"
      if (a.kind === "orchestrator" || a.paused) continue
      a.wander -= dt
      if (a.wander <= 0 && !a.path.length) {
        a.wander = rnd(10, 22)
        if (Math.random() < 0.6) this.goIdle(a)
      }
    }
    this.planes = this.planes.filter((p) => (p.t += dt) < p.dur)
  }

  /* ---------- demo login ---------- */
  private seedDemo() {
    const SK = ["#f1c7a3", "#e0ac85", "#c98d63", "#f5d2b8"]
    const demo: [string, string, string, string, string, string | null][] = [
      ["orch", "Dens", "#2a1a12", "#ff8a00", "orch", null],
      ["kode", "Kode", "#141414", "#008c8d", "ws1", "Refactor sidebar"],
      ["riset", "Riset", "#6b3e1f", "#53589a", "ws2", "Bandingkan library"],
      ["a3", "Desain", "#e489b4", "#f74835", "ws3", null],
      ["a4", "Data", "#3a2a20", "#0b3289", "ws4", "Rangkum laporan"],
    ]
    demo.forEach(([id, name, hair, shirt, desk, task], i) => {
      const dto: AgentDTO = { id, name, role: "", kind: id === "orch" ? "orchestrator" : "worker", skills: [], model: null, sprite: { hair, shirt, skin: SK[i % 4], desk }, app: null, paused: false, access: "web", confirm: true, instructions: "", workdir: null, appTools: [], skillIds: [], hasSession: false }
      const a = this.spawn(dto, task || id === "orch" ? "desk" : IDLE_SPOTS[0])
      if (task) a.task = { id: -i, title: task, progress: rnd(10, 70), status: "running" }
      this.agents.push(a)
    })
  }
}
