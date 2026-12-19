import assert from "node:assert/strict"
import { test } from "node:test"

import { DESKS, DOOR_TILE, IDLE_SPOTS, bfs, grid } from "../src/lib/office/map.ts"

test("denah kantor: kursi dan titik santai bebas dan bisa dijangkau dari pintu", () => {
  const spots: [string, [number, number]][] = [...DESKS.map((d) => [`kursi ${d.id}`, d.seatTile] as [string, [number, number]]), ...IDLE_SPOTS.map((s) => [`santai ${s.note} ${s.t}`, s.t] as [string, [number, number]])]
  assert.equal(grid[DOOR_TILE[1]][DOOR_TILE[0]], 0, "pintu tidak tertutup")
  for (const [name, [x, y]] of spots) {
    assert.equal(grid[y][x], 0, `${name} tertutup furnitur`)
    assert.ok(bfs(DOOR_TILE, [x, y]).length > 0, `${name} tidak bisa dijangkau`)
  }
  const keys = spots.map(([, t]) => t.join(","))
  assert.equal(new Set(keys).size, keys.length, "tidak ada dua titik di tile yang sama")
})
