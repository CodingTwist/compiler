// Checks the commands a look ray compiles to (the simulator has no rotation yet).
import { describe, expect, it } from "vitest";
import { Datapack, v26_3 } from "@helix-mc/helix";
import { installKit } from "../../kit";
import { raycast } from ".";

installKit([raycast]);

describe("dp.lookRay", () => {
  it("reads the eyes and look off one locator snapshot and turns Rotation into a direction", () => {
    const dp = new Datapack("test", v26_3);
    expect(dp.lookRay()).toBe(dp.lookRay());
    dp.public("look").build((asCaller) => dp.lookRay().fill(asCaller));
    dp.report();
    const lines = dp.files.get("look")!;
    expect(lines).toContain(
      "execute anchored eyes positioned ^ ^ ^ run teleport 6c6f63-0-0-0-1 ~ ~ ~ ~ ~",
    );
    expect(lines).toContain(
      "data modify storage test:locator entity set from entity 6c6f63-0-0-0-1",
    );
    expect(lines).toContain("data get storage test:locator entity.Pos[1] 1000");
    expect(lines).toContain(
      "data get storage test:locator entity.Rotation[1] 1000",
    );
    expect(lines).not.toContain("data get entity");
    expect(lines).toContain('"type":"sin"');
    expect(lines).not.toContain("kill");
  });
});
