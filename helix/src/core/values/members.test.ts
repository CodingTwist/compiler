import { describe, expect, it } from "vitest";
import { ENTITY_TYPE_TAGS } from "../../versions/data/ids";
import { EntityType } from "./resource.generated";

describe("withTag", () => {
  it("adds the # once", () => {
    expect(EntityType.tag(ENTITY_TYPE_TAGS.UNDEAD).render()).toBe(
      "#minecraft:undead",
    );
    expect(EntityType.tag("#minecraft:undead").render()).toBe(
      "#minecraft:undead",
    );
  });
});
