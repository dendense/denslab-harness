// Aliran event (SSE): snapshot awal lalu setiap perubahan agent, tugas, pesan dan pemakaian.
import { sessionAlive, sessionToken, touchSession } from "@/lib/server/auth"
import { fail } from "@/lib/server/http"
import { snapshot, subscribe } from "@/lib/server/store"
import type { HarnessEvent } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  const token = await sessionToken()
  if (!touchSession(token)) return fail(401, "Sesi berakhir")
  const enc = new TextEncoder()
  let close = () => {}
  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      let open = true
      const write = (s: string) => {
        if (!open) return
        try {
          ctrl.enqueue(enc.encode(s))
        } catch {
          close()
        }
      }
      const send = (event: string, data: unknown) => write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      const off = subscribe((e: HarnessEvent) => send("e", e))
      // Detak tiap 20 detik; sekaligus memutus aliran bila sesi dikunci atau dihapus.
      const hb = setInterval(() => {
        if (!sessionAlive(token)) {
          send("locked", {})
          close()
        } else write(": hb\n\n")
      }, 20_000)
      close = () => {
        if (!open) return
        open = false
        off()
        clearInterval(hb)
        try {
          ctrl.close()
        } catch {}
      }
      req.signal.addEventListener("abort", close)
      write("retry: 3000\n\n")
      send("snapshot", snapshot())
    },
    cancel() {
      close()
    },
  })
  return new Response(stream, {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", connection: "keep-alive", "x-accel-buffering": "no" },
  })
}
