import { ignoreSourceFrames } from "@helix-mc/helix";
import type { KitPlugin } from "./plugin";

// Debug source tracking points at the plugin's caller, not plugin internals.
ignoreSourceFrames(__dirname.replace(/[\\/][^\\/]+$/, ""));

/**
 * Plugins installed in this process. Installs change shared prototypes, so a repeat install
 * must be a no-op.
 */
const installed = new Set<string>();

/**
 * Installs plugins once each, ordered by their `deps`.
 *
 *   installKit([holding, clip]);
 *
 * Throws on a missing dep or a cycle.
 */
export function installKit(plugins: KitPlugin[]): void {
  const pending = new Map<string, KitPlugin>();
  for (const plugin of plugins) if (!pending.has(plugin.name)) pending.set(plugin.name, plugin);

  const order: KitPlugin[] = [];
  const visiting = new Set<string>();
  const done = new Set<string>();

  const visit = (plugin: KitPlugin): void => {
    if (done.has(plugin.name)) return;
    if (visiting.has(plugin.name)) {
      throw new Error(`spool: dependency cycle through "${plugin.name}"`);
    }
    visiting.add(plugin.name);
    for (const depName of plugin.deps ?? []) {
      if (installed.has(depName)) continue; // satisfied by an earlier install
      const dep = pending.get(depName);
      if (!dep) {
        throw new Error(
          `spool: plugin "${plugin.name}" depends on "${depName}", ` +
            `which was not provided to installKit()`,
        );
      }
      visit(dep);
    }
    visiting.delete(plugin.name);
    done.add(plugin.name);
    order.push(plugin);
  };

  for (const plugin of pending.values()) visit(plugin);

  for (const plugin of order) {
    if (installed.has(plugin.name)) continue;
    plugin.install();
    installed.add(plugin.name);
  }
}
