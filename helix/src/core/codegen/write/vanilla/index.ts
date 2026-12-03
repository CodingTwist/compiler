// Writes `dp.vanillaTexture` copies into the resource pack, read from the client jar.
import fs from "fs";
import path from "path";
import { splitDefName, type Datapack } from "../../../ir/datapack";
import type { VanillaTexture } from "../../../ir/datapack/assets";
import { itemIcon, jarPath } from "./icon";
import { clientJar, openJar, type Jar } from "./jar";
import { decodePng, encodePng, type Rgba } from "./png";

export { itemIcon } from "./icon";
export { decodePng, encodePng } from "./png";
export { openJar, type Jar } from "./jar";

/** Writes each registered vanilla texture to `assets/<ns>/textures/<name>.png` under `outDir` (`<ns>` from a namespaced name). */
export async function writeVanillaTextures(
  dp: Datapack,
  outDir: string,
): Promise<void> {
  if (!dp.vanillaTextureDefs.size) return;
  const jar = openJar(await clientJar(dp.version.id));
  for (const [name, def] of dp.vanillaTextureDefs) {
    let img: Rgba;
    try {
      img = readTexture(jar, def.from);
    } catch (error) {
      throw new Error(`vanillaTexture "${name}": ${(error as Error).message}`);
    }
    for (let i = 3; i < img.data.length; i += 4)
      img.data[i] = Math.round(img.data[i] * def.opacity);
    // Alpha 1 is below what the text shader draws, but still counts toward a glyph's width.
    const corner = (img.width - 1) * 4 + 3;
    if (def.fullWidth) img.data[corner] = Math.max(img.data[corner], 1);
    const { namespace, path: file } = splitDefName(dp, name);
    const dest = path.join(
      outDir,
      "assets",
      namespace,
      "textures",
      `${file}.png`,
    );
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, encodePng(img));
  }
}

function readTexture(jar: Jar, from: VanillaTexture["from"]): Rgba {
  const id = "item" in from ? itemIcon(jar, from.item) : from.texture;
  const png = jar.read(jarPath(id, "textures", "png"));
  if (!png) throw new Error(`vanilla has no texture "${id}"`);
  return decodePng(png);
}
