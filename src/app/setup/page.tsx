import { redirect } from "next/navigation"

import { SetupWizard } from "@/components/setup/setup-wizard"
import { I18nProvider } from "@/lib/client/i18n"
import { isConfigured } from "@/lib/server/auth"

export const dynamic = "force-dynamic"
export const metadata = { title: "Setup · Denslab Harness" }

export default function SetupPage() {
  if (isConfigured()) redirect("/login")
  return (
    <I18nProvider lang="id">
      <SetupWizard />
    </I18nProvider>
  )
}
