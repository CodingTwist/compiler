// The item setters: name, model, enchantments, lore, components.
import { COMPONENTS, type ComponentValues } from "../schema/vanilla.generated";
import { resolveItems } from "../schema/resolve";
import { normalizeId } from "../../../versions/registry";
import { TellrawPart } from "../../frontend/nodes/tellraw_part";
import { FireworkValue } from "../firework";
import { ModelRef } from "../model";
import { CommandValue, LoweredValue } from "../value";
import { Nbt, NbtValue, type NbtInput } from "../nbt";
import type {
  DataComponentType,
  Enchantment,
  MobEffect,
} from "../resource.generated";
import type { BlockValue } from "../block";
import type { DAMAGE_TYPE_TAGS } from "../../../versions/data/ids";
import type { ItemState } from "./state";
import type { TextComponent } from "./state";
import type { ItemValue } from "./value";
import type { Consumable } from "./consumable";

/** A block id or `#tag`, normalized to its namespaced form (`#minecraft:stone_bricks`). */
function normalizeBlockRef(ref: string): string {
  return ref.startsWith("#")
    ? "#" + normalizeId(ref.slice(1))
    : normalizeId(ref);
}

/** `next` merged over `old` when both are compounds, else `next`. */
function mergeCompounds(old: unknown, next: NbtValue): NbtValue {
  if (!(old instanceof NbtValue) || !old.keys() || !next.keys()) return next;
  return Nbt({
    ...(old.value as Record<string, NbtInput>),
    ...(next.value as Record<string, NbtInput>),
  });
}

/** A potion's colour and effects, for {@link ItemBuilder.potionContents}. */
export interface PotionContents {
  /** `0xRRGGBB`. */
  readonly color?: number;
  /** Each `duration` is in ticks; `amplifier` 0 is level I. */
  readonly effects?: { id: MobEffect; amplifier?: number; duration?: number }[];
}

/** The setters of {@link ItemValue}; each returns the item for chaining. */
export class ItemBuilder extends LoweredValue {
  /** The item's settings, read by the IR when it renders the item. */
  readonly state: ItemState;

  constructor(id: string) {
    super();
    this.state = {
      id,
      enchantments: [],
      lore: [],
      canPlaceOn: [],
      hiddenTooltips: [],
      extraComponents: [],
      subPredicates: [],
      present: [],
      vanilla: [],
      removed: [],
    };
  }

  /** Stack size carried with the item (used by `give`; a count range for predicates). */
  count(count: number): this {
    this.state.count = count;
    return this;
  }

  /** `custom_name` / `display.Name`. Accepts a plain string or a styled {@link TextComponent}. */
  named(name: TextComponent): this {
    this.state.customName = name;
    return this;
  }

  /** `item_name`: the item's default name, which anvils can't rename and doesn't show in italics. */
  itemName(name: TextComponent): this {
    this.state.itemName = name;
    return this;
  }

  /**
   * Raw `custom_model_data` integer, for externally managed models. Prefer {@link model}.
   */
  modelData(value: number): this {
    this.state.customModelData = value;
    return this;
  }

  /**
   * Points the item at a model by ref or `<ns>:name`. Renders as `item_model` on 1.21.4+;
   * older versions need the ref's legacy `custom_model_data` number or it throws.
   */
  model(handle: ModelRef | string): this {
    this.state.itemModel = handle;
    return this;
  }

  /** Add an enchantment + level (repeatable). */
  enchant(enchantment: Enchantment, level: number): this {
    this.state.enchantments.push([enchantment, level]);
    return this;
  }

  /** Append lore lines (`lore` / `display.Lore`). Each line is a string or styled {@link TextComponent}. */
  lore(...lines: TextComponent[]): this {
    this.state.lore.push(...lines);
    return this;
  }

  /** Replace all lore lines, e.g. on a copy that shouldn't keep the original's. */
  replaceLore(...lines: TextComponent[]): this {
    this.state.lore.splice(0, Infinity, ...lines);
    return this;
  }

  /** Remove components, e.g. ones a `set_components` shouldn't overwrite on a player's stack. */
  without(...components: DataComponentType[]): this {
    const state = this.state;
    for (const component of components) {
      const id = component.render().replace(/^minecraft:/, "");
      if (id === "custom_name") state.customName = undefined;
      else if (id === "item_name") state.itemName = undefined;
      else if (id === "custom_model_data") state.customModelData = undefined;
      else if (id === "item_model") state.itemModel = undefined;
      else if (id === "enchantments") state.enchantments = [];
      else if (id === "lore") state.lore = [];
      else if (id === "can_place_on") state.canPlaceOn = [];
      else if (id === "tooltip_display") {
        state.hiddenTooltips = [];
        state.hideWholeTooltip = undefined;
      }
      else if (id === "container") state.container = undefined;
      else if (id === "written_book_content") state.writtenBook = undefined;
      else if (id === "consumable") state.consumable = undefined;
      state.extraComponents = state.extraComponents.filter((extra) => extra.name !== id);
      state.vanilla = state.vanilla.filter((entry) => entry.id !== id);
    }
    return this;
  }

  /**
   * Drops components from the stack it lands on, as `!minecraft:x`, e.g. a glint override
   * set earlier. Only for stacks it writes (give, `set_components`), not predicates.
   */
  remove(...components: DataComponentType[]): this {
    this.without(...components);
    this.state.removed.push(...components.map((component) => normalizeId(component.render())));
    return this;
  }

  /**
   * Blocks this item can be placed on in adventure mode, e.g. `Block.STONE` or
   * `Block.tag(BLOCK_TAGS.STONE_BRICKS)`.
   *
   * Renders as the `can_place_on` component on 1.20.5+, `CanPlaceOn` NBT before.
   */
  canPlaceOn(...blocks: (BlockValue | string)[]): this {
    this.state.canPlaceOn.push(
      ...blocks.map((block) =>
        typeof block === "string" ? normalizeBlockRef(block) : block.baseId(),
      ),
    );
    return this;
  }

  /**
   * `minecraft:custom_data`: pack-owned data on the stack. Merges into what's there.
   *
   * Matches exactly in item predicates; use `.subPredicate("custom_data", ...)` for a
   * partial match, or {@link matchByData}.
   */
  customData(value: NbtInput): this {
    const old = this.state.extraComponents.find(
      (component) => component.name === "custom_data",
    )?.value;
    const nbt = mergeCompounds(old, Nbt(value));
    // JSON as its SNBT text, which keeps number types: a JSON `2` reads as `2b` and never
    // matches the item's `2`.
    return this.raw("custom_data", nbt, {
      key: "minecraft:custom_data",
      json: nbt,
    });
  }

  /**
   * Item predicates for this item test only its id and `custom_data`, so a renamed or edited
   * stack still matches.
   */
  matchByData(): this {
    this.state.matchByData = true;
    return this;
  }

  /** `minecraft:potion_contents` with a custom colour and effects, as on a tipped arrow or potion. */
  potionContents(spec: PotionContents): this {
    const json = {
      ...(spec.color !== undefined && { custom_color: spec.color }),
      ...(spec.effects && {
        custom_effects: spec.effects.map((effect) => ({ ...effect, id: effect.id.render() })),
      }),
    };
    return this.raw("potion_contents", Nbt(json), {
      key: "minecraft:potion_contents",
      json,
    });
  }

  /** `minecraft:container`: what a placed chest, barrel or shulker box holds, by slot. */
  container(slots: Record<number, ItemValue>): this {
    this.state.container = Object.entries(slots).map(([slot, item]) => [Number(slot), item]);
    return this;
  }

  /**
   * `minecraft:consumable` (1.21.2+): makes the item usable, which fires `Trigger.usingItem`
   * every tick it's held in use. A huge `consumeSeconds` with `ItemUseAnimation.NONE` gives a
   * right-click item that's never eaten.
   */
  consumable(spec: Consumable): this {
    this.state.consumable = spec;
    return this;
  }

  /** `minecraft:max_stack_size`: how many fit in one slot (1-99). */
  maxStackSize(size: number): this {
    return this.raw("max_stack_size", String(size), {
      key: "minecraft:max_stack_size",
      json: size,
    });
  }

  /**
   * `minecraft:damage_resistant`: damage types the dropped item survives, as a damage-type
   * tag, e.g. `DAMAGE_TYPE_TAGS.IS_FIRE`. The `#` is optional.
   */
  damageResistant(
    types:
      | (typeof DAMAGE_TYPE_TAGS)[keyof typeof DAMAGE_TYPE_TAGS]
      | (string & {}),
  ): this {
    const tag = normalizeBlockRef(types.startsWith("#") ? types : `#${types}`);
    return this.raw("damage_resistant", Nbt({ types: tag }), {
      key: "minecraft:damage_resistant",
      json: { types: tag },
    });
  }

  /**
   * Hides these components' lines from the tooltip (`tooltip_display`, 1.21.5+), e.g.
   * `DataComponentType.ENCHANTMENTS`; with none, hides the whole tooltip. Throws on older
   * versions.
   */
  hideTooltip(...components: (DataComponentType | string)[]): this {
    if (components.length === 0) this.state.hideWholeTooltip = true;
    this.state.hiddenTooltips.push(
      ...components.map((component) =>
        typeof component === "string" ? normalizeId(component) : component.render(),
      ),
    );
    return this;
  }

  /**
   * `minecraft:written_book_content`: title, author and pages.
   *
   * Each page is a string, a styled span, or an array of spans, rendered in the version's page
   * form. `generation` is 0 (original) to 3 (tattered). Throws before 1.20.5.
   */
  writtenBook(
    title: string,
    author: string,
    pages: (TellrawPart | string | TellrawPart[])[],
    generation?: 0 | 1 | 2 | 3,
  ): this {
    this.state.writtenBook = { title, author, pages, generation };
    return this;
  }

  /**
   * `minecraft:charged_projectiles`: what a crossbow is loaded with, which also makes it
   * render loaded.
   */
  chargedProjectiles(...items: ItemValue[]): this {
    this.state.extraComponents.push({ name: "charged_projectiles", value: items });
    return this;
  }

  /** The `minecraft:fireworks` component - see {@link Firework}. */
  firework(value: FireworkValue): this {
    return this.raw("fireworks", value);
  }

  /**
   * Sets any vanilla component, typed from vanilla-mcdoc: `Item.STICK.set("max_damage", 5)`.
   * Keys are camelCase; changed forms are written per version, and a component the target
   * lacks throws. Setting one again replaces it.
   */
  set<K extends keyof ComponentValues>(
    id: K | `minecraft:${K}`,
    value: ComponentValues[K],
  ): this {
    const bare = id.replace(/^minecraft:/, "");
    if (!(bare in COMPONENTS)) throw new Error(`no vanilla component ${id}`);
    this.state.vanilla = this.state.vanilla.filter((component) => component.id !== bare);
    this.state.vanilla.push({ id: bare, value: resolveItems(value) });
    return this;
  }

  /**
   * Stores a component the shortcuts above have already rendered.
   *
   * Private so authors use `.set`, which renders per version; `key`/`json` make it match in
   * predicates.
   */
  private raw(
    name: string,
    stackValue: string | CommandValue | LoweredValue,
    predicate?: { key: string; json: unknown },
  ): this {
    // A stack holds each component once, so setting one again replaces it.
    this.state.extraComponents = this.state.extraComponents.filter(
      (component) => component.name !== name,
    );
    this.state.extraComponents.push({
      name,
      value: stackValue,
      key: predicate?.key,
      json: predicate?.json,
    });
    return this;
  }

  /**
   * An item sub-predicate: asks about a component instead of matching it exactly.
   *
   *   Item.DIAMOND_SWORD.subPredicate("enchantments", [{}])   // any enchantment
   *   Item.DIAMOND_SWORD.subPredicate("damage", { durability: { min: 1 } })
   *
   * Predicate-only; ignored when rendering a stack. For "absent", wrap in
   * `Predicate.not(...)`.
   * Throws before 1.20.5.
   */
  subPredicate(type: string, json: unknown): this {
    this.state.subPredicates.push({ type: normalizeId(type), json });
    return this;
  }

  /**
   * Predicate-only: the item has the `type` component at all, whatever its value (`id[type]`).
   * Command item predicates only; JSON predicates can't say it. Throws before 1.20.5.
   */
  hasComponent(type: DataComponentType): this {
    this.state.present.push(type.render());
    return this;
  }

  /** Predicate-only: the item has `enchantment` at any level. */
  hasEnchantment(enchantment: Enchantment): this {
    return this.subPredicate("enchantments", [
      { enchantments: enchantment.render() },
    ]);
  }
}
