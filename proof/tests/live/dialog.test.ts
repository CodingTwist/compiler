// Dialogs of every type load on the real server; a bad dialog file is dropped or stops the boot.
import { beforeAll, expect, it } from "vitest";
import { Datapack, DialogDef, Item, click, text, v26_3 } from "@helix-mc/helix";
import { useServer, type Mc } from "../../src/live";

const dp = new Datapack("proof", v26_3);
const give = dp
  .public("dialog/give")
  .build((asCaller) => asCaller.self.inventory.give(Item.DIAMOND));
const notice = dp.dialog(
  "notice",
  DialogDef.of("notice", {
    title: "Notice",
    body: { type: "plain_message", contents: "Hi" },
  }),
);
const back = { label: "Back", action: click.dialog(notice) };
const dialogs = [
  notice,
  dp.dialog(
    "confirmation",
    DialogDef.of("confirmation", {
      title: "Sure?",
      yes: { label: "Yes", action: click.function(give) },
      no: back,
    }),
  ),
  dp.dialog(
    "multi_action",
    DialogDef.of("multi_action", {
      title: text("Items").bold(),
      body: [
        {
          type: "item",
          item: Item.DIAMOND.named("Gem"),
          description: { contents: "A gem" },
        },
      ],
      columns: 3,
      exitAction: back,
      actions: [
        {
          label: "Give",
          tooltip: text("Rare").color("aqua"),
          width: 100,
          action: click.function(give),
        },
        { label: "Site", action: click.url("https://example.com") },
      ],
    }),
  ),
  dp.dialog(
    "server_links",
    DialogDef.of("server_links", { title: "Links", exitAction: back }),
  ),
  dp.dialog(
    "dialog_list",
    DialogDef.of("dialog_list", {
      title: "All",
      dialogs: [notice],
      exitAction: back,
    }),
  ),
].map((dialog) => dialog.render());

let mc: Mc;
beforeAll(async () => void (mc = await useServer(dp)), 300_000);

it("loads every dialog", async () => {
  const missing: string[] = [];
  for (const id of dialogs)
    if (!(await mc.loaded("dialog", id))) missing.push(id);
  expect(missing).toEqual([]);
});
