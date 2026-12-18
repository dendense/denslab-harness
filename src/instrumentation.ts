// Next.js memanggil register() sekali saat server mulai.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./instrumentation-node")
}
