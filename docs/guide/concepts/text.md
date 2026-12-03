# Text & tellraw

[`text(str)`](/api/helix/functions/text) builds one styled span; a message is an array of
them.

```ts
Selector.allPlayers().sendMessage([text("Hi ").color(Color.GOLD), "there"]);
```

| Method                                                 | Effect                         |
| ------------------------------------------------------ | ------------------------------ |
| `.color(Color.GOLD)`                                   | colour, or a `"#ff8800"` hex   |
| `.bold()` / `.italic()`                                | on (pass `false` to force off) |
| `.underlined()` / `.strikethrough()` / `.obfuscated()` | other styles                   |
| `.onClick(event)` / `.onHover(event)`                  | click action / tooltip         |

## Style a message

```ts compile
import { Datapack, v26_2, Selector, text, Color } from "@helix-mc/helix";

const dp = new Datapack("ui", v26_2);

dp.createFunction("banner").build((asCaller) => {
  Selector.allPlayers().sendMessage([
    text("[Trivia] ").color(Color.GOLD).bold(),
    text("round starting!").color(Color.GREEN),
  ]);
});
```

## Add click and hover

| Helper                | Action                          |
| --------------------- | ------------------------------- |
| `click.command(node)` | run a command (a helix command) |
| `click.suggest(text)` | pre-fill the chat box           |
| `click.url(url)`      | open a URL                      |
| `click.copy(text)`    | copy to clipboard               |
| `hover.text(parts)`   | tooltip                         |

```ts compile
import { Datapack, v26_2, Selector, text, Color, click, hover } from "@helix-mc/helix";

const dp = new Datapack("ui", v26_2);

dp.createFunction("menu").build((asCaller) => {
  Selector.allPlayers().sendMessage([
    text("[ Teleport to spawn ]")
      .color(Color.GREEN)
      .onClick(click.suggest("/tp @s 0 100 0"))
      .onHover(
        hover.text(text("Fills the command in for you").color(Color.GRAY)),
      ),
  ]);
});
```

## Show a score

A [`Score`](/guide/concepts/scores) can go straight into a message as a live value.

::: tip
For a reusable or conditionally built message, use
[`TellrawText`](/api/helix/classes/TellrawText) and `.append(part)`.
:::
