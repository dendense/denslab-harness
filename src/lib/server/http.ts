// Pembantu route handler: tolak POST lintas origin (CSRF) dan baca IP klien.
import { NextResponse } from "next/server"

export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin")
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host")
  if (!origin || !host) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

export function isHttps(req: Request): boolean {
  return (req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "")) === "https"
}

export function clientKey(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local"
}

export const fail = (status: number, error: string, extra: object = {}) => NextResponse.json({ ok: false, error, ...extra }, { status })
