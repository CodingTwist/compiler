# @helix-mc/cli

The `helix` command for [`@helix-mc/helix`](https://www.npmjs.com/package/@helix-mc/helix) packs.
Reads `helix.config.ts` from the current folder.

```sh
npm i -D @helix-mc/cli
npx helix data       # download Minecraft version data (once per install)
npx helix build      # write the datapack
npx helix dev        # rebuild on change
npx helix report     # cost report and lints (--strict fails on warnings)
npx helix validate   # check emitted JSON against the vanilla schema
```
