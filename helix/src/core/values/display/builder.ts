// The display-group setters: members, hitbox, light, timing, name and position.
import { BlockValue } from "../block";
import type { ItemDisplayFields } from "../entities.generated";
import { Pos } from "../pos";
import { addVec3 } from "../transform-math";
import type {
  DisplayChild,
  DisplayContent,
  DisplayState,
  Transform,
  Vec3,
} from "./types";
import { asItem, type ItemLike } from "../item/like";

/** The setters and geometry of {@link DisplayValue}; each setter returns the group for chaining. */
export class DisplayBuilder {
  readonly children: DisplayChild[] = [];
  protected readonly state: DisplayState = {
    pivot: [0, 0, 0],
    offset: [0, 0, 0],
    pos: "~ ~ ~",
  };

  constructor(
    protected content: DisplayContent,
    private readonly rootTransform: Transform = {},
  ) {}

  /** Replace the root member with a block. */
  setBlock(block: BlockValue): this {
    this.content = { kind: "block", block };
    return this;
  }

  /** Replace the root member with an item. */
  setItem(item: ItemLike, context?: ItemDisplayFields["itemDisplay"]): this {
    this.content = { kind: "item", item: asItem(item), context };
    return this;
  }

  /** Append a child block display at the given transform. */
  add(block: BlockValue, transform: Transform = {}): this {
    this.children.push({ content: { kind: "block", block }, transform });
    return this;
  }

  /** Adds an item display child. One custom-model item replaces many block members. */
  addItem(
    item: ItemLike,
    transform: Transform = {},
    context?: ItemDisplayFields["itemDisplay"],
  ): this {
    this.children.push({
      content: { kind: "item", item: asItem(item), context },
      transform,
    });
    return this;
  }

  /**
   * Default interpolation ticks for transform changes, so plain `data merge` updates move
   * smoothly.
   */
  interpolation(ticks: number): this {
    this.state.interpolation = ticks;
    return this;
  }

  /**
   * Ticks to glide when teleported. Separate from {@link interpolation}; matters for rigs
   * moved by `tp`.
   */
  teleportDuration(ticks: number): this {
    this.state.teleportDuration = ticks;
    return this;
  }

  /**
   * Fixes the light level (0-15) so displays match nearby blocks instead of rendering dark.
   * `sky` defaults to `block`. Applies to every member.
   */
  brightness(block: number, sky: number = block): this {
    this.state.brightness = { block, sky };
    return this;
  }

  /**
   * Shifts every member by `vec`, e.g. to cancel a vehicle's mount point height. The hitbox
   * doesn't move.
   */
  offset(vec: Vec3): this {
    this.state.offset = vec;
    return this;
  }

  /** The shift {@link offset} applied - what {@link members} already carries. */
  getOffset(): Vec3 {
    return this.state.offset;
  }

  /** Set the local-space pivot the group rotates about (default origin). */
  pivot(vec: Vec3): this {
    this.state.pivot = vec;
    return this;
  }

  getPivot(): Vec3 {
    return this.state.pivot;
  }

  /**
   * Tags every member `<name>` and `<name>_<i>` (root is 0). Required before summoning,
   * killing or animating.
   */
  named(name: string): this {
    this.state.name = name;
    return this;
  }

  /** The display's name/tag; throws if {@link named} was never called. */
  getName(): string {
    if (this.state.name === undefined) {
      throw new Error(
        "Display has no name - call .named(...) before summoning/animating it.",
      );
    }
    return this.state.name;
  }

  /** Set the position this display is summoned at. */
  at(pos: Pos | string): this {
    this.state.pos = pos;
    return this;
  }

  getPos(): Pos | string {
    return this.state.pos;
  }

  /** Members in order, root first. The hitbox isn't included, since it has no transform. */
  members(): DisplayChild[] {
    const all = [
      { content: this.content, transform: this.rootTransform },
      ...this.children,
    ];
    if (this.state.offset.every((value) => value === 0)) return all;
    return all.map((member) => ({
      ...member,
      transform: {
        ...member.transform,
        translation: addVec3(
          member.transform.translation ?? [0, 0, 0],
          this.state.offset,
        ),
      },
    }));
  }
}
