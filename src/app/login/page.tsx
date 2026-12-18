import { redirect } from "next/navigation"

import { LoginForm } from "@/components/auth/login-form"
import { PROVIDERS } from "@/lib/config"
import { hasSession, isConfigured, readConfig } from "@/lib/server/auth"

export const dynamic = "force-dynamic"
export const metadata = { title: "Masuk · Denslab Harness" }

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  if (!isConfigured()) redirect("/setup")
  if (await hasSession()) redirect("/")
  const cfg = readConfig()
  const { reason } = await searchParams
  return <LoginForm provider={PROVIDERS[cfg.provider].label} model={cfg.model} reason={reason} />
}
