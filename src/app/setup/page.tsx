import { redirect } from "next/navigation"

import { SetupWizard } from "@/components/setup/setup-wizard"
import { isConfigured } from "@/lib/server/auth"

export const dynamic = "force-dynamic"
export const metadata = { title: "Instalasi · Denslab Harness" }

export default function SetupPage() {
  if (isConfigured()) redirect("/login")
  return <SetupWizard />
}
