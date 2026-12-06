import { describe, expect, it } from "vitest";
import { data } from "./fixture.test-data.js";
import { here, root, rowsOf } from "./model.js";
import { press } from "./nav.js";

const keys = (given = data(6.6e6, { stretches: true })) => {
  const state = root();
  return {
    state,
    d: given,
    go: (...ks: string[]) => ks.map((key) => press(state, key, given, 10)),
  };
};

describe("profile TUI navigation", () => {
  it("backs out of a stretch and a function the way it came in", () => {
    const { state, go } = keys();
    go("a", "down", "return");
    expect(here(state)).toMatchObject({ tab: "functions", span: 1 });
    go("return");
    expect(here(state)).toMatchObject({ fn: "demo:tick", span: 1 });
    go("escape");
    expect(here(state).fn).toBeUndefined();
    expect(here(state)).toMatchObject({ tab: "functions", span: 1 });
    go("escape");
    expect(here(state)).toMatchObject({ tab: "activity", sel: 1 });
    go("tab");
    expect(here(state)).toMatchObject({ tab: "functions", span: "average" });
    go("escape", "escape");
    expect(state.stack).toHaveLength(1);
  });

  it("a goes back to the activity list from anywhere", () => {
    const { state, go } = keys();
    go("a", "down", "return", "return", "a");
    expect(state.stack).toEqual([
      { tab: "activity", span: "average", sel: 0, top: 0 },
    ]);
  });

  it("inside a function, a line that calls another carries the callee's time and goes into it", () => {
    const { state, d, go } = keys(data(6.6e6));
    go("return");
    const [call] = rowsOf(d, state);
    expect(call).toMatchObject({
      text: "function demo:trap/tick",
      drill: "demo:trap/tick",
      line: 1,
    });
    expect(call.ns).toBeCloseTo(6.7e4);
    expect(call.selfNs).toBeCloseTo(1e3);
    go("tab");
    expect(here(state).tab).toBe("functions"); // no tab switch inside a function
  });

  it("a stretch's rows are per its own ticks, and the worst tick is not divided", () => {
    const { state, d, go } = keys();
    go("a", "down", "return");
    expect(rowsOf(d, state)[0].ns).toBeCloseTo((6.6e6 + 1e5) / 60);
    go("w");
    expect(rowsOf(d, state)[0].ns).toBeCloseTo(6.7e6);
    expect(go("q")).toEqual(["quit"]);
  });
});
