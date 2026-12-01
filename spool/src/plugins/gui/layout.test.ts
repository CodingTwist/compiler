import { describe, it, expect } from "vitest";
import { Item } from "@helix-mc/helix";
import { editLayout, resolveLayout } from "./layout";

const filler = Item.STONE;
const layout = resolveLayout("bench", {
  title: "Bench",
  filler,
  slots: {
    base: { at: 10, accepts: Item.CROSSBOW },
    out: { at: 16, output: true },
    strip: { at: 24, button: Item.BARRIER, onClick: () => {} },
  },
});

describe("editLayout", () => {
  it("drops the shown socket, output and buttons, and adds the carried menu's own slots", () => {
    const ammo = { at: 6, accepts: Item.ARROW };
    const pick = { at: 24, button: Item.COMPASS, onClick: () => {} };
    const edit = editLayout(layout, 10, [ammo, pick]);
    expect(edit.sockets).toEqual([ammo]);
    expect(edit.buttons).toEqual([pick]);
    expect(edit.output).toBeUndefined();
    expect(edit.fillers).toContain(16);
    expect(edit.fillers).not.toContain(6);
    expect(edit.fillers).not.toContain(24);
  });

  it("throws when a carried slot is taken", () => {
    expect(() =>
      editLayout(layout, 10, [{ at: 10, accepts: Item.ARROW }]),
    ).toThrow("taken");
    expect(() =>
      editLayout(layout, 10, [{ at: layout.idSlot, accepts: Item.ARROW }]),
    ).toThrow("taken");
  });
});
