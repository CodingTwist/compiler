import { describe, it, expect } from "vitest";
import { definePack } from "./config";
import { v1_20_4, v26_3_rc_2 } from "../versions/profiles";

describe("definePack", () => {
  it("leaves a shared body alone, so each version keeps its own", () => {
    const body = () => {};
    const old = definePack({ version: v1_20_4 }, body);
    const now = definePack({ version: v26_3_rc_2 }, body);
    expect([old.version, now.version, "version" in body]).toEqual([
      v1_20_4,
      v26_3_rc_2,
      false,
    ]);
  });
});
