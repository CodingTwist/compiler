import { NbtPath } from "../../values/nbt/path";
import { Storage } from "../../values/storage";
import { describe, expect, it } from "vitest";
import { Component } from "../../values/component";
import { text } from "../../frontend/nodes/text";
import { Color } from "../../values/enums";
import { componentString } from "./text-json";
import { click, Datapack, Dialog, Id, Selector } from "../../../index";
import { buildDatapack } from "../../codegen/codegen";
import { v1_20_4, v26_3 } from "../../../versions/profiles";

describe("Component", () => {
  it("renders a plain string as {text}", () => {
    expect(componentString(Component("hi"))).toBe('{"text":"hi"}');
  });

  it("renders a styled part", () => {
    expect(
      componentString(Component(text("hi").bold().color(Color.GOLD))),
    ).toBe('{"text":"hi","bold":true,"color":"gold"}');
  });

  it("renders a shadow colour as a signed ARGB int", () => {
    expect(componentString(Component(text("hi").shadowColor(0xff000000)))).toBe(
      '{"text":"hi","shadow_color":-16777216}',
    );
  });

  it("rejects a shadow colour before 1.21.4", () => {
    expect(() =>
      componentString(Component(text("hi").shadowColor(0)), {
        version: v1_20_4,
      }),
    ).toThrow(/1.21.4/);
  });
});

describe("nbt components", () => {
  it("joins a list, parsed as text, with the given separator", () => {
    const dp = new Datapack("t", v26_3);
    dp.public("f").build((asCaller) =>
      Selector.allPlayers().sendMessage(
        asCaller
          .storage(new Storage("t:out"))
          .atPath(NbtPath("story[]"))
          .interpret()
          .separator(text("")),
      ),
    );
    buildDatapack(dp);
    expect(dp.files.get("f")).toBe(
      'tellraw @a {"nbt":"story[]","storage":"t:out","interpret":true,"separator":{"text":""}}',
    );
  });
});

describe("click events", () => {
  it("opens a dialog on 1.21.6+", () => {
    const dp = new Datapack("t", v26_3);
    dp.public("f").build(() =>
      Selector.allPlayers().sendMessage(
        text("[Reply]").onClick(click.dialog(Dialog("t:chat"))),
      ),
    );
    buildDatapack(dp);
    expect(dp.files.get("f")).toBe(
      'tellraw @a {"text":"[Reply]","click_event":{"action":"show_dialog","dialog":"t:chat"}}',
    );
  });
});
