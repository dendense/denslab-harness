// Terjemahan UI. Teks Indonesia di kode adalah kuncinya; EN memetakan ke bahasa Inggris.
// Pakai t("...") / tt("...") untuk teks yang tampil, k("...") untuk menandai teks di konstanta
// (diterjemahkan saat ditampilkan). test/i18n.test.ts memastikan semua kunci punya padanan EN.
import { EN } from "./i18n-en.ts"

export type Lang = "id" | "en"
export const LANGS: { id: Lang; label: string; name: string }[] = [
  { id: "id", label: "ID", name: "Bahasa Indonesia" },
  { id: "en", label: "EN", name: "English" },
]
export type Vars = Record<string, string | number>

/** Menandai teks konstanta sebagai kunci terjemahan; nilainya tidak berubah. */
export const k = <T extends string>(s: T): T => s

export function translate(lang: Lang, key: string, vars?: Vars): string {
  let s = key
  if (lang === "en") {
    const hit = EN[key]
    if (hit !== undefined) s = hit
    else {
      // Pesan server bergaya "Pesan: detail" → terjemahkan bagian depannya saja.
      const i = key.indexOf(": ")
      if (i > 0 && EN[key.slice(0, i)] !== undefined) s = EN[key.slice(0, i)] + key.slice(i)
    }
  }
  return vars ? s.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m)) : s
}

export const localeOf = (lang: Lang) => (lang === "en" ? "en-GB" : "id-ID")
export const isLang = (v: unknown): v is Lang => v === "id" || v === "en"
