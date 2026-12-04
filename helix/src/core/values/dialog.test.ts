import { describe, expect, it } from "vitest";
import { Datapack } from "../ir/datapack";
import { buildDatapack } from "../codegen/codegen";
import { v1_21_4, v26_3 } from "../../versions/profiles";
import { click } from "../frontend/nodes/click";
import { text } from "../frontend/nodes/text";
import { DialogDef } from "./dialog";
import { Item } from "./item";

describe("dialogs", () => {
  it("sends a dialog's inputs to a macro", () => {
    const dp = new Datapack("t", v26_3);
    const say = dp.macro("say", (asMacro, args: { text: string }) => asMacro.say(args.text), { public: true });
    dp.dialog(
      "chat",
      DialogDef.of("notice", {
        title: "Chat",
        inputs: [{ type: "text", key: "text", label: "Say" }],
        action: { label: "Send", action: click.macro(say) },
      }),
    );
    const json = JSON.parse(buildDatapack(dp).get("data/t/dialog/chat.json")!);
    expect(json.action.action).toEqual({ type: "dynamic/run_command", template: 'function t:say {text:"$(text)"}' });
  });

  it("writes a multi_action dialog whose buttons run functions and open dialogs", () => {
    const dp = new Datapack("t", v26_3);
    const give = dp.public("give").build((asCaller) => asCaller.say("hi"));
    const home = dp.dialog("home", DialogDef.of("notice", { title: "Home" }));
    const page = dp.dialog(
      "page",
      DialogDef.of("multi_action", {
        title: text("Items"),
        body: { type: "item", item: Item.DIAMOND },
        columns: 3,
        actions: [
          { label: "Give", tooltip: "Gives it", action: click.function(give) },
        ],
        exitAction: { label: "Back", action: click.dialog(home) },
      }),
    );
    expect(page.render()).toBe("t:page");
    const json = JSON.parse(buildDatapack(dp).get("data/t/dialog/page.json")!);
    expect(json).toMatchObject({
      type: "minecraft:multi_action",
      title: { text: "Items" },
      body: { type: "item", item: { id: "minecraft:diamond" } },
      columns: 3,
      actions: [
        {
          label: { text: "Give" },
          tooltip: { text: "Gives it" },
          action: { type: "run_command", command: "function t:give" },
        },
      ],
      exit_action: {
        label: { text: "Back" },
        action: { type: "show_dialog", dialog: "t:home" },
      },
    });
  });

  it("throws before 1.21.6", () => {
    const dp = new Datapack("t", v1_21_4);
    dp.dialog("home", DialogDef.of("notice", { title: "Home" }));
    expect(() => buildDatapack(dp)).toThrow(/1\.21\.6/);
  });
});
