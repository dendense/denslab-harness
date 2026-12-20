"use client"

import * as React from "react"

import { RES, drawFrame, drawPortrait, type NightMode, type OfficeBg } from "@/lib/office/draw"
import { H, W, layout, setLayout } from "@/lib/office/map"
import type { Agent, OfficeWorld } from "@/lib/office/world"
import type { AgentDTO } from "@/lib/types"
import { tt } from "@/lib/client/i18n"
import { k } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const STATUS: Record<Agent["state"], string> = { idle: k("santai"), walking: k("berjalan"), working: k("bekerja"), waiting: k("menunggu kamu"), done: k("selesai"), error: k("gagal"), offline: k("dijeda") }

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
}

/**
 * Kantor pixel. Menggambar tiap frame dengan requestAnimationFrame; label nama/progress berupa
 * elemen DOM supaya teksnya tetap tajam. Simulasi dijalankan oleh pemanggil (lihat useSimLoop).
 */
export function OfficeCanvas({
  sim,
  night = "auto",
  bg = "photo",
  selected,
  onSelect,
  labels = true,
  fit = "contain",
  className,
}: {
  sim: OfficeWorld
  night?: NightMode
  /** Latar: foto referensi + efek cahaya (bawaan) atau denah pixel. */
  bg?: OfficeBg
  selected?: Agent | null
  onSelect?: (a: Agent | null) => void
  labels?: boolean
  fit?: "contain" | "cover"
  className?: string
}) {
  const wrap = React.useRef<HTMLDivElement>(null)
  const canvas = React.useRef<HTMLCanvasElement>(null)
  const labelBox = React.useRef<HTMLDivElement>(null)
  const [scale, setScale] = React.useState(2)
  const hovered = React.useRef<Agent | null>(null)
  const live = React.useRef({ selected, night, scale, bg })
  // Tabrakan dan titik santai mengikuti latar: foto punya denah perabotnya sendiri.
  React.useEffect(() => {
    if (layout === bg) return
    setLayout(bg)
    sim.relayout()
  }, [bg, sim])
  React.useLayoutEffect(() => {
    live.current = { selected, night, scale, bg }
  }, [selected, night, scale, bg])

  React.useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      const pad = fit === "contain" ? 32 : 0
      let s = fit === "contain" ? Math.min((r.width - pad) / W, (r.height - pad) / H) : Math.max(r.width / W, r.height / H)
      s = fit === "contain" && s >= 2 ? Math.floor(s * 4) / 4 : Math.max(0.5, s)
      setScale(s)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit])

  React.useEffect(() => {
    const g = canvas.current?.getContext("2d")
    if (!g) return
    let raf = 0
    const frame = (ts: number) => {
      const { selected, night, scale, bg } = live.current
      drawFrame(g, sim, ts / 1000, { night, bg, selected, hovered: hovered.current })
      if (labels && labelBox.current) renderLabels(labelBox.current, sim, scale, selected ?? null, hovered.current)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [sim, labels])

  const pickAgent = (e: React.MouseEvent) => {
    const x = e.nativeEvent.offsetX / scale
    const y = e.nativeEvent.offsetY / scale
    return sim.agents.find((a) => Math.abs(a.px - x) < 7 && y > a.py - 20 && y < a.py + 3) ?? null
  }

  return (
    <div ref={wrap} className={cn("relative isolate grid size-full place-items-center overflow-hidden", className)}>
      <div className="relative" style={{ width: W * scale, height: H * scale }}>
        <canvas
          ref={canvas}
          width={W * RES}
          height={H * RES}
          className={cn("pixel block size-full", fit === "contain" && "rounded-xl shadow-[0_10px_40px_rgb(0_0_0/0.35)]")}
          onMouseMove={
            onSelect
              ? (e) => {
                  hovered.current = pickAgent(e)
                  e.currentTarget.style.cursor = hovered.current ? "pointer" : "default"
                }
              : undefined
          }
          onMouseLeave={() => (hovered.current = null)}
          onClick={onSelect ? (e) => onSelect(pickAgent(e)) : undefined}
          aria-label={tt("Kantor agent: tampilan pixel agent yang sedang bekerja")}
          role="img"
        />
        {labels && <div ref={labelBox} className="pointer-events-none absolute inset-0" aria-hidden />}
      </div>
    </div>
  )
}

function renderLabels(box: HTMLDivElement, sim: OfficeWorld, scale: number, selected: Agent | null, hovered: Agent | null) {
  while (box.children.length < sim.agents.length) {
    const d = document.createElement("div")
    d.className = "ag-label"
    box.appendChild(d)
  }
  while (box.children.length > sim.agents.length) box.lastChild!.remove()
  sim.agents.forEach((a, i) => {
    const el = box.children[i] as HTMLDivElement & { _h?: string }
    el.style.left = a.px * scale + "px"
    el.style.top = (a.py - 21) * scale + "px"
    const focus = a === selected || a === hovered
    let html = ""
    if (focus) html += `<div class="bub">${esc(a.task ? a.task.activity || a.task.title : a.note || tt(STATUS[a.state]))}</div>`
    if (a.state === "waiting") html += `<div class="warn">!</div>`
    const st =
      a.state === "offline"
        ? `<span style="color:#9aa8a5">jeda</span>`
        : a.state === "working"
          ? `<span style="color:#19a3a4;font-weight:700">${a.task ? Math.floor(a.task.progress) + "%" : "…"}</span>`
          : a.state === "done"
            ? `<span style="color:#2fbf71;font-weight:700">✓</span>`
            : a.state === "error"
              ? `<span style="color:#f74835;font-weight:700">✗</span>`
              : ""
    html += `<div class="tag">${esc(a.name)}${st}</div>`
    if (a.task && a.seated) html += `<div class="pb"><i style="width:${a.task.progress}%;${a.state === "waiting" ? "background:#ff8a00" : ""}"></i></div>`
    if (el._h !== html) {
      el.innerHTML = html
      el._h = html
    }
    el.style.zIndex = String(Math.round(a.py) + (focus ? 1000 : 0))
  })
}

/** Menjalankan world.tick tiap frame selama komponen terpasang. */
export function useSimLoop(sim: OfficeWorld) {
  React.useEffect(() => {
    let raf = 0
    let last = 0
    const loop = (ts: number) => {
      const dt = Math.min(0.1, (ts - last) / 1000 || 0)
      last = ts
      sim.tick(dt)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [sim])
}

export function Portrait({ agent, className }: { agent: Pick<AgentDTO, "kind" | "sprite">; className?: string }) {
  const ref = React.useRef<HTMLCanvasElement>(null)
  const { shirt, skin, hair } = agent.sprite
  const orch = agent.kind === "orchestrator"
  React.useEffect(() => {
    if (ref.current) drawPortrait(ref.current, { orch, shirt, skin, hair })
  }, [orch, shirt, skin, hair])
  return <canvas ref={ref} width={16} height={16} className={cn("pixel shrink-0 rounded-[10px] bg-secondary", className)} aria-hidden />
}
