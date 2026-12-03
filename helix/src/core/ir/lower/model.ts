// Lowers a resource-pack `Model` to its model-file JSON for a version.
import type { VersionProfile } from "../../../versions/profile";
import { DV } from "../../values/entity-versions.generated";
import type { Model } from "../../values/model";
import {
  type ModelElement,
  type ModelRotation,
  elementJson,
} from "../../values/model-element";

const AXES = ["x", "y", "z"] as const;

/** Throws when `version` predates `from` (or, with `until`, has reached it), naming the field. */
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

/** The single-axis `{axis, angle}` rotation form used before 1.21.11. */
function legacyRotation(
  rotation: ModelRotation,
  version: VersionProfile,
): Record<string, unknown> {
  const set = AXES.filter((axis) => rotation[axis] !== undefined);
  if (set.length !== 1)
    throw new Error(
      `Model element rotation needs exactly one axis before 1.21.11, but the pack targets ${version.id}`,
    );
  return {
    origin: rotation.origin,
    ...(rotation.rescale !== undefined ? { rescale: rotation.rescale } : {}),
    axis: set[0],
    angle: rotation[set[0]],
  };
}

function versionedElement(
  element: ModelElement,
  version: VersionProfile,
): Record<string, unknown> {
  if (element.shade !== undefined) need(version, "26.3", "shade", true);
  if (element.shadeDirection !== undefined)
    need(version, "26.3", "shadeDirection");
  if (element.lightEmission !== undefined)
    need(version, "1.21.2", "lightEmission");
  const json = elementJson(element);
  if (element.rotation && version.dataVersion < DV["1.21.11"])
    json.rotation = legacyRotation(element.rotation, version);
  return json;
}

/** A model's JSON for `version`; `.raw(json)` models pass through untouched. */
export function modelJson(
  model: Model,
  version: VersionProfile,
): Record<string, unknown> {
  const json = model.toJson();
  if (model.isRaw || !model.elements.length) return json;
  return {
    ...json,
    elements: model.elements.map((element) =>
      versionedElement(element, version),
    ),
  };
}
