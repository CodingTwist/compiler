# @helix-mc/helix

A TypeScript compiler for Minecraft datapacks. Write typed selectors, scores, items, blocks,
NBT and commands in TypeScript; get `.mcfunction` and JSON for the Minecraft version you target.

```sh
npm i @helix-mc/helix
npm i -D @helix-mc/cli
npx helix data   # downloads Minecraft version data (not shipped in the package)
```

```ts
// helix.config.ts
import { defineConfig, v26_3 } from "@helix-mc/helix";

export default defineConfig({ name: "game", version: v26_3, entry: "src/pack.ts", out: { datapack: "out" } });
```

```ts
// src/pack.ts
import { definePack, Selector, Item } from "@helix-mc/helix";

export default definePack((dp) => {
  dp.public("greet").build((ctx) => {
    ctx.tellraw(Selector.allPlayers(), "Welcome!");
    ctx.playerGive(Selector.allPlayers(), Item.DIAMOND, 3);
  });
});
```

Then `npx helix build`. Browser bundles import `@helix-mc/helix/browser`.

Related: [`@helix-mc/spool`](https://www.npmjs.com/package/@helix-mc/spool) (opt-in plugins),
[`@helix-mc/twine`](https://www.npmjs.com/package/@helix-mc/twine) (module framework),
[`@helix-mc/cli`](https://www.npmjs.com/package/@helix-mc/cli) (the `helix` command).
Guide and API reference: [https://github.com/CodingTwist/compiler](https://github.com/CodingTwist/compiler/tree/main/docs).
