"use client"

import * as React from "react"

import { localeOf, translate, type Lang, type Vars } from "@/lib/i18n"

const active: { lang: Lang } = { lang: "id" }

/** Terjemahan di luar komponen (handler, store). Mengikuti bahasa aktif. */
export function tt(key: string, vars?: Vars) {
  return translate(active.lang, key, vars)
}
export const currentLocale = () => localeOf(active.lang)

const Ctx = React.createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "id", setLang: () => {} })

export function I18nProvider({ lang: initial, children }: { lang: Lang; children: React.ReactNode }) {
  const [lang, setLangState] = React.useState<Lang>(initial)
  // tt() dipakai saat render komponen yang tidak membaca konteks, jadi bahasa aktif harus sudah benar sebelum render ulang.
  // Disengaja: penyimpan bahasa di luar React untuk tt(); hanya menyalin state, tidak ada efek lain.
  // eslint-disable-next-line react-hooks/immutability
  active.lang = lang
  React.useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  const setLang = React.useCallback((l: Lang) => {
    active.lang = l
    setLangState(l)
  }, [])
  const value = React.useMemo(() => ({ lang, setLang }), [lang, setLang])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLang() {
  return React.useContext(Ctx)
}

/** t("Teks Indonesia", { var }) dalam bahasa aktif; ikut render ulang saat bahasa berganti. */
export function useT() {
  const { lang } = React.useContext(Ctx)
  return React.useCallback((key: string, vars?: Vars) => translate(lang, key, vars), [lang])
}

export function useLocale() {
  return localeOf(React.useContext(Ctx).lang)
}
