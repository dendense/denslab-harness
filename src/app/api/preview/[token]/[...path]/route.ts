// Menyajikan file pratinjau. Tanpa cookie sesi: token di path, halaman di-sandbox (src/lib/server/preview.ts).
import fs from "node:fs"

import { PREVIEW_CSP, resolvePreview } from "@/lib/server/preview"

export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ token: string; path: string[] }> }

export async function GET(_req: Request, ctx: Ctx) {
  const { token, path } = await ctx.params
  const hit = resolvePreview(token, path.map((p) => decodeURIComponent(p)))
  const base = { "Content-Security-Policy": PREVIEW_CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" }
  if (!hit.ok) return new Response(hit.error, { status: hit.status, headers: { ...base, "Content-Type": "text/plain; charset=utf-8" } })
  return new Response(fs.readFileSync(hit.file), { headers: { ...base, "Content-Type": hit.type, "Content-Length": String(hit.size) } })
}
