import { Storage } from "../../../values/storage";
import { NbtPath } from "../../../values/nbt";
import type { FunctionContext } from "../../context";
import { emitInto } from "../item-slot";
import type { FieldView } from "./types";
import { fields, NbtView, type FieldCtor } from "./view";

/** Where `forEach` keeps the copy it walks. */
const EACH = new Storage("helix:each");

/**
 * A list in NBT whose elements are `E`.
 *
 *   game.players.forEach((c, p) => c.if(p.hp.missing(), () => p.hp.set(20)));
 */
export class ListView<E> extends NbtView {
  /** Element `i`; negative counts from the end. */
  override index(i: number): FieldView<E> {
    // A plain view, so `append(list.index(0))` adds one element, not every element of it.
    return fields(
      new NbtView(this.target, this.path.index(i)),
      this.constructor as FieldCtor,
    ) as unknown as FieldView<E>;
  }

  /**
   * Runs `body` once per element, first to last.
   *
   * Walks a copy, so `body` may change the list. Compiles to a `ctx.while`, so the command
   * chain limit caps how long a list it can walk in one tick.
   */
  forEach(body: (ctx: FunctionContext, el: FieldView<E>) => void): void {
    const c = emitInto(undefined, "ListView.forEach");
    const root = c.fn.root;
    const Ctor = this.constructor as new (
      ...a: ConstructorParameters<typeof NbtView>
    ) => ListView<E>;
    const copy = fields(
      new Ctor(
        { kind: "storage", locator: EACH },
        NbtPath("").child(`${root.name.replace(/\W/g, "_")}_${root.scratch++}`),
      ),
    );
    copy.set(this);
    const head = copy.index(0) as NbtView;
    c.while(head.exists(), (b) => {
      body(b, head as FieldView<E>);
      head.remove();
    });
  }
}
