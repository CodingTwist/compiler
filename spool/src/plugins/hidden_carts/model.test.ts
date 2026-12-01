import { describe, expect, it } from "vitest";
import { cartModel } from "./model";

describe("cartModel", () => {
  it("puts the floor where the minecart model draws it, inside face up", () => {
    const [floor] = (cartModel("lab", 4).toJson() as { elements: any[] })
      .elements;
    expect(floor.from).toEqual([-2.667, -2.667, -5.333]);
    expect(floor.to).toEqual([18.667, 0, 21.333]);
    expect(floor.faces.up).toEqual({
      uv: [6, 6, 11, 14],
      rotation: 90,
      texture: "#cart",
    });
  });
});
