# NBT

[`Nbt(obj)`](/api/helix/type-aliases/Nbt) turns a JS object into SNBT.

```ts
Nbt({ NoGravity: Byte(1), Pos: [Double(0.5), Double(64), Double(0.5)] });
// {NoGravity:1b,Pos:[0.5d,64.0d,0.5d]}
```

| Helper                 | SNBT        |
| ---------------------- | ----------- |
| plain number           | `1` (int)   |
| `Float(n)`             | `1.0f`      |
| `Double(n)`            | `1.0d`      |
| `Byte(n)`              | `1b`        |
| `Short(n)` / `Long(n)` | `1s` / `1l` |

Value objects like `Block` or `Item` inside the tree render for the target version.

## Storage

`StorageData<T>(id)` gives typed views over a storage, shaped by `T`.

```ts
const game = StorageData<{ boss: { hp: number }; log: string[] }>(
  new Storage("game:state"),
);
game.boss.hp.set(100); // data modify storage game:state boss.hp set value 100
game.log.append("start");
```

Use `Record<string, T>` for keys only known at build time, then index it: `snap[id]`.
`holder.fields<T>()` does the same for any entity, block or storage holder.

::: tip
For entities and block entities, use the typed [entity data](./entity-data) factories
instead. Raw `Nbt` there warns at build time.
:::

## See also

- [Entity data](./entity-data)
- [Selectors](./selectors): `.nbt(...)`
