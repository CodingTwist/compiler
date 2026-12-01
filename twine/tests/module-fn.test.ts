import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { buildDatapack, type Datapack, type FunctionContext } from "@helix-mc/helix";
import { Module } from "../src/core/module.decorator";
import { moduleFn } from "../src/core/module-fn";
import { DatapackFactory } from "../src/core/factory";

@Module({ name: "owner" })
class Owner {
  register(dp: Datapack) {
    bell(dp).build((ctx) => ctx.say("ding"));
    menu(dp).build((ctx) => ctx.say("menu"));
  }
}
const bell = moduleFn(Owner, "bell");
const menu = moduleFn(Owner, "menu", { public: true });

@Module({ name: "caller" })
class Caller {
  private dp!: Datapack;
  register(dp: Datapack) {
    this.dp = dp;
  }
  onLoad(ctx: FunctionContext) {
    ctx.call(bell(this.dp));
    ctx.call(menu(this.dp));
  }
}

@Module({ name: "root", imports: [Caller, Owner] })
class Root {}

const files = buildDatapack(
  DatapackFactory.create(Root as never, { name: "t" }),
);

describe("moduleFn", () => {
  it("names the function after its owner and shares it with callers", () => {
    const load = files.get("data/t/functions/load.mcfunction")!;
    expect(load).toContain("say ding"); // the private one-liner, inlined
    expect(load).toContain("function t:owner/menu");
    expect(files.get("data/t/functions/owner/menu.mcfunction")).toBe(
      "say menu",
    );
  });
});
