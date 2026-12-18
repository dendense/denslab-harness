"use client"

import { MoonIcon, SunIcon } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"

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
  return (
    <Button variant="ghost" size="icon-sm" onClick={toggleTheme} aria-label={dark ? "Pakai tema terang" : "Pakai tema gelap"} title="Ganti tema">
      {dark ? <SunIcon /> : <MoonIcon />}
    </Button>
  )
}
