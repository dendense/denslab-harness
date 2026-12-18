import { redirect } from "next/navigation"

import { LoginForm } from "@/components/auth/login-form"
import { I18nProvider } from "@/lib/client/i18n"
import { PROVIDERS } from "@/lib/config"
import { hasSession, isConfigured, readConfig } from "@/lib/server/auth"

export const dynamic = "force-dynamic"
export function generateMetadata() {
  return { title: readConfig().lang === "en" ? "Sign in · Denslab Harness" : "Masuk · Denslab Harness" }
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  if (!isConfigured()) redirect("/setup")
  if (await hasSession()) redirect("/")
  const cfg = readConfig()
  const { reason } = await searchParams
  return (
    <I18nProvider lang={cfg.lang}>
      <LoginForm provider={PROVIDERS[cfg.provider].label} model={cfg.model} reason={reason} />
    </I18nProvider>
  )
}
