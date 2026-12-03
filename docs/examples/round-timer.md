# Minigame round timer

A timed round: a once-a-second countdown on the action bar, warnings near the end, and everyone's kill count at the finish.

| Technique             | Where                                                                        |
| --------------------- | ---------------------------------------------------------------------------- |
| Self-scheduling clock | `clock.ts`: `second` schedules itself again while `#running` is 1            |
| if / elif chain       | `clock.ts`: round over, last 5 seconds, 10-second warning                    |
| Fake-player scores    | `pack.ts`: `#seconds` and `#running` belong to no player                     |
| Criterion objective   | `pack.ts`: `points` uses `playerKillCount`, so the game counts kills for you |

```ts compile
import { text, Color } from "@helix-mc/helix";
import { dp, seconds, running, kills, everyone } from "./pack";
import { second } from "./clock";

dp.public("start").build(() => {
  seconds.set(60);
  running.set(1);
  everyone.forEach(() => kills.set(0));
  everyone.sendMessage(text("Round started - go!").color(Color.GREEN));
  second.run();
});
// @filename: pack.ts
import { Datapack, v26_3, Selector, ScoreTarget } from "@helix-mc/helix";

export const dp = new Datapack("rounds", v26_3);

const game = dp.objective("game");
const points = dp.objective("points", "playerKillCount");

export const seconds = game.score(ScoreTarget("#seconds"));
export const running = game.score(ScoreTarget("#running"));
export const kills = points.score(Selector.self());
export const everyone = Selector.allPlayers();
// @filename: clock.ts
import { text, Color, Component, Time } from "@helix-mc/helix";
import { dp, seconds, running, everyone } from "./pack";
import { endRound } from "./end";

// Runs once a second while a round is on.
export const second = dp.createFunction("second");
second.build((asCaller) => {
  seconds.countDown();
  asCaller.title().actionbar(everyone, Component([text("Time left: "), seconds]));

  asCaller
    .if(seconds.equal(0), () => endRound.run())
    .elif(seconds.atMost(5), (asCallerElif) =>
      asCallerElif.title().title(everyone, Component(seconds)),
    )
    .elif(seconds.equal(10), (asCallerElif) =>
      everyone.sendMessage(text("10 seconds left!").color(Color.YELLOW)),
    );

  asCaller.if(running.equal(1), (asCallerIf) =>
    asCallerIf.schedule().functionReplace(second, Time.seconds(1)),
  );
});
// @filename: end.ts
import { Selector, text, Color, Component } from "@helix-mc/helix";
import { dp, running, kills, everyone } from "./pack";

export const endRound = dp.createFunction("end").build((asCaller) => {
  running.set(0);
  asCaller.title().title(everyone, Component(text("Round over").color(Color.GOLD)));
  everyone.forEach((p) => {
    Selector.self().sendMessage([text("You got "), kills, text(" kills")]);
  });
});
```

::: tip Try it
Run `/function rounds:start`.
:::
