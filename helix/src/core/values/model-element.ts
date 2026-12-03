import type { Direction } from "./enums";

/** One face of a {@link ModelElement}. `texture` is a slot reference like `"#all"`. */
export interface ModelFace {
  texture: string;
  /** `[x1, y1, x2, y2]` in pixels; defaults to the element's own bounds. */
  uv?: [number, number, number, number];
  /** Skips drawing the face when the block on this side hides it. */
  cullface?: Direction;
  rotation?: 0 | 90 | 180 | 270;
  tintindex?: number;
}

/** An element's rotation about `origin`, in degrees per axis. Before 1.21.11 only one axis may be set. */
export interface ModelRotation {
  origin: [number, number, number];
  x?: number;
  y?: number;
  z?: number;
  /** Scales the faces back up across the whole block after rotating. */
  rescale?: boolean;
}

/** A cuboid in a block or item model, in pixels (0-16 is one block; -16 to 32 allowed). */
export interface ModelElement {
  from: [number, number, number];
  to: [number, number, number];
  faces: Partial<Record<Direction, ModelFace>>;
  rotation?: ModelRotation;
  /** Directional shading; before 26.3 only. */
  shade?: boolean;
  /** Shades every face as if it faced this way; 26.3+. */
  shadeDirection?: Direction;
  /** Block light the element gives itself, 0-15; 1.21.2+. */
  lightEmission?: number;
}

/**
 * An element's model JSON in the latest format.
 * @internal
 */
export function elementJson(element: ModelElement): Record<string, unknown> {
  return {
    from: element.from,
    to: element.to,
    faces: element.faces,
    ...(element.rotation ? { rotation: element.rotation } : {}),
    ...(element.shade !== undefined ? { shade: element.shade } : {}),
    ...(element.shadeDirection !== undefined
      ? { shade_direction_override: element.shadeDirection }
      : {}),
    ...(element.lightEmission !== undefined
      ? { light_emission: element.lightEmission }
      : {}),
  };
}
