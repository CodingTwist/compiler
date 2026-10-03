import { describe, expect, it } from "vitest";
import { Component } from "../../values/component";
import { text } from "../../frontend/nodes/text";
import { Color } from "../../values/enums";
import { componentString } from "./text-json";

describe("Component", () => {
  it("renders a plain string as {text}", () => {
    expect(componentString(Component("hi"))).toBe('{"text":"hi"}');
  });

  it("renders a styled part", () => {
    expect(
      componentString(Component(text("hi").bold().color(Color.GOLD))),
    ).toBe('{"text":"hi","bold":true,"color":"gold"}');
  });
});
