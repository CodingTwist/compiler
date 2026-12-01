// A vanilla dialog screen, registered with `dp.dialog` and shown with `ctx.dialog().show`.
import { resolveItems } from "./schema/resolve";
import { DIALOGS, type DialogArgs } from "./schema/vanilla.generated";

/**
 * A dialog screen of any vanilla type, typed from vanilla-mcdoc. Keys are camelCase. 1.21.6+.
 *
 *   dp.dialog("menu", DialogDef.of("multi_action", {
 *     title: "Menu",
 *     actions: [{ label: "Heal", action: click.function(heal) }],
 *   }))
 */
export class DialogDef {
  private constructor(
    readonly type: keyof DialogArgs,
    readonly args: object,
  ) {}

  static of<K extends keyof DialogArgs>(
    type: K | `minecraft:${K}`,
    args: DialogArgs[K],
  ): DialogDef {
    const bare = type.replace(/^minecraft:/, "") as K;
    if (!(bare in DIALOGS)) throw new Error(`no vanilla dialog type ${type}`);
    return new DialogDef(bare, resolveItems(args));
  }
}
