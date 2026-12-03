import { describe, it, expect } from "vitest";
import { Datapack } from "../ir/datapack";
import { v1_20_1 } from "../../versions/profiles";
import { v1_21_4 } from "../../versions/profiles";

// `random` needs 1.20.3+, so building it for an older target throws.
describe("capability gating", () => {
  const build = (version: typeof v1_21_4) => {
    const dp = new Datapack("p", version);
    dp.public("f").build((asCaller) => asCaller.emit(asCaller.random(1, 6)));
    return () => dp.report();
  };

  it("rejects ctx.random() on a version without the command (1.20.1)", () => {
    expect(build(v1_20_1)).toThrow(
      /The command "random" isn't supported until Minecraft 1\.20\.4/,
    );
  });

  it("allows ctx.random() on a version that has it (1.21.4)", () => {
    expect(build(v1_21_4)).not.toThrow();
  });
});
