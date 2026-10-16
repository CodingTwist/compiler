import { FunctionNode } from "../../ir/node";
import { PlayerGiveNode } from "../../commands/give";
import { Selector } from "./selector";
import { asItem, type ItemLike } from "../../values/item/like";

export class Player extends Selector {
  constructor(
    private fn: FunctionNode,
    public playerName: string,
  ) {
    super(playerName);
  }

  get selector(): string {
    return `@a[name=${this.name}]`;
  }

  giveItem(item: ItemLike, count = 1) {
    this.fn.push(new PlayerGiveNode(this.build(), { id: asItem(item), count }));
  }
}
