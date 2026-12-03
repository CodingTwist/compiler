import { describe, it, expect } from "vitest";
import { Datapack } from "../ir/datapack";
import { buildDatapack } from "../codegen/codegen";
import { v1_21_4 } from "../../versions/profiles";
import { Time } from "../values";

describe("dp.after", () => {
  it("schedules an auto-named body instead of making the author name one", () => {
    const dp = new Datapack("mypack", v1_21_4);
    dp.tick((asServer) => {
      dp.after(asServer, Time.seconds(3), (asServerLater) => asServerLater.say("done"));
    });

    const files = buildDatapack(dp);
    expect(files.get("data/mypack/function/tick.mcfunction")).toBe(
      "schedule function mypack:zzzprivate/tick/after_0 3s",
    );
    expect(
      files.get("data/mypack/function/zzzprivate/tick/after_0.mcfunction"),
    ).toBe("say done");
  });

  it("appends rather than replaces when asked", () => {
    const dp = new Datapack("mypack", v1_21_4);
    dp.tick((asServer) => {
      dp.after(asServer, Time(20), (asServerLater) => asServerLater.say("later"), true);
    });
    expect(buildDatapack(dp).get("data/mypack/function/tick.mcfunction")).toBe(
      "schedule function mypack:zzzprivate/tick/after_0 20 append",
    );
  });

  it("schedule takes a function ref, rendered as its id", () => {
    const dp = new Datapack("mypack", v1_21_4);
    const next = dp
      .group("door")
      .createFunction("next")
      .build((asCaller) => asCaller.say("hi"));
    dp.tick((asServer) => asServer.schedule().function_(next, Time(1)));
    expect(buildDatapack(dp).get("data/mypack/function/tick.mcfunction")).toBe(
      "schedule function mypack:zzzprivate/door/next 1",
    );
  });

  it("schedules an existing function as-is", () => {
    const dp = new Datapack("mypack", v1_21_4);
    const next = dp
      .group("door")
      .createFunction("next")
      .build((asCaller) => asCaller.say("hi"));
    dp.tick((asServer) => dp.after(asServer, Time(5), next));
    const files = buildDatapack(dp);
    expect(files.get("data/mypack/function/tick.mcfunction")).toBe(
      "schedule function mypack:zzzprivate/door/next 5",
    );
    expect(
      files.has("data/mypack/function/zzzprivate/tick/after_0.mcfunction"),
    ).toBe(false);
  });
});
