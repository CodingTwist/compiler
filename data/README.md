# @helix-mc/data

Minecraft version data for [`@helix-mc/helix`](https://www.npmjs.com/package/@helix-mc/helix):
registries, command trees and pack formats, one `versions/<id>.json` per supported version.
helix installs it for you; you don't need to depend on it directly.

The data comes from Minecraft through [misode/mcmeta](https://github.com/misode/mcmeta).
It belongs to Mojang and is not covered by helix's MIT license. Not an official Minecraft
product; not approved by or associated with Mojang or Microsoft.

## Updating (maintainer)

```sh
cd ../helix && node scripts/versions.mjs add <id>   # or `sync --force` to refetch
cd ../data && npm version patch && npm publish       # then pin the new version in helix
```
