// Dipakai service.sh / update.sh dan monitor. Tidak membuka data apa pun.
import { NextResponse } from "next/server"

import { getDb } from "@/lib/server/db"

export const dynamic = "force-dynamic"

export function GET() {
  let db = false
  try {
    getDb().prepare("SELECT 1").get()
    db = true
  } catch {}
  return NextResponse.json({ ok: db, db, uptime: Math.round(process.uptime()) }, { status: db ? 200 : 503 })
}
