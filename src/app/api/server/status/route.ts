import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { NextResponse } from "next/server"

import { hasSession, readConfig } from "@/lib/server/auth"
import { fail } from "@/lib/server/http"
import { awakeState } from "@/lib/server/keep-awake"
import { runningTasks } from "@/lib/server/store"

export const dynamic = "force-dynamic"

const LABEL = "id.denslab.harness"

/** Status proses, layanan latar dan penahan tidur. Hanya untuk sesi yang login. */
export async function GET() {
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const cfg = readConfig()
  const plist = path.join(os.homedir(), "Library", "LaunchAgents", `${LABEL}.plist`)
  return NextResponse.json(
    {
      ok: true,
      pid: process.pid,
      uptime: Math.round(process.uptime()),
      node: process.version,
      platform: process.platform,
      prod: process.env.NODE_ENV === "production",
      service: {
        label: LABEL,
        installed: process.platform === "darwin" && fs.existsSync(plist),
        // service.sh menulis HARNESS_SERVICE ke plist; launchd juga mengisi XPC_SERVICE_NAME.
        managed: process.env.HARNESS_SERVICE === LABEL || process.env.XPC_SERVICE_NAME === LABEL,
      },
      awake: { ...awakeState(), enabled: cfg.mode === "mac" && cfg.keepAwake, running: runningTasks().length },
    },
    { headers: { "cache-control": "no-store" } },
  )
}
