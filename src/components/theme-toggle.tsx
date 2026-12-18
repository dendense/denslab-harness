"use client"

import { MoonIcon, SunIcon } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { useT } from "@/lib/client/i18n"

function subscribe(cb: () => void) {
  const obs = new MutationObserver(cb)
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
  return () => obs.disconnect()
}

export function useDark() {
  return React.useSyncExternalStore(
    subscribe,
    () => document.documentElement.classList.contains("dark"),
    () => false
  )
}

export function toggleTheme() {
  const dark = !document.documentElement.classList.contains("dark")
  document.documentElement.classList.toggle("dark", dark)
  try {
    localStorage.setItem("dh.theme", dark ? "dark" : "light")
  } catch {}
}

export function ThemeToggle() {
  const dark = useDark()
  const t = useT()
  return (
    <Button variant="ghost" size="icon-sm" onClick={toggleTheme} aria-label={dark ? t("Pakai tema terang") : t("Pakai tema gelap")} title={t("Ganti tema")}>
      {dark ? <SunIcon /> : <MoonIcon />}
    </Button>
  )
}
