// Inti penjaga MCP (tanpa I/O) — dipakai scripts/mcp-guard.mjs dan test/mcp-guard.test.ts.
//
// Agent hanya melihat dan memanggil tool aplikasi yang dicentang untuknya. Selain itu:
//   - Tool yang namanya berbau eksekusi uang/order (HARD_BLOCK) tidak pernah diteruskan, walau dicentang.
//   - guards[tool].force : argumen dipaksa ke nilai ini dan disembunyikan dari skema (mis. auto=false).
//   - guards[tool].only  : argumen hanya boleh salah satu nilai ini (skema enum ikut dipersempit).

export const HARD_BLOCK = /(^|_)(orders?|trades?|execute|confirm|withdraw|transfer|payments?|pay|send_money)(_|$)/i

/** @param {string} name @param {{ allow: string[] }} cfg */
export function isAllowed(name, cfg) {
  return typeof name === "string" && !HARD_BLOCK.test(name) && cfg.allow.includes(name)
}

/** Saring hasil tools/list dan sesuaikan skemanya dengan penjaga. */
export function filterTools(tools, cfg) {
  return (Array.isArray(tools) ? tools : [])
    .filter((t) => isAllowed(t?.name, cfg))
    .map((t) => {
      const g = cfg.guards?.[t.name]
      if (!g || !t.inputSchema?.properties) return t
      const schema = structuredClone(t.inputSchema)
      for (const k of Object.keys(g.force ?? {})) {
        delete schema.properties[k]
        if (Array.isArray(schema.required)) schema.required = schema.required.filter((r) => r !== k)
      }
      for (const [k, vals] of Object.entries(g.only ?? {})) {
        if (!schema.properties[k]) continue
        const cur = schema.properties[k].enum
        schema.properties[k] = { ...schema.properties[k], enum: Array.isArray(cur) ? cur.filter((v) => vals.includes(v)) : [...vals] }
      }
      return { ...t, inputSchema: schema }
    })
}

/**
 * Periksa satu tools/call. Mengembalikan { args } yang sudah dipaksa, atau { error } bila ditolak.
 * @returns {{ args: Record<string, unknown> } | { error: string }}
 */
export function checkCall(name, args, cfg) {
  if (HARD_BLOCK.test(String(name))) return { error: `Tool ${name} diblokir harness: agent tidak boleh membuat atau mengirim order/transaksi.` }
  if (!isAllowed(name, cfg)) return { error: `Tool ${name} tidak diizinkan untuk agent ini.` }
  const a = args && typeof args === "object" && !Array.isArray(args) ? { ...args } : {}
  const g = cfg.guards?.[name]
  for (const [k, vals] of Object.entries(g?.only ?? {})) {
    if (k in a && !vals.includes(a[k])) return { error: `${name}: ${k} hanya boleh ${vals.join(", ")}.` }
  }
  Object.assign(a, g?.force ?? {})
  return { args: a }
}
