import { describe, expect, it } from "vitest";
import {
  v1_20_1,
  v1_20_4,
  v1_21_4,
  v26_1_2,
  v26_2,
  v26_3,
  v26_4_snapshot_8,
} from "@helix-mc/helix";
import { inertBase } from "./inert";

describe("inertItem", () => {
  it("has no vanilla uses in any supported version", () => {
    for (const profile of [
      v1_20_1,
      v1_20_4,
      v1_21_4,
      v26_1_2,
      v26_2,
      v26_3,
      v26_4_snapshot_8,
    ])
      expect(profile.itemUses.get(inertBase().baseId()) ?? [], profile.id).toEqual([]);
  });
});
