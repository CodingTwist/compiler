// Finds the flat texture vanilla draws for an item in the inventory.
import type { Jar } from "./jar";

const FLAT = new Set(["minecraft:item/generated", "minecraft:item/handheld"]);

const withNs = (id: string) => (id.includes(":") ? id : `minecraft:${id}`);

/** The jar path of resource `id` under `folder`, e.g. `assets/minecraft/models/item/arrow.json`. */
export function jarPath(id: string, folder: string, ext: string): string {
  const [ns, path] = withNs(id).split(":");
  return `assets/${ns}/${folder}/${path}.${ext}`;
}

/** The texture id (`minecraft:item/spyglass`) `item` shows in a GUI. Throws if it isn't a flat icon. */
export function itemIcon(jar: Jar, item: string): string {
  const def = jar.read(jarPath(item, "items", "json"));
  if (!def) throw new Error(`vanilla has no item "${item}"`);
  const model = guiModel(JSON.parse(def.toString()).model);
  const icon = model && flatLayer0(jar, withNs(model));
  if (!icon)
    throw new Error(
      `"${item}" has no flat icon (its model is ${model ?? "not a single model"}); name a texture instead`,
    );
  return icon;
}

/** The first `layer0` up `model`'s parents, if they end at a flat item model. */
function flatLayer0(jar: Jar, model: string): string | undefined {
  let layer0: string | undefined;
  for (let id: string | undefined = model; id; ) {
    if (FLAT.has(id)) return layer0 && withNs(layer0);
    const json = jar.read(jarPath(id, "models", "json"));
    if (!json) return undefined;
    const parsed = JSON.parse(json.toString()) as {
      parent?: string;
      textures?: Record<string, string>;
    };
    layer0 ??= parsed.textures?.layer0;
    id = parsed.parent && withNs(parsed.parent);
  }
  return undefined;
}

/** The item-definition JSON fields {@link guiModel} follows. */
interface ItemModelJson {
  type?: string;
  model?: string;
  property?: string;
  cases?: { when: string | string[]; model: ItemModelJson }[];
  fallback?: ItemModelJson;
  on_false?: ItemModelJson;
  models?: ItemModelJson[];
}

/** The model an item definition draws in a GUI slot: the `gui` case, else each fallback. */
function guiModel(model: ItemModelJson | undefined): string | undefined {
  switch (model?.type?.replace(/^minecraft:/, "")) {
    case "model":
      return model.model;
    case "select": {
      const gui =
        model.property?.endsWith("display_context") &&
        model.cases?.find((entry) => [entry.when].flat().includes("gui"));
      return guiModel(gui ? gui.model : model.fallback);
    }
    case "condition":
      return guiModel(model.on_false);
    case "range_dispatch":
      return guiModel(model.fallback);
    case "composite":
      return guiModel(model.models?.[0]);
    default:
      return undefined;
  }
}
