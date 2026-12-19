"use client"

import { ArrowUpIcon, EyeIcon, FileDiffIcon, ShieldQuestionIcon, ListTodoIcon, MessageSquarePlusIcon, PanelRightCloseIcon, PanelRightOpenIcon, SquareIcon } from "lucide-react"
import * as React from "react"

import { Portrait } from "@/components/office/office-canvas"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useStore, type HarnessStore } from "@/lib/client/harness-store"
import { useT } from "@/lib/client/i18n"
import { stripDelegation } from "@/lib/delegation"
import { stripMemory } from "@/lib/memory"
import { k } from "@/lib/i18n"
import type { ApprovalDTO, MessageDTO, TaskDTO } from "@/lib/types"
import { cn } from "@/lib/utils"

import { isLocalUrl } from "./center-panel"

type Filter = "all" | "active" | "done"

/** **tebal**, `kode`, [teks](url) dan baris baru. Tanpa innerHTML. */
/** Markdown ringan: blok kode ``` dirender sebagai <pre>, sisanya per baris lewat InlineText. */
/** Membuka hasil kerja agent di panel Browser: alamat lokal, atau pratinjau file di folder kerja agent. */
const BrowserCtx = React.createContext<{ open: (url: string) => void; preview: (file: string) => void } | null>(null)
const PREVIEWABLE = /\.(html?|svg|png|jpe?g|gif|webp|avif|pdf)$/i

function PreviewChip({ file, label }: { file: string; label: string }) {
  const b = React.useContext(BrowserCtx)
  const t = useT()
  if (!b || !PREVIEWABLE.test(file))
    return (
      <code className="rounded bg-muted px-1 font-mono text-[0.92em]" title={file}>
        {label}
      </code>
    )
  return (
    <button type="button" onClick={() => b.preview(file)} title={t("Pratinjau di panel Browser")} className="inline-flex items-center gap-1 rounded bg-primary/10 px-1 font-mono text-[0.92em] text-primary hover:bg-primary/20">
      <EyeIcon className="size-3" />
      {label}
    </button>
  )
}

function LinkOut({ url, label }: { url: string; label: string }) {
  const b = React.useContext(BrowserCtx)
  const local = !!b && isLocalUrl(url)
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        if (!local || e.metaKey || e.ctrlKey || e.shiftKey) return
        e.preventDefault()
        b!.open(url)
      }}
      className="font-medium text-primary underline underline-offset-2 [overflow-wrap:anywhere]"
    >
      {label}
    </a>
  )
}

export function RichText({ text }: { text: string }) {
  // Bagian ganjil = isi blok kode (pagar ``` beserta bahasanya dibuang). Blok yang belum tertutup saat streaming ikut tampil sebagai kode.
  const parts = text.split(/^```[\w+-]*[ \t]*$/m)
  return (
    <>
      {parts.map((part, i) =>
        i % 2 ? (
          <pre key={i} className="my-1.5 overflow-x-auto rounded-xl bg-muted px-3 py-2 font-mono text-[12px] leading-relaxed whitespace-pre">
            <code>{part.replace(/^\n|\n$/g, "")}</code>
          </pre>
        ) : (
          <InlineText key={i} text={part.replace(/^\n|\n$/g, "")} />
        ),
      )}
    </>
  )
}

function InlineText({ text }: { text: string }) {
  if (!text) return null
  return (
    <>
      {text.split("\n").map((raw, li) => {
        // Judul markdown (#) jadi teks tebal; garis --- dibuang.
        const heading = /^#{1,6}\s+/.test(raw)
        const line = heading ? `**${raw.replace(/^#{1,6}\s+/, "").replace(/\*\*/g, "")}**` : /^-{3,}$/.test(raw.trim()) ? "" : raw
        return (
        <React.Fragment key={li}>
          {li > 0 && <br />}
          {line.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]+\)|https?:\/\/[^\s)]+)/g).map((part, i) => {
            // Tautan ke file lokal ([util.js](/Users/…)) tidak bisa dibuka dari browser: tampilkan namanya saja.
            const local = /^\[([^\]]+)\]\((\/[^)\s]+)\)$/.exec(part)
            if (local) return <PreviewChip key={i} file={local[2]} label={local[1]} />
            if (part.startsWith("**") && part.endsWith("**")) return <b key={i}>{part.slice(2, -2)}</b>
            if (part.startsWith("`") && part.endsWith("`") && PREVIEWABLE.test(part.slice(1, -1)) && !/\s/.test(part.slice(1, -1)))
              return <PreviewChip key={i} file={part.slice(1, -1)} label={part.slice(1, -1)} />
            if (part.startsWith("`") && part.endsWith("`"))
              return (
                <code key={i} className="rounded bg-muted px-1 font-mono text-[0.92em]">
                  {part.slice(1, -1)}
                </code>
              )
            const md = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/)
            const url = md ? md[2] : /^https?:\/\//.test(part) ? part : null
            if (url) return <LinkOut key={i} url={url} label={md ? md[1] : part} />
            return part
          })}
        </React.Fragment>
        )
      })}
    </>
  )
}

const STATUS_BADGE: Record<TaskDTO["status"], { label: string; variant: "soft" | "highlight" | "secondary" | "success" | "destructive" }> = {
  queued: { label: k("antre"), variant: "secondary" },
  running: { label: k("jalan"), variant: "soft" },
  done: { label: k("selesai"), variant: "success" },
  failed: { label: k("gagal"), variant: "destructive" },
}

function TodoItem({ t, store, onJump }: { t: TaskDTO; store: HarnessStore; onJump: (agentId: string) => void }) {
  const tr = useT()
  const a = store.agent(t.agentId)
  const s = STATUS_BADGE[t.status]
  const done = t.status === "done" || t.status === "failed"
  const live = t.status === "running" || t.status === "queued"
  return (
    <li className="group relative">
      <button onClick={() => onJump(t.agentId)} className="grid w-full gap-1.5 rounded-2xl p-2.5 text-left transition-colors hover:bg-accent">
        <span className="flex items-start gap-2">
          <span className={cn("min-w-0 flex-1 text-[13.5px] leading-snug font-semibold", done && "text-muted-foreground")}>{t.title}</span>
          <Badge variant={s.variant} className="shrink-0">
            {tr(s.label)}
          </Badge>
        </span>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {a && <Portrait agent={a} className="size-4 rounded-[5px]" />}
          {a?.name ?? tr("agent dihapus")}
          {t.kind === "delegated" && <span className="shrink-0">· {tr("dari {name}", { name: store.orchestrator()?.name ?? "orchestrator" })}</span>}
          {t.status === "running" && (
            <>
              <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                <i className="block h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${t.progress}%` }} />
              </span>
              <span className="font-mono">{Math.floor(t.progress)}%</span>
            </>
          )}
          {t.status === "failed" && t.error && <span className="truncate text-destructive">{tr(t.error)}</span>}
          {t.status === "done" && <span className="ml-auto font-mono">{((t.tokensIn + t.tokensOut) / 1000).toFixed(1)}k token</span>}
        </span>
        {t.status === "running" && store.activity.get(t.id) && <span className="truncate text-xs text-primary">{store.activity.get(t.id)}</span>}
      </button>
      {live && (
        <Button
          variant="secondary"
          size="icon-sm"
          onClick={() => store.stop(t.id)}
          className="absolute right-2 bottom-2 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
          aria-label={`${tr("Hentikan")}: ${t.title}`}
          title={t.status === "queued" ? tr("Batalkan") : tr("Hentikan")}
        >
          <SquareIcon className="size-3.5" />
        </Button>
      )}
    </li>
  )
}

/** Daftar todo di popup; dibuka dari tombol di kepala chat. */
function TodoPopover({ store, onJump, open, onOpenChange }: { store: HarnessStore; onJump: (agentId: string) => void; open: boolean; onOpenChange: (o: boolean) => void }) {
  const tr = useT()
  const [filter, setFilter] = React.useState<Filter>("active")
  const active = store.tasks.filter((t) => t.status === "running" || t.status === "queued")
  const shown = (filter === "all" ? store.tasks : filter === "active" ? active : store.tasks.filter((t) => t.status === "done" || t.status === "failed")).slice().reverse()
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button variant={active.length ? "soft" : "ghost"} size="sm" className="gap-1.5 rounded-full" aria-label={tr("Todo, {n} aktif", { n: active.length })} title="Todo (T)">
          <ListTodoIcon />
          Todo
          {active.length > 0 && <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 font-mono text-[11px] text-primary-foreground">{active.length}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="flex w-[min(380px,calc(100vw-24px))] flex-col" style={{ maxHeight: "min(560px, calc(100dvh - 120px))" }} aria-label="Todo">
        <div className="flex items-center gap-2 px-4 pt-3.5 pb-2">
          <h2 className="text-[15px] font-bold">Todo</h2>
          <span className="font-mono text-xs text-muted-foreground">{active.length} aktif</span>
          <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="ml-auto">
            <TabsList className="h-8">
              <TabsTrigger value="active" className="h-6 px-2.5 text-xs">
                {tr("Aktif")}
              </TabsTrigger>
              <TabsTrigger value="done" className="h-6 px-2.5 text-xs">
                {tr("Selesai")}
              </TabsTrigger>
              <TabsTrigger value="all" className="h-6 px-2.5 text-xs">
                {tr("Semua")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" aria-label="Daftar todo">
          {shown.length ? (
            shown.map((t) => (
              <TodoItem
                key={t.id}
                t={t}
                store={store}
                onJump={(id) => {
                  onOpenChange(false)
                  onJump(id)
                }}
              />
            ))
          ) : (
            <li className="p-6 text-center text-sm text-muted-foreground">{filter === "active" ? tr("Tidak ada tugas berjalan. Tulis perintah di chat.") : tr("Belum ada tugas di sini.")}</li>
          )}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

function Message({ m, store }: { m: MessageDTO; store: HarnessStore }) {
  const t = useT()
  if (m.role === "sys")
    return (
      <li className="text-center font-mono text-[11px] text-muted-foreground">
        <RichText text={m.text} />
      </li>
    )
  if (m.role === "user")
    return (
      <li className="ml-8 self-end rounded-[18px] rounded-br-md bg-primary px-3.5 py-2 text-[13.5px] leading-snug [overflow-wrap:anywhere] whitespace-pre-wrap text-primary-foreground">
        {m.text}
      </li>
    )
  const a = store.agent(m.agentId)
  const task = m.taskId ? store.tasks.find((t) => t.id === m.taskId) : null
  // Tugas yang diulang (setelah server dimulai ulang) punya pesan baru; pesan lama tidak ikut "bekerja".
  const cur = task && (task.messageId === null || task.messageId === m.id) ? task : null
  const activity = cur ? store.activity.get(cur.id) : undefined
  // Blok <delegasi> milik orchestrator disembunyikan, juga saat masih mengalir.
  // Blok <memory> (Tahap 8a) disembunyikan untuk semua agent.
  const raw = m.status === "streaming" ? stripMemory(m.text) : m.text
  const shown = a?.kind === "orchestrator" ? stripDelegation(raw) || (m.status === "streaming" ? "" : raw) : raw
  return (
    <BrowserCtx.Provider value={{ open: (u) => store.openBrowser(u), preview: (f) => m.agentId && void store.preview(m.agentId, f) }}>
      <li className="mr-2 flex items-start gap-2">
        {a && <Portrait agent={a} className="mt-0.5 size-7" />}
        <div className="min-w-0 flex-1">
          <div className="mb-0.5 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
            <b className="text-foreground">{a?.name ?? "Agent"}</b>
            {task?.kind === "delegated" && <span className="shrink-0 rounded-full bg-muted px-1.5 py-px">{t("tugas dari {name}", { name: store.orchestrator()?.name ?? "orchestrator" })}</span>}
            {task?.kind === "summary" && <span className="shrink-0 rounded-full bg-muted px-1.5 py-px">{t("rangkuman tim")}</span>}
            {cur?.status === "running" && <span className="truncate">{activity ?? t("sedang bekerja…")}</span>}
            {cur?.status === "queued" && <span>{t("antre")}</span>}
            {cur && cur.status === "done" && cur.tools.length > 0 && <span className="truncate">· {[...new Set(cur.tools)].join(", ")}</span>}
          </div>
          <div className={cn("w-fit max-w-full rounded-[18px] rounded-tl-md bg-surface px-3.5 py-2 text-[13.5px] leading-relaxed [overflow-wrap:anywhere] ring-1 ring-border/70", m.status === "error" && "ring-destructive/40")}>
            {shown ? (
              <RichText text={shown} />
            ) : (
              <span className="dh-typing" aria-label="mengetik">
                <i />
                <i />
                <i />
              </span>
            )}
          </div>
          {cur && cur.files.length > 0 && (
            <details className="mt-1 text-xs text-muted-foreground">
              <summary className="w-fit cursor-pointer rounded-full px-2 py-0.5 hover:bg-accent hover:text-foreground">
                <FileDiffIcon className="mr-1 inline size-3.5 align-[-3px]" />
                {cur.status === "running" ? t("Sedang mengubah {n} file", { n: cur.files.length }) : t("Mengubah {n} file", { n: cur.files.length })}
              </summary>
              <ul className="mt-1 ml-2 grid gap-0.5 font-mono text-[11.5px]">
                {cur.files.map((f) => (
                  <li key={f} className="truncate" title={f}>
                    {PREVIEWABLE.test(f) ? <PreviewChip file={f} label={f} /> : f}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {cur?.status === "running" && store.approvalsFor(cur.id).map((ap) => <ApprovalCard key={ap.id} approval={ap} agentName={a?.name ?? "Agent"} store={store} />)}
          {cur?.status === "running" && (
            <Button variant="ghost" size="sm" className="mt-1 h-7 px-2 text-xs text-muted-foreground" onClick={() => store.stop(cur.id)}>
              <SquareIcon className="size-3" />
              {t("Hentikan")}
            </Button>
          )}
        </div>
      </li>
    </BrowserCtx.Provider>
  )
}

/** Permintaan agent mengubah file: pengguna mengizinkan atau menolak (docs/KONFIRMASI.md). */
function ApprovalCard({ approval: ap, agentName, store }: { approval: ApprovalDTO; agentName: string; store: HarnessStore }) {
  const t = useT()
  const [busy, setBusy] = React.useState(false)
  const [denying, setDenying] = React.useState(false)
  const [note, setNote] = React.useState("")
  const decide = async (d: "allow" | "deny" | "allow_all") => {
    setBusy(true)
    await store.decideApproval(ap.id, d, d === "deny" ? note.trim() || undefined : undefined)
    setBusy(false)
  }
  const verb = ap.tool === "Write" ? (ap.preview.startsWith("(file baru)") ? t("membuat") : t("menimpa")) : t("mengubah")
  return (
    <div role="group" aria-label={t("Izin untuk {path}", { path: ap.path ?? ap.tool })} className="mt-2 grid gap-2 rounded-2xl bg-warning/10 p-3 ring-1 ring-warning/40">
      <div className="flex items-start gap-2 text-[13px]">
        <ShieldQuestionIcon className="mt-0.5 size-4 shrink-0 text-warning" />
        <span className="min-w-0">
          {t("{name} mau {verb}", { name: agentName, verb })} <code className="font-mono text-[12px] [overflow-wrap:anywhere]">{ap.path ?? ap.tool}</code>
        </span>
      </div>
      <pre className="max-h-48 overflow-auto rounded-xl bg-background/70 p-2 font-mono text-[11.5px] leading-snug whitespace-pre-wrap [overflow-wrap:anywhere]">
        {ap.preview.split("\n").map((l, i) => (
          <span key={i} className={cn("block", l.startsWith("+ ") && "text-success", l.startsWith("- ") && "text-destructive")}>
            {l || " "}
          </span>
        ))}
      </pre>
      {denying ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void decide("deny")
          }}
        >
          <input
            autoFocus
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("Alasan (opsional), dibaca agent")}
            aria-label={t("Alasan menolak")}
            className="h-8 min-w-[10rem] flex-1 rounded-full bg-background px-3 text-xs ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button type="submit" size="sm" variant="destructive" disabled={busy}>
            {t("Tolak")}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setDenying(false)}>
            {t("Batal")}
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={busy} onClick={() => decide("allow")}>
            {t("Izinkan")}
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setDenying(true)}>
            {t("Tolak")}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => decide("allow_all")} title={t("Izinkan ini dan semua perubahan berikutnya di tugas ini")}>
            {t("Izinkan semua di tugas ini")}
          </Button>
        </div>
      )}
    </div>
  )
}

export function RightSidebar({
  store,
  rail,
  onToggle,
  onJump,
  inputRef,
  todoOpen,
  onTodoOpenChange,
}: {
  store: HarnessStore
  rail: boolean
  onToggle: () => void
  onJump: (agentId: string) => void
  inputRef: React.RefObject<HTMLTextAreaElement | null>
  todoOpen: boolean
  onTodoOpenChange: (o: boolean) => void
}) {
  useStore(store)
  const t = useT()
  const [text, setText] = React.useState("")
  const [sending, setSending] = React.useState(false)
  const list = React.useRef<HTMLUListElement>(null)
  const stick = React.useRef(true)
  const active = store.tasks.filter((t) => t.status === "running" || t.status === "queued").length
  const orch = store.orchestrator()
  const last = store.messages.at(-1)

  React.useEffect(() => {
    const el = list.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [store.messages.length, last?.text.length, last?.status])

  const send = async () => {
    const v = text.trim()
    if (!v || sending) return
    setSending(true)
    stick.current = true
    const ok = await store.send(v)
    setSending(false)
    if (ok) setText("")
  }

  const mention = /^@([\p{L}\d_-]+)/u.exec(text)?.[1]?.toLowerCase()
  const target = (mention && store.agents.find((a) => a.name.toLowerCase() === mention)) || orch

  if (rail)
    return (
      <aside id="right-sidebar" aria-label={t("Chat agent")} className="flex h-full flex-col items-center gap-2 overflow-hidden rounded-[22px] bg-card py-3 shadow-panel ring-1 ring-border/60">
        <Button variant="ghost" size="icon-sm" onClick={onToggle} aria-label={t("Buka sidebar kanan")} title={t("Buka sidebar kanan (⌘J)")} aria-controls="right-sidebar">
          <PanelRightOpenIcon />
        </Button>
        <span className="mt-2 grid size-9 place-items-center rounded-full bg-primary/10 font-mono text-xs font-semibold text-primary" title={`${active} tugas aktif`}>
          {active}
        </span>
      </aside>
    )

  return (
    <aside id="right-sidebar" aria-label={t("Chat agent")} className="flex h-full min-h-0 flex-col overflow-hidden rounded-[22px] bg-card shadow-panel ring-1 ring-border/60">
      <div className="flex items-center gap-2 border-b border-border/70 px-3 py-2.5">
        <Button variant="ghost" size="icon-sm" onClick={onToggle} aria-label={t("Lipat sidebar kanan")} title={t("Lipat sidebar kanan (⌘J)")} aria-controls="right-sidebar">
          <PanelRightCloseIcon />
        </Button>
        <div className="min-w-0">
          <h2 className="text-[15px] leading-tight font-bold">Chat</h2>
          <p className="truncate text-[11.5px] text-muted-foreground">
            {store.conn === "offline" ? <span className="text-destructive">{t("terputus, menyambung ulang…")}</span> : <>{t("ke {name} · @nama untuk agent lain", { name: orch?.name ?? "orchestrator" })}</>}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          {target && target.hasSession && (
            <Button variant="ghost" size="icon-sm" onClick={() => store.resetSession(target.id)} aria-label={t("Percakapan baru dengan {name}", { name: target.name })} title={t("Percakapan baru dengan {name}", { name: target.name })}>
              <MessageSquarePlusIcon />
            </Button>
          )}
          <TodoPopover store={store} onJump={onJump} open={todoOpen} onOpenChange={onTodoOpenChange} />
        </div>
      </div>
      <ul
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        }}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4"
        aria-live="polite"
        aria-label={t("Percakapan")}
      >
        {!store.ready ? (
          <li className="m-auto text-sm text-muted-foreground">Menyambung…</li>
        ) : store.messages.length === 0 ? (
          <li className="m-auto max-w-[260px] text-center text-sm text-muted-foreground">
            {t("Tulis perintah untuk")} <b className="text-foreground">{orch?.name}</b>. {t("Jawaban datang langsung dari akun AI kamu, lewat CLI di komputer ini.")}
          </li>
        ) : (
          store.messages.map((m) => <Message key={m.id} m={m} store={store} />)
        )}
      </ul>
      <form
        className="m-3 mt-0 rounded-[18px] bg-surface p-2 ring-1 ring-border/70 focus-within:ring-2 focus-within:ring-ring/50"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <label htmlFor="cmd" className="sr-only">
          {t("Perintah untuk agent")}
        </label>
        <textarea
          id="cmd"
          ref={inputRef}
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send()
            }
          }}
          placeholder={t("Perintah untuk {name}… (Shift+Enter baris baru)", { name: orch?.name ?? "orchestrator" })}
          className="block max-h-48 w-full resize-none bg-transparent px-2 py-1 text-[13.5px] leading-snug outline-none [field-sizing:content] placeholder:text-muted-foreground"
        />
        <div className="flex items-center gap-1.5 px-1">
          {store.agents
            .filter((a) => a.kind !== "orchestrator")
            .slice(0, 5)
            .map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  setText((t) => `@${a.name.toLowerCase()} ${t.replace(/^@\S+\s*/, "")}`)
                  inputRef.current?.focus()
                }}
                className={cn("rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground", mention === a.name.toLowerCase() && "bg-primary/15 text-primary")}
              >
                @{a.name.toLowerCase()}
              </button>
            ))}
          <Button type="submit" size="icon-sm" className="ml-auto rounded-full" disabled={!text.trim() || sending} aria-label={t("Kirim ke {name}", { name: target?.name ?? "agent" })}>
            <ArrowUpIcon />
          </Button>
        </div>
      </form>
    </aside>
  )
}
