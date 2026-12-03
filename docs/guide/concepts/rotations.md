# Rotations

Display entities store orientation as a quaternion `[x, y, z, w]`; helix builds them at
compile time so you never write one by hand.

```ts
import { quatFromTo } from "@helix-mc/helix";

const flat = quatFromTo([0, -1, 0], [0, 0, 1]); // point-down -> point forward
```

| Function                             | Use it when                                        |
| ------------------------------------ | -------------------------------------------------- |
| `quatFromTo(from, to)`               | you know where it points and where it should point |
| `quat(axis, degrees)`                | you want a turn about `"x"`, `"y"` or `"z"`        |
| `mulQuat(a, b)`                      | you need two turns at once (`b` happens first)     |
| `rotateVec(v, q)`                    | you want to check a pose by rotating a direction   |
| `rotateAboutPivot(offset, pivot, q)` | you're turning one part of a multi-part model      |

`[0, 0, 0, 1]` is no rotation. Directions are model space: `+X` east, `+Y` up, `+Z` forward
at yaw 0; they don't need to be unit length.

## Combine two turns

```ts
import { mulQuat, quat, rotateVec } from "@helix-mc/helix";

const pose = mulQuat(quat("z", 90), quat("x", 180)); // flip, then quarter turn
rotateVec([0, 1, 0], pose); // [1, 0, 0]
```

::: warning
`mulQuat(a, b)` applies `b` first, the opposite of reading order.
:::

## Pose a display

`rightRotation` fixes how the model is built; `leftRotation` is the pose in the world and
is the one animations drive.

```ts compile
import {
  Datapack,
  v26_2,
  Display,
  Item,
  quat,
  quatFromTo,
  mulQuat,
} from "@helix-mc/helix";

const dp = new Datapack("blade", v26_2);

dp.createFunction("summon").build((asCaller) => {
  Display.item(
    Item.DIAMOND_SWORD,
    {
      rightRotation: mulQuat(quat("z", -45), quat("x", 180)),
      leftRotation: quatFromTo([0, -1, 0], [0, 0, 1]),
      scale: [1.4, 1.4, 1.4],
    },
    "none",
  )
    .brightness(15)
    .summon(asCaller);
});
```

::: tip
Use the `"none"` display context. `head` and `thirdperson` add their own rotation.
:::

## Turn one part of a group

Displays don't inherit transforms. Move the part with `rotateAboutPivot(offset, pivot, q)`
and turn it with `mulQuat(q, itsLeftRotation)`; doing only one makes it slide or spin in
place. twine's `Gesture` does both.

## Gotchas

- Turning about the axis the model lies along does nothing visible.
- `quat("y", 405)` equals `quat("y", 45)`. Spin with a sequence of poses, each under 360 deg.
- Minecraft interpolates the shortest way. If a step snaps backwards, add a pose between.

## See also

- [Resource-pack models](/guide/concepts/models)
- [`quatFromTo`](/api/helix/functions/quatFromTo), [`quat`](/api/helix/functions/quat),
  [`mulQuat`](/api/helix/functions/mulQuat), [`rotateVec`](/api/helix/functions/rotateVec),
  [`rotateAboutPivot`](/api/helix/functions/rotateAboutPivot)
