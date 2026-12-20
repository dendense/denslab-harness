import assert from "node:assert/strict"
import { test } from "node:test"

import { DESKS, DOOR_TILE, LAYOUTS, bfs, setLayout, type Layout } from "../src/lib/office/map.ts"

for (const name of ["photo", "pixel"] as Layout[]) {
  test(`denah kantor (${name}): kursi agent bebas, semua titik bisa dijangkau dari pintu`, () => {
    setLayout(name)
    const { grid, spots } = LAYOUTS[name]
    assert.equal(grid[DOOR_TILE[1]][DOOR_TILE[0]], 0, "pintu tidak tertutup")
    for (const d of DESKS) {
      const [x, y] = d.seatTile
      assert.equal(grid[y][x], 0, `kursi ${d.id} tertutup`)
      assert.ok(bfs(DOOR_TILE, [x, y]).length > 0, `kursi ${d.id} tidak bisa dijangkau`)
    }
    // Titik santai boleh di perabot yang diduduki (kursi rapat, sofa, bean bag), asal bisa dicapai.
    for (const s of spots) assert.ok(bfs(DOOR_TILE, s.t).length > 0, `titik ${s.note} ${s.t} tidak bisa dijangkau`)
    const keys = spots.map((s) => s.t.join(","))
    assert.equal(new Set(keys).size, keys.length, "tidak ada dua titik di tile yang sama")
  })
}

test("layout foto: jalur antar-ruang tidak menembus perabot", () => {
  setLayout("photo")
  const { grid } = LAYOUTS.photo
  // Dari pintu ke kursi kubikel kanan bawah, ke lounge, ke ruang rapat: setiap langkah di tile bebas.
  for (const target of [DESKS[8].seatTile, [17, 15], [24, 8], [3, 13]] as [number, number][]) {
    const path = bfs(DOOR_TILE, target)
    assert.ok(path.length > 0)
    for (const [px, py] of path.slice(0, -1)) {
      const tx = Math.floor(px / 16)
      const ty = Math.floor((py - 12) / 16)
      assert.equal(grid[ty][tx], 0, `jalur ke ${target} melewati tile terblokir ${tx},${ty}`)
    }
  }
  setLayout("photo")
})
