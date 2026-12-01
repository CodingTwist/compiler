import { jsonKind, type JsonValue } from "../json-value";

/** A height in the world, measured from a fixed y, the bottom, the top or sea level. */
export type VerticalAnchor = JsonValue<"vertical_anchor">;

const make = jsonKind<"vertical_anchor">();

export const VerticalAnchor = {
  absolute: (y: number) => make(undefined, { absolute: y }),
  aboveBottom: (blocks: number) => make(undefined, { aboveBottom: blocks }),
  belowTop: (blocks: number) => make(undefined, { belowTop: blocks }),
  relativeToSeaLevel: (blocks: number) =>
    make(undefined, { relativeToSeaLevel: blocks }, { since: "26.3" }),
};
