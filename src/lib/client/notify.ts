// Notifikasi browser. Izin hanya diminta lewat tombol (butuh gestur pengguna dan konteks aman: localhost/https).
export type NotifyPermission = NotificationPermission | "unsupported"

export function notifyPermission(): NotifyPermission {
  if (typeof window === "undefined" || !("Notification" in window) || !window.isSecureContext) return "unsupported"
  return Notification.permission
}

export async function askNotify(): Promise<NotifyPermission> {
  if (notifyPermission() === "unsupported") return "unsupported"
  try {
    return await Notification.requestPermission()
  } catch {
    return notifyPermission()
  }
}

/** true bila notifikasi tampil. Klik notifikasi membawa fokus ke tab harness. */
export function browserNotify(title: string, body: string, tag: string): boolean {
  if (notifyPermission() !== "granted") return false
  try {
    const n = new Notification(title, { body, tag })
    n.onclick = () => {
      window.focus()
      n.close()
    }
    return true
  } catch {
    return false
  }
}
