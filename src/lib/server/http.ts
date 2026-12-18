// Pembantu route handler: tolak POST lintas origin (CSRF) dan baca IP klien.
import { NextResponse } from "next/server"

import { translate, type Vars } from "@/lib/i18n"

import { readConfig } from "./auth"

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

function serverLang() {
  try {
    return readConfig().lang
  } catch {
    return "id" as const
  }
}

/** Balasan error JSON. `error` diterjemahkan ke bahasa panel; {nama} diisi dari `extra`. */
export const fail = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, error: translate(serverLang(), error, extra as Vars), ...extra }, { status })
