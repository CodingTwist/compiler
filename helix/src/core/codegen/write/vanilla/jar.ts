// Reads files out of the vanilla client jar for a version.
import { execFileSync } from "child_process";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

const MANIFEST =
  "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

/** A client jar's files by path, e.g. `assets/minecraft/items/arrow.json`. */
export interface Jar {
  /** The file's bytes, or undefined if the jar has none. */
  read(file: string): Buffer | undefined;
}

/** Opens a jar on disk, reading entries with the system `unzip`. */
export function openJar(file: string): Jar {
  return {
    read(entry) {
      try {
        const out = execFileSync("unzip", ["-p", file, entry], {
          stdio: ["ignore", "pipe", "ignore"],
          maxBuffer: 1 << 26,
        });
        return out.length ? out : undefined;
      } catch {
        return undefined;
      }
    },
  };
}

/** The client jar for `versionId`: `MC_CLIENT_JAR`, else the cache, else downloaded once into it. */
export async function clientJar(versionId: string): Promise<string> {
  if (process.env.MC_CLIENT_JAR) return process.env.MC_CLIENT_JAR;
  const base = process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  const out = path.join(base, "helix", "client", versionId, "client.jar");
  if (fs.existsSync(out)) return out;

  const manifest = (await getJson(MANIFEST)) as {
    versions: { id: string; url: string }[];
  };
  const entry = manifest.versions.find((version) => version.id === versionId);
  if (!entry)
    throw new Error(
      `no Minecraft version "${versionId}" in the Mojang manifest`,
    );
  const meta = (await getJson(entry.url)) as {
    downloads: { client: { url: string; sha1: string } };
  };
  const { url, sha1 } = meta.downloads.client;
  const body = Buffer.from(await (await fetch(url)).arrayBuffer());
  if (crypto.createHash("sha1").update(body).digest("hex") !== sha1)
    throw new Error(`client jar for ${versionId} failed its sha1 check`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, body);
  return out;
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url}: ${res.status}`);
  return res.json();
}
