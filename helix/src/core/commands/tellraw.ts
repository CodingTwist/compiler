/* eslint-disable prefer-const */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { CodegenContext, CommandHandler } from "../ir/commandhandler";

import { ASTNode } from "../ir/node";
import { SelectorNode } from "./selector";
import { TellrawText } from "../frontend/nodes/tellraw_text";
import { ClickEvent } from "../frontend/nodes/click";
import { HoverEvent } from "../frontend/nodes/hover";
import { Text } from "../frontend/nodes/text";
import { Score } from "../frontend/nodes/score";
import { NbtRef } from "../frontend/nodes/nbt_ref";
import { SelectorText } from "../frontend/nodes/selector_text";
import { TellrawPart } from "../frontend/nodes/tellraw_part";
import { generateSingleNode } from "../ir/generate";
import { buildCommand } from "../ir/command-builder";
import { textJson } from "../ir/lower/text-json";
import { commandLine, Effect } from "../ir/line-info";

/** A `tellraw`; built by {@link Selector.sendMessage}. */
export class TellrawNode extends ASTNode {
  type = "tellraw";
  constructor(
    public target: SelectorNode,
    public message: TellrawText,
  ) {
    super();
  }
}

/** A single tellraw piece: raw string sugar or a built part. */
export type TellrawItem = string | TellrawPart;

/** Anything `tellraw` accepts: a string, one part, a TellrawText, or a list of these. */
export type TellrawContent = TellrawItem | TellrawText | TellrawItem[];

const toPart = (item: TellrawItem): TellrawPart =>
  typeof item === "string" ? new Text(item) : item;

/** Normalises any {@link TellrawContent} to one TellrawText. */
export function toTellrawText(content: TellrawContent): TellrawText {
  if (content instanceof TellrawText) return content;
  if (Array.isArray(content)) return new TellrawText(content.map(toPart));
  return new TellrawText([toPart(content)]);
}

export class TellrawCommand extends CommandHandler<TellrawNode> {
  readonly type: TellrawNode["type"] = "tellraw";

  generate(node: TellrawNode, codegen: CodegenContext): void {
    let target = generateSingleNode(node.target, codegen.datapack, codegen.dispatcher);

    const parts = node.message.parts.map((part) =>
      this.generatePart(part, codegen),
    );
    const payload = parts.length === 1 ? parts[0] : parts;
    codegen.emit(
      buildCommand(codegen.version, ["tellraw"], {
        targets: target,
        message: JSON.stringify(payload),
      }),
      commandLine(Effect.NONE),
    );
  }

  private generatePart(part: TellrawPart, codegen: CodegenContext): any {
    return textJson(part, codegen);
  }
}
