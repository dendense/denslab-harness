// Bagian instrumentation yang hanya jalan di runtime Node.
import { boot, shutdown } from "@/lib/server/runner"

try {
  boot()
} catch (e) {
  console.error("[harness] boot gagal:", (e as Error).message)
}

// Next menunggu semua koneksi tutup sebelum keluar; SSE dashboard tidak pernah tutup sendiri,
// sehingga proses bisa menggantung tanpa melayani apa pun. Paksa keluar setelah 5 detik.
const stop = (sig: string) => {
  console.log(`[harness] ${sig}: berhenti`)
  shutdown()
  setTimeout(() => process.exit(0), 5000).unref()
}
process.once("SIGTERM", () => stop("SIGTERM"))
process.once("SIGINT", () => stop("SIGINT"))
