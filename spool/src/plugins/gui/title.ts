import { Color, text } from "@helix-mc/helix";
import type { Datapack, TellrawPart } from "@helix-mc/helix";
import type { Layout } from "./layout";
import type { SocketSlot } from "./types";

/** The menu's title, drawn 8px in from its left edge. */
const TITLE_X = 8;
/** A 176-wide background glyph advances its width plus one. */
const BACKGROUND_ADVANCE = 177;
/** A 16px item glyph advances its width plus one. */
const GHOST_ADVANCE = 17;
const FONT = "spool_gui";

interface Font {
  readonly id: string;
  /** Bitmap providers by `<file>@<ascent>`, each drawing one char. */
  readonly bitmaps: Map<
    string,
    {
      type: "bitmap";
      file: string;
      ascent: number;
      height: number;
      chars: [string];
    }
  >;
  /** Space chars by advance. */
  readonly spaces: Map<number, string>;
  next: number;
}

const fonts = new WeakMap<Datapack, Font>();

function font(dp: Datapack): Font {
  let atlas = fonts.get(dp.root);
  if (!atlas)
    fonts.set(
      dp.root,
      (atlas = {
        id: `${dp.root.name}:${FONT}`,
        bitmaps: new Map(),
        spaces: new Map(),
        next: 0xe000,
      }),
    );
  return atlas;
}

const nextChar = (atlas: Font) => String.fromCharCode(atlas.next++);

function bitmap(atlas: Font, file: string, ascent: number, height: number): string {
  const key = `${file}@${ascent}`;
  let provider = atlas.bitmaps.get(key);
  if (!provider)
    atlas.bitmaps.set(
      key,
      (provider = { type: "bitmap", file, ascent, height, chars: [nextChar(atlas)] }),
    );
  return provider.chars[0];
}

function space(atlas: Font, advance: number): string {
  if (advance === 0) return "";
  let char = atlas.spaces.get(advance);
  if (!char) atlas.spaces.set(advance, (char = nextChar(atlas)));
  return char;
}

/** Where a socket's ghost comes from in the vanilla jar, or undefined for none. */
export function ghostSource(
  slot: SocketSlot,
): { item: string } | { texture: string } | undefined {
  if (slot.ghost === false) return undefined;
  if (slot.ghost !== undefined) return { texture: slot.ghost };
  const item = slot.accepts.modelId() ?? slot.accepts.baseId();
  return item.startsWith("#") || item === "*" ? undefined : { item };
}

/** Bakes a faded copy of the ghost into the pack, returning its font `file`. */
function ghostFile(
  dp: Datapack,
  from: { item: string } | { texture: string },
  opacity: number,
): string {
  const id = "item" in from ? from.item : from.texture;
  const name = `${FONT}/${"item" in from ? "item" : "texture"}/${id.replace(":", "/")}_${Math.round(opacity * 100)}`;
  // Full width, or the glyph advances less than GHOST_ADVANCE and every later ghost drifts left.
  return `${dp.root.vanillaTexture(name, from, { opacity, fullWidth: true }).render()}.png`;
}

/**
 * Builds a menu title that draws `background` (a 176x72 texture), a faded vanilla icon behind
 * each socket, then `title`.
 *
 * Glyphs draw in order, so the ghosts come after the background or it would paint over them.
 */
export function menuTitle(
  dp: Datapack,
  layout: Layout,
  title: string | TellrawPart,
  opts: { background?: string; ghostOpacity?: number },
): TellrawPart[] {
  const atlas = font(dp);
  let x = TITLE_X;
  let art = "";
  if (opts.background) {
    // Ascent 13 lines the glyph's top up with the menu's top edge.
    art = space(atlas, -x) + bitmap(atlas, opts.background, 13, 72);
    x = BACKGROUND_ADVANCE;
  }
  let ghosts = "";
  for (const slot of layout.sockets) {
    const from = ghostSource(slot);
    if (!from) continue;
    const file = ghostFile(dp, from, opts.ghostOpacity ?? 0.4);
    const row = Math.floor(slot.at / 9);
    const at = TITLE_X + 18 * (slot.at % 9);
    // Items draw 18px below the title line's top, one row every 18px.
    ghosts += space(atlas, at - x) + bitmap(atlas, file, -5 - 18 * row, 16);
    x = at + GHOST_ADVANCE;
  }
  const part = typeof title === "string" ? text(title) : title;
  if (!art && !ghosts) return [part];
  ghosts += space(atlas, TITLE_X - x);

  dp.root.resourceFile("font", FONT, {
    providers: [
      {
        type: "space",
        advances: Object.fromEntries([...atlas.spaces].map(([advance, char]) => [char, advance])),
      },
      ...atlas.bitmaps.values(),
    ],
  });
  // White, or the title's default gray tints the art dark.
  return [
    text(""),
    text(art).font(atlas.id).color(Color.WHITE),
    text(ghosts).font(atlas.id).color(Color.WHITE),
    part,
  ];
}
