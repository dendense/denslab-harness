// Server MCP palsu untuk test/mcp-guard.test.ts: tools/call membalas argumen yang DITERIMA server.
import readline from "node:readline"

const S = (props) => ({ type: "object", properties: props, required: Object.keys(props) })
const TOOLS = [
  { name: "get_chart", inputSchema: S({ symbol: { type: "string" } }) },
  { name: "draw", inputSchema: S({ symbol: { type: "string" } }) },
  { name: "create_plan", inputSchema: S({ side: { type: "string" }, auto: { type: "boolean" } }) },
  { name: "update_plan", inputSchema: S({ id: { type: "integer" }, status: { type: "string", enum: ["active", "triggered", "invalid", "done", "cancelled"] } }) },
  { name: "propose_order", inputSchema: S({ side: { type: "string" } }) },
]
const out = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n")
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const m = JSON.parse(line)
  if (m.method === "initialize") out({ id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fake" } } })
  else if (m.method === "tools/list") out({ id: m.id, result: { tools: TOOLS } })
  else if (m.method === "tools/call") out({ id: m.id, result: { content: [{ type: "text", text: "SERVER:" + m.params.name + ":" + JSON.stringify(m.params.arguments) }] } })
})
