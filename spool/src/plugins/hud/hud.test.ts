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
    const screen = hud(dp);
    expect(hud(dp)).toBe(screen);
    const fuel = screen.meter("fuel", { texture: "test:font/fuel.png" });
    const value = dp.objective("value");
    dp.public("show").build((asPlayer) => {
      value.score(asPlayer.self).set(50);
      fuel.fill(asPlayer, value.score(asPlayer.self), 100);
    });
    dp.public("say").build((asPlayer) =>
      screen.flash(asPlayer, Selector.self(), Component("hi"), 2),
    );
    const files = buildDatapack(dp);
    const sim = new Sim(files);
    sim.load();
    const player = sim.summon("minecraft:player", [0, 70, 0]);
    sim.run("function test:show", { self: player });
    expect(sim.score(player.uuid, "hud.fuel")).toBe(5);
    expect(player.tags.has("hud.on")).toBe(true);
    sim.tick();
    expect(sim.score(player.uuid, "hud.fuel")).toBe(0);
    expect(player.tags.has("hud.on")).toBe(false);

    sim.run("function test:say", { self: player });
    sim.tick();
    expect(player.tags.has("hud.on")).toBe(true);
    sim.tick();
    expect(sim.score(player.uuid, "hud.msg_t")).toBe(0);
    sim.tick();
    expect(player.tags.has("hud.on")).toBe(false);
    expect(sim.errors).toEqual([]);
  });

  it("keeps a meter up while a message is", () => {
    const dp = new Datapack("test", v26_3);
    const screen = hud(dp);
    const fuel = screen.meter("fuel", { texture: "test:font/fuel.png" });
    const value = dp.objective("value");
    dp.public("show").build((asPlayer) => {
      value.score(asPlayer.self).set(50);
      fuel.fill(asPlayer, value.score(asPlayer.self), 100);
      screen.flash(asPlayer, Selector.self(), Component("hi"), 2);
    });
    const sim = new Sim(buildDatapack(dp));
    sim.load();
    const player = sim.summon("minecraft:player", [0, 70, 0]);
    sim.run("function test:show", { self: player });
    sim.tick();
    expect(sim.score(player.uuid, "hud.fuel")).toBe(5);
    sim.tick();
    expect(sim.score(player.uuid, "hud.fuel")).toBe(5);
    sim.tick();
    expect(sim.score(player.uuid, "hud.fuel")).toBe(0);
    expect(sim.errors).toEqual([]);
  });
});
