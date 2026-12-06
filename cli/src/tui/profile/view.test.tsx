import { render } from "ink-testing-library";
import { describe, expect, it } from "vitest";
import { ProfileView } from "./view.js";
import { data } from "./fixture.test-data.js";
import { root } from "./model.js";

const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("profile view", () => {
  it("lists functions per tick with the change since the previous dump", () => {
    const { lastFrame } = render(
      <ProfileView
        data={{ now: data(6.6e6), prev: data(8.6e6) }}
        status="profile-1.json"
        state={root()}
        onEffect={() => {}}
      />,
    );
    const line = lastFrame()!
      .split("\n")
      .find((row) => row.includes("▸ tick"))!;
    expect(line.startsWith(">")).toBe(true);
    expect(line).toContain("   0.067"); // (6.6 + 0.1) ms over 100 ticks
    expect(line).toContain("-0.020");
  });

  it("shows the stretch you are in and Esc to leave it", async () => {
    const { lastFrame, stdin } = render(
      <ProfileView
        data={{ now: data(6.6e6, { stretches: true }) }}
        status=""
        state={root()}
        onEffect={() => {}}
      />,
    );
    stdin.write("a");
    await tick();
    expect(lastFrame()).toMatch(/1\.000 +9\.000 .*Sam: crossbow, using/);
    stdin.write("\x1b[B");
    await tick();
    stdin.write("\r");
    await tick();
    expect(lastFrame()).toContain(
      "activity › ticks 40–99 Sam: crossbow, using",
    );
    expect(lastFrame()).toContain("esc back");
  });
});
