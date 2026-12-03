import { describe, it, expect } from "vitest";
import {
  Attribute,
  AttributeModifier,
  Datapack,
  Id,
  Selector,
} from "../../../index";
import { v26_2 } from "../../../versions/profiles";
import { buildDatapack } from "../../codegen/codegen";

/** The rendered body of one function built with `body`. */
function build(
  body: Parameters<ReturnType<Datapack["createFunction"]>["build"]>[0],
): string {
  const dp = new Datapack("t", v26_2);
  dp.public("f").build(body);
  return buildDatapack(dp).get("data/t/function/f.mcfunction")!.trim();
}

const speed = () => Selector.self().attribute(Attribute.MOVEMENT_SPEED);
const PREFIX = "attribute @s minecraft:movement_speed";

describe("attribute", () => {
  it("apply removes the modifier before adding it", () => {
    expect(
      build(
        () =>
          void speed().apply(
            AttributeModifier.multiplyBase(Id("t:speed"), 0.2),
          ),
      ),
    ).toBe(
      `${PREFIX} modifier remove t:speed\n${PREFIX} modifier add t:speed 0.2 add_multiplied_base`,
    );
  });

  it("scale turns a multiplier into an add_multiplied_base amount", () => {
    expect(AttributeModifier.scale(Id("t:s"), 0.85).amount).toBe(-0.15);
    expect(
      build(() => void speed().add(AttributeModifier.scale(Id("t:s"), 1.2))),
    ).toBe(`${PREFIX} modifier add t:s 0.2 add_multiplied_base`);
  });

  it("renders each operation and the base and get verbs", () => {
    expect(
      build(() => {
        speed()
          .add(AttributeModifier.add(Id("t:a"), 1))
          .add(AttributeModifier.multiplyTotal(Id("t:b"), 0.5))
          .remove(Id("t:a"))
          .getModifier(Id("t:b"), 100)
          .setBase(0.3)
          .resetBase()
          .getBase()
          .get(10);
      }),
    ).toBe(
      [
        `${PREFIX} modifier add t:a 1 add_value`,
        `${PREFIX} modifier add t:b 0.5 add_multiplied_total`,
        `${PREFIX} modifier remove t:a`,
        `${PREFIX} modifier value get t:b 100`,
        `${PREFIX} base set 0.3`,
        `${PREFIX} base reset`,
        `${PREFIX} base get`,
        `${PREFIX} get 10`,
      ].join("\n"),
    );
  });

  it("throws outside a builder", () => {
    expect(() => speed().resetBase()).toThrow(/no active function context/);
  });
});
