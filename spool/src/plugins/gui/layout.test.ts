import { describe, it, expect } from "vitest";
import { Item } from "helix";
import { editLayout, resolveLayout } from "./layout";

const filler = Item("minecraft:stone");
const layout = resolveLayout("bench", {
  title: "Bench",
  filler,
  slots: {
    base: { at: 10, accepts: Item("minecraft:crossbow") },
    out: { at: 16, output: true },
    strip: { at: 24, button: Item("minecraft:barrier"), onClick: () => {} },
  },
});

describe("editLayout", () => {
  it("drops the shown socket, output and buttons, and adds the carried menu's own slots", () => {
    const ammo = { at: 6, accepts: Item("minecraft:arrow") };
    const pick = { at: 24, button: Item("minecraft:compass"), onClick: () => {} };
    const edit = editLayout(layout, 10, [ammo, pick]);
    expect(edit.sockets).toEqual([ammo]);
    expect(edit.buttons).toEqual([pick]);
    expect(edit.output).toBeUndefined();
    expect(edit.fillers).toContain(16);
    expect(edit.fillers).not.toContain(6);
    expect(edit.fillers).not.toContain(24);
  });

  it("throws when a carried slot is taken", () => {
    expect(() => editLayout(layout, 10, [{ at: 10, accepts: Item("minecraft:arrow") }])).toThrow("taken");
    expect(() => editLayout(layout, 10, [{ at: layout.idSlot, accepts: Item("minecraft:arrow") }])).toThrow("taken");
  });
});
