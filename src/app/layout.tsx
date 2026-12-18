import "@fontsource-variable/figtree"
import "@fontsource-variable/jetbrains-mono"
import "./globals.css"

import type { Metadata } from "next"

import { TooltipProvider } from "@/components/ui/tooltip"
import { ToastProvider } from "@/components/dens-pro/toast/toast"

export const metadata: Metadata = {
  title: "Denslab Harness",
  description: "Dashboard tim agent AI lokal",
  robots: { index: false, follow: false },
}

// Tema: pilihan tersimpan, kalau belum ada ikut sistem. Dipasang sebelum render agar tidak berkedip.
const themeScript = `(function(){try{var t=localStorage.getItem('dh.theme');var d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d)}catch(e){}})()`

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <TooltipProvider>
          <ToastProvider>{children}</ToastProvider>
        </TooltipProvider>
      </body>
    </html>
  )
}
