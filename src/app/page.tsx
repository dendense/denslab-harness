import { redirect } from "next/navigation"

import { Dashboard } from "@/components/dashboard/dashboard"
import { HotkeysProvider } from "@/components/dens-pro/hotkeys/hotkeys"
import { hasSession, isConfigured, readConfig } from "@/lib/server/auth"
import { listApps, seedDefaultAgents } from "@/lib/server/store"

export const dynamic = "force-dynamic"

export default async function Home() {
  if (!isConfigured()) redirect("/setup")
  if (!(await hasSession())) redirect("/login")
  const config = readConfig()
  seedDefaultAgents(config.orch) // instalasi lama dari Tahap 1 belum punya tabel agent
  return (
    <HotkeysProvider>
      <Dashboard initialConfig={config} initialApps={listApps()} />
    </HotkeysProvider>
  )
}
