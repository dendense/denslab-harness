import { NextResponse } from "next/server"
import { z } from "zod"

import { checkPassword, clearLoginFailures, createSession, isConfigured, loginBlockedFor, recordLoginFailure, sessionCookie } from "@/lib/server/auth"
import { clientKey, fail, isHttps, sameOrigin } from "@/lib/server/http"

const body = z.object({ password: z.string().min(1).max(200) })

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!isConfigured()) return fail(409, "Harness belum dikonfigurasi")
  const key = clientKey(req)
  const blocked = loginBlockedFor(key)
  if (blocked) return fail(429, "Terlalu banyak percobaan. Tunggu {lockedFor} detik.", { lockedFor: blocked })
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, "Password wajib diisi")
  if (!checkPassword(parsed.data.password)) {
    const r = recordLoginFailure(key)
    return r.lockedFor
      ? fail(429, "Terlalu banyak percobaan. Tunggu {lockedFor} detik.", { lockedFor: r.lockedFor })
      : fail(401, "Password salah. Sisa {left} percobaan sebelum dikunci 30 detik.", { left: r.left })
  }
  clearLoginFailures(key)
  const res = NextResponse.json({ ok: true })
  res.cookies.set(sessionCookie(createSession(req.headers.get("user-agent")), isHttps(req)))
  return res
}
