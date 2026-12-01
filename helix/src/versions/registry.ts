import { VersionProfile } from "./profile";
import { ID_SINCE } from "./data/ids";

/**
 * Throws the standard version error: `what` isn't supported until `since`, or, with no
 * `since`, isn't in the target version at all.
 */
export function unsupported(
  what: string,
  since: string | undefined,
  version: { id: string },
  advice?: string,
): never {
  const head = since
    ? `${what} isn't supported until Minecraft ${since} (this pack targets ${version.id})`
    : `${what} isn't in Minecraft ${version.id}`;
  throw new Error(advice ? `${head}; ${advice}` : head);
}

/**
 * Throws when vanilla `id` isn't in `version`'s `registry` (an mcmeta key like
 * `loot_function_type` or `tag/block`). Other namespaces, and registries the version data
 * doesn't list, pass.
 */
export function checkRegistryId(
  version: VersionProfile,
  registry: string,
  id: string,
  what: string,
  advice?: string,
): void {
  const ids = version.allRegistries.get(registry);
  if (!ids || !id.startsWith("minecraft:") || ids.has(id)) return;
  unsupported(
    what,
    ID_SINCE[registry]?.[id.slice("minecraft:".length)],
    version,
    advice,
  );
}

/** Ensure an id has an explicit namespace (defaults to `minecraft:`). */
export function normalizeId(id: string): string {
  return id.includes(":") ? id : `minecraft:${id}`;
}

/**
 * Checks an id against a version's registry. Returns the normalized id, or throws naming
 * the version.
 */
export function validateRegistryId(
  version: VersionProfile,
  registry: ReadonlySet<string>,
  registryName: string,
  id: string,
): string {
  const normalized = normalizeId(id);
  if (!registry.has(normalized)) {
    // registryName is the mcmeta key for every caller (`item`, `block`).
    const since =
      ID_SINCE[registryName]?.[normalized.slice("minecraft:".length)];
    if (since) unsupported(`${registryName} "${normalized}"`, since, version);
    throw new Error(
      `Unknown ${registryName} "${normalized}" for Minecraft ${version.id}`,
    );
  }
  return normalized;
}
