// Copies the example's static structure .nbt assets into dist, since tsc only emits .ts.
import fs from "fs";
import path from "path";

const structSrc = path.join("src", "example", "structures");
const structDest = path.join("dist", "example", "structures");
if (fs.existsSync(structSrc)) {
  fs.cpSync(structSrc, structDest, { recursive: true });
  console.error(`Copied example structures -> ${structDest}`);
}
