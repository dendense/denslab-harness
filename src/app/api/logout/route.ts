import { NextResponse } from "next/server"

import { SESSION_COOKIE, deleteSession } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  const token = req.headers.get("cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1]
  deleteSession(token)
  const res = NextResponse.json({ ok: true })
  res.cookies.delete(SESSION_COOKIE)
  return res
}
