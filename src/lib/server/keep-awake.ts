// Menahan Mac tetap bangun selama ada tugas: `caffeinate -i -s -w <pid server>`.
// -i: cegah tidur saat idle, -s: cegah tidur sistem saat dicolok listrik, -w: ikut mati bila server mati.
// Layar tetap boleh mati. Menutup lid tetap membuat Mac tidur (kecuali mode clamshell).
import { spawn, type ChildProcess } from "node:child_process"
import fs from "node:fs"

const BIN = "/usr/bin/caffeinate"
const g = globalThis as unknown as { __harnessAwake?: { child: ChildProcess | null; since: number | null } }
const st = (g.__harnessAwake ??= { child: null, since: null })

export function awakeSupported() {
  return process.platform === "darwin" && fs.existsSync(BIN)
}

export function setAwake(on: boolean) {
  if (!awakeSupported()) return
  if (on && !st.child) {
    try {
      const child = spawn(BIN, ["-i", "-s", "-w", String(process.pid)], { stdio: "ignore" })
      child.on("exit", () => {
        if (st.child === child) {
          st.child = null
          st.since = null
        }
      })
      child.on("error", () => {
        if (st.child === child) {
          st.child = null
          st.since = null
        }
      })
      st.child = child
      st.since = Date.now()
    } catch {
      st.child = null
    }
  } else if (!on && st.child) {
    const c = st.child
    st.child = null
    st.since = null
    c.kill("SIGTERM")
  }
}

export function awakeState() {
  return { supported: awakeSupported(), active: !!st.child, since: st.since, pid: st.child?.pid ?? null }
}
