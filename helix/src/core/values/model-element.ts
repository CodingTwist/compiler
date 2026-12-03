import type { VersionProfile } from "../../versions/profile";
import type { Direction } from "./enums";
import { DV } from "./entity-versions.generated";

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

const AXES = ["x", "y", "z"] as const;

/** Throws when `version` predates `from`, naming the field. */
function need(
  version: VersionProfile,
  from: keyof typeof DV,
  what: string,
  until = false,
): void {
  const ok = until
    ? version.dataVersion < DV[from]
    : version.dataVersion >= DV[from];
  if (!ok)
    throw new Error(
      `Model element ${what} is ${until ? `before ${from} only` : `${from}+`}, but the pack targets ${version.id}`,
    );
}

function renderRotation(
  rotation: ModelRotation,
  version?: VersionProfile,
): Record<string, unknown> {
  const set = AXES.filter((axis) => rotation[axis] !== undefined);
  const base = {
    origin: rotation.origin,
    ...(rotation.rescale !== undefined ? { rescale: rotation.rescale } : {}),
  };
  if (!version || version.dataVersion >= DV["1.21.11"])
    return { ...base, ...Object.fromEntries(set.map((axis) => [axis, rotation[axis]])) };
  if (set.length !== 1)
    throw new Error(
      `Model element rotation needs exactly one axis before 1.21.11, but the pack targets ${version.id}`,
    );
  return { ...base, axis: set[0], angle: rotation[set[0]] };
}

/**
 * An element's model JSON for `version`; the latest format when no version is given.
 * @internal
 */
export function renderElement(
  element: ModelElement,
  version?: VersionProfile,
): Record<string, unknown> {
  if (version) {
    if (element.shade !== undefined) need(version, "26.3", "shade", true);
    if (element.shadeDirection !== undefined) need(version, "26.3", "shadeDirection");
    if (element.lightEmission !== undefined) need(version, "1.21.2", "lightEmission");
  }
  return {
    from: element.from,
    to: element.to,
    faces: element.faces,
    ...(element.rotation ? { rotation: renderRotation(element.rotation, version) } : {}),
    ...(element.shade !== undefined ? { shade: element.shade } : {}),
    ...(element.shadeDirection !== undefined
      ? { shade_direction_override: element.shadeDirection }
      : {}),
    ...(element.lightEmission !== undefined
      ? { light_emission: element.lightEmission }
      : {}),
  };
}
