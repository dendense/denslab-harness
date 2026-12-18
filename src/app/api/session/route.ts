// Detak sesi: klien memanggil ini saat user aktif, agar kunci otomatis di server tidak salah mengunci.
import { NextResponse } from "next/server"

import { hasSession } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  return NextResponse.json({ ok: true })
}
