// Draws and clears the HUD in the helix simulator.
import { describe, expect, it } from "vitest";
import {
  Component,
  Datapack,
  Selector,
  Sim,
  buildDatapack,
  v26_3,
} from "@helix-mc/helix";
import { hud } from ".";

describe("hud", () => {
  it("shows a meter for one tick and keeps a message up for its ticks", () => {
    const dp = new Datapack("test", v26_3);
    const h = hud(dp);
    expect(hud(dp)).toBe(h);
    const fuel = h.meter("fuel", { texture: "test:font/fuel.png" });
    const value = dp.objective("value");
    dp.public("show").build((ctx) => {
      value.score(ctx.self).set(50);
      fuel.fill(ctx, value.score(ctx.self), 100);
    });
    dp.public("say").build((ctx) =>
      h.flash(ctx, Selector.self(), Component("hi"), 2),
    );
    const files = buildDatapack(dp);
    const sim = new Sim(files);
    sim.load();
    const p = sim.summon("minecraft:player", [0, 70, 0]);
    sim.run("function test:show", { self: p });
    expect(sim.score(p.uuid, "hud.fuel")).toBe(5);
    expect(p.tags.has("hud.on")).toBe(true);
    sim.tick();
    expect(sim.score(p.uuid, "hud.fuel")).toBe(0);
    expect(p.tags.has("hud.on")).toBe(false);

    sim.run("function test:say", { self: p });
    sim.tick();
    expect(p.tags.has("hud.on")).toBe(true);
    sim.tick();
    expect(sim.score(p.uuid, "hud.msg_t")).toBe(0);
    sim.tick();
    expect(p.tags.has("hud.on")).toBe(false);
    expect(sim.errors).toEqual([]);
  });
});
