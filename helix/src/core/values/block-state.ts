import { normalizeId } from "../../versions/registry";
import { ModelRef } from "./model";

/** One model in a blockstate file, with optional `x`/`y` rotation, `uvlock` and `weight`. */
export interface BlockStateVariant {
  /** The block model to render - a {@link ModelRef} (`dp.blockModel(...)`) or `<ns>:block/x`. */
  model: ModelRef | string;
  x?: number;
  y?: number;
  uvlock?: boolean;
  weight?: number;
}

function variantJson(variant: BlockStateVariant): Record<string, unknown> {
  return {
    model:
      variant.model instanceof ModelRef ? variant.model.render() : normalizeId(variant.model),
    ...(variant.x !== undefined ? { x: variant.x } : {}),
    ...(variant.y !== undefined ? { y: variant.y } : {}),
    ...(variant.uvlock ? { uvlock: true } : {}),
    ...(variant.weight !== undefined ? { weight: variant.weight } : {}),
  };
}

/** A variant value: one model, or a weighted list Minecraft picks randomly from. */
type VariantValue = BlockStateVariant | BlockStateVariant[];

function variantValueJson(value: VariantValue): unknown {
  return Array.isArray(value) ? value.map(variantJson) : variantJson(value);
}

/**
 * A resource pack blockstate: which models render each state of an existing block.
 * Registered with {@link Datapack.blockState}.
 *
 *   dp.blockState("note_block", BlockState.variants({
 *     "note=0": { model: myModel },      // repurpose an unused note pitch
 *   }));
 */
export class BlockState {
  private variantMap: Record<string, VariantValue> = {};
  private multipartList: unknown[] = [];
  private rawJson?: Record<string, unknown>;

  /** A `variants`-style file mapping state strings (`""`, `facing=north`) to models. */
  static variants(map: Record<string, VariantValue>): BlockState {
    const bs = new BlockState();
    bs.variantMap = { ...map };
    return bs;
  }

  /** Map a single blockstate string to a variant (repeatable). */
  variant(state: string, value: VariantValue): this {
    this.variantMap[state] = value;
    return this;
  }

  /** Add a `multipart` case verbatim (`{ when?, apply }`) - the flexible builder. */
  part(part: unknown): this {
    this.multipartList.push(part);
    return this;
  }

  /** Verbatim blockstate JSON escape hatch; wins over the typed fields. */
  raw(json: Record<string, unknown>): this {
    this.rawJson = json;
    return this;
  }

  /** The blockstate-file JSON. */
  toJson(): Record<string, unknown> {
    if (this.rawJson) return this.rawJson;
    if (this.multipartList.length) return { multipart: this.multipartList };
    const variants: Record<string, unknown> = {};
    for (const [state, value] of Object.entries(this.variantMap)) {
      variants[state] = variantValueJson(value);
    }
    return { variants };
  }
}
