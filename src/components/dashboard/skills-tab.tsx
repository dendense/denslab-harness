"use client"

import { DownloadIcon, LoaderCircleIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import * as React from "react"

import { useToast } from "@/components/dens-pro/toast/toast"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useStore, type HarnessStore } from "@/lib/client/harness-store"
import { useT } from "@/lib/client/i18n"
import { k } from "@/lib/i18n"
import type { SkillDTO } from "@/lib/types"
import { cn } from "@/lib/utils"

type LibSkill = Omit<SkillDTO, "content"> & { size: number; agents: string[] }
type Found = { name: string; description: string; source: string; path: string; size: number; imported: boolean }

const SOURCE: Record<string, string> = { custom: k("buatan sendiri"), "claude-code": "Claude Code", agents: "~/.agents", codex: "Codex", plugin: "plugin" }
const kb = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} KB` : `${n} B`)

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`)
  return d
}

export function SkillsTab({ store, builtin }: { store: HarnessStore; builtin: React.ReactNode }) {
  useStore(store)
  const toast = useToast()
  const t = useT()
  const [lib, setLib] = React.useState<LibSkill[] | null>(null)
  const [found, setFound] = React.useState<Found[]>([])
  const [busy, setBusy] = React.useState(false)
  const [q, setQ] = React.useState("")
  const [pick, setPick] = React.useState<Set<string>>(new Set())
  const [edit, setEdit] = React.useState<SkillDTO | "new" | null>(null)

  const load = React.useCallback(async () => {
    try {
      const d = await call("/api/skills", "GET")
      setLib(d.skills)
      setFound(d.available)
    } catch (e) {
      toast({ title: t("Gagal memuat skill"), description: (e as Error).message, tone: "error" })
    }
  }, [toast, t])
  React.useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    try {
      await fn()
      await load()
    } catch (e) {
      toast({ title: t("Gagal"), description: (e as Error).message, tone: "error" })
    } finally {
      setBusy(false)
    }
  }

  const toggleAgent = (sk: LibSkill, agentId: string) =>
    run(async () => {
      const a = store.agent(agentId)
      if (!a) return
      const on = a.skillIds.includes(sk.id)
      await call(`/api/agents/${agentId}`, "PATCH", { skillIds: on ? a.skillIds.filter((x) => x !== sk.id) : [...a.skillIds, sk.id] })
    })

  const importPicked = () =>
    run(async () => {
      const d = await call("/api/skills", "POST", { import: [...pick] })
      setPick(new Set())
      const cut = d.added.filter((x: { truncated: boolean }) => x.truncated).length
      toast({ title: t("{n} skill diimpor", { n: d.added.length }), description: cut ? t("{n} skill dipotong karena lebih dari 40 ribu karakter.", { n: cut }) : t("Pilih agent yang memakainya di daftar pustaka."), tone: "success" })
    })

  const openEdit = (id: string) =>
    run(async () => {
      const d = await call(`/api/skills/${id}`, "GET")
      setEdit(d.skill)
    })

  const shown = found.filter((f) => !q.trim() || `${f.name} ${f.description}`.toLowerCase().includes(q.trim().toLowerCase()))

  return (
    <div className="grid gap-6">
      <section className="grid gap-2">
        <h3 className="text-sm font-bold">{t("Kemampuan bawaan")}</h3>
        {builtin}
      </section>

      <section className="grid gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold">{t("Pustaka skill")} {lib && <span className="font-normal text-muted-foreground">· {lib.length}</span>}</h3>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setEdit("new")}>
            <PlusIcon />
            {t("Tambah skill")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("Isi skill disisipkan ke instruksi agent yang dicentang, untuk Claude maupun Codex. Aturan akses file dan keamanan harness tetap berlaku. Makin banyak skill, makin banyak token per run.")}</p>
        {edit && <SkillEditor skill={edit === "new" ? null : edit} busy={busy} onCancel={() => setEdit(null)} onSave={(v) => run(async () => {
          if (edit === "new") await call("/api/skills", "POST", { create: v })
          else await call(`/api/skills/${edit.id}`, "PATCH", v)
          setEdit(null)
          toast({ title: edit === "new" ? t("Skill {name} ditambahkan", { name: v.name }) : t("Skill {name} disimpan", { name: v.name }), tone: "success" })
        })} />}
        {lib === null ? (
          <p className="text-sm text-muted-foreground">{t("Memuat…")}</p>
        ) : lib.length === 0 ? (
          <p className="rounded-2xl bg-surface p-4 text-center text-sm text-muted-foreground ring-1 ring-border/70">{t("Belum ada skill. Tambah sendiri atau impor dari Mac di bawah.")}</p>
        ) : (
          <ul className="grid gap-2">
            {lib.map((sk) => (
              <li key={sk.id} className="rounded-2xl bg-surface p-3 ring-1 ring-border/70">
                <div className="flex items-start gap-3">
                  <span className="min-w-0 flex-1">
                    <b className="text-sm">{sk.name}</b>
                    <Badge variant="secondary" className="ml-2 font-mono">{t(SOURCE[sk.source] ?? sk.source)}</Badge>
                    <span className="ml-2 font-mono text-[11px] text-muted-foreground">{kb(sk.size)}{sk.truncated ? ` · ${t("dipotong")}` : ""}</span>
                    {sk.description && <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{sk.description}</span>}
                  </span>
                  <Button variant="ghost" size="icon-sm" disabled={busy} onClick={() => openEdit(sk.id)} aria-label={t("Ubah {name}", { name: sk.name })} title={t("Ubah")}>
                    <PencilIcon />
                  </Button>
                  <Button variant="ghost" size="icon-sm" disabled={busy} onClick={() => run(async () => { await call(`/api/skills/${sk.id}`, "DELETE"); toast({ title: t("Skill {name} dihapus", { name: sk.name }), tone: "success" }) })} aria-label={t("Hapus {name}", { name: sk.name })} title={t("Hapus")}>
                    <Trash2Icon />
                  </Button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t("Agent yang memakai {name}", { name: sk.name })}>
                  {store.agents.map((a) => {
                    const on = a.skillIds.includes(sk.id)
                    return (
                      <button
                        key={a.id}
                        type="button"
                        disabled={busy}
                        aria-pressed={on}
                        onClick={() => toggleAgent(sk, a.id)}
                        className={cn("rounded-full px-2.5 py-0.5 text-xs ring-1 transition-colors disabled:opacity-60", on ? "bg-primary text-primary-foreground ring-primary" : "text-muted-foreground ring-border hover:text-foreground")}
                      >
                        {a.name}
                      </button>
                    )
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold">{t("Impor dari Mac")} <span className="font-normal text-muted-foreground">· {t("{n} ditemukan", { n: found.length })}</span></h3>
          <Button size="sm" disabled={busy || pick.size === 0} onClick={importPicked}>
            {busy ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />}
            {pick.size ? t("Impor {n} skill", { n: pick.size }) : t("Impor skill")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("Dari ~/.claude/skills, ~/.agents/skills, ~/.codex/skills dan plugin Claude Code. Yang diambil hanya isi SKILL.md; file pendukung di foldernya tidak ikut. Impor ulang memperbarui isinya.")}</p>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Cari skill… (caveman, design, figma)")} aria-label={t("Cari skill untuk diimpor")} />
        <ul className="grid max-h-80 gap-1 overflow-y-auto pr-1">
          {shown.map((f) => (
            <li key={f.path}>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl p-2 hover:bg-muted/50">
                <Checkbox
                  className="mt-0.5"
                  checked={pick.has(f.path)}
                  onCheckedChange={(v) =>
                    setPick((s) => {
                      const n = new Set(s)
                      if (v) n.add(f.path)
                      else n.delete(f.path)
                      return n
                    })
                  }
                />
                <span className="min-w-0 flex-1">
                  <span className="text-sm font-medium">{f.name}</span>
                  <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                    {t(SOURCE[f.source] ?? f.source)} · {kb(f.size)}
                    {f.imported ? ` · ${t("sudah di pustaka")}` : ""}
                  </span>
                  {f.description && <span className="line-clamp-1 block text-xs text-muted-foreground">{f.description}</span>}
                </span>
              </label>
            </li>
          ))}
          {shown.length === 0 && <li className="p-2 text-sm text-muted-foreground">{t("Tidak ada skill yang cocok.")}</li>}
        </ul>
      </section>
    </div>
  )
}

function SkillEditor({ skill, busy, onSave, onCancel }: { skill: SkillDTO | null; busy: boolean; onSave: (v: { name: string; description: string; content: string }) => void; onCancel: () => void }) {
  const t = useT()
  const [v, setV] = React.useState({ name: skill?.name ?? "", description: skill?.description ?? "", content: skill?.content ?? "" })
  return (
    <form
      className="grid gap-3 rounded-2xl border border-dashed border-border p-4"
      onSubmit={(e) => {
        e.preventDefault()
        onSave(v)
      }}
    >
      <h4 className="text-sm font-bold">{skill ? t("Ubah {name}", { name: skill.name }) : t("Skill baru")}</h4>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="sk-name">{t("Nama")}</Label>
          <Input id="sk-name" value={v.name} maxLength={60} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="analisa-smc" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="sk-desc">{t("Kapan dipakai")}</Label>
          <Input id="sk-desc" value={v.description} maxLength={400} onChange={(e) => setV({ ...v, description: e.target.value })} placeholder={t("Saat menganalisa Order Block dan FVG")} />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="sk-content">{t("Isi (markdown)")}</Label>
        <Textarea id="sk-content" rows={10} className="font-mono text-xs" value={v.content} maxLength={40000} onChange={(e) => setV({ ...v, content: e.target.value })} placeholder={t("# Cara kerja\n\n1. …")} />
        <span className="text-xs text-muted-foreground">{t("{n} / 40.000 karakter", { n: v.content.length })}{skill?.path ? ` · ${t("asal")}: ${skill.path}` : ""}</span>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t("Batal")}
        </Button>
        <Button type="submit" disabled={busy || !v.name.trim() || !v.content.trim()}>
          {t("Simpan")}
        </Button>
      </div>
    </form>
  )
}
