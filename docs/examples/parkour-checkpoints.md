# Parkour checkpoints

A parkour course with two checkpoints, falling back to the last one reached, a tick timer, a personal best and a clickable "run again".

| Technique         | Where                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| enter_block event | `main.ts`: one `Trigger.enterBlock` event for every plate, then position checks pick which plate |
| Ordered progress  | `main.ts`: a checkpoint only counts if the one before it is set, so you can't skip ahead         |
| Trigger objective | `finish.ts`: the chat button runs `trigger pk_restart`, which non-ops can use; tick reacts to it |
| Unset scores      | `finish.ts`: the best-time check uses `atLeast(1)` because an unset score fails every test       |

```ts compile
import {
  Selector,
  Range,
  Trigger,
  Detect,
  Block,
  Pos,
  text,
  Color,
  Component,
  and,
} from "@helix-mc/helix";
import { START, CHECKPOINT_1, CHECKPOINT_2, FINISH } from "./course";
import {
  dp,
  checkpointObj,
  restartObj,
  checkpoint,
  timer,
  restart,
} from "./pack";
import { start, respawn } from "./runs";
import { finish } from "./finish";

/** True when the player stands within a block and a half of `pos`. */
function standingOn(pos: Pos) {
  return Detect.entity(Selector.self().near(pos.coords(), Range.atMost(1.5)));
}

// Every plate fires this; check which one it was and stop at the first match.
dp.event(
  "plate",
  Trigger.enterBlock(Block.HEAVY_WEIGHTED_PRESSURE_PLATE),
  (asPlayer) => {
    asPlayer
      .if(standingOn(START), () => start.run())
      .elif(and(standingOn(CHECKPOINT_1), checkpoint.equal(0)), (asCallerElif) => {
        checkpoint.set(1);
        asCallerElif.title().actionbar(
          Selector.self(),
          Component(text("Checkpoint 1").color(Color.YELLOW)),
        );
      })
      .elif(and(standingOn(CHECKPOINT_2), checkpoint.equal(1)), (asCallerElif) => {
        checkpoint.set(2);
        asCallerElif.title().actionbar(
          Selector.self(),
          Component(text("Checkpoint 2").color(Color.YELLOW)),
        );
      })
      .elif(and(standingOn(FINISH), checkpoint.equal(2)), () =>
        finish.run(),
      );
  },
);

// Players on the course: count up the timer, and respawn anyone who fell.
dp.tick(() => {
  Selector.allPlayers()
    .score(checkpointObj, Range.atLeast(0))
    .forEach((p) => {
      timer.add(1);
      // y=-64 up to y=58 counts as fallen.
      p.if(Detect.entity(Selector.self().yBand(-64, 122)), () =>
        respawn.run(),
      );
    });
});

// Players who clicked "Run again".
dp.tick(() => {
  Selector.allPlayers()
    .score(restartObj, Range.atLeast(1))
    .forEach((p) => {
      restart.set(0);
      p.teleport(Selector.self(), START);
      start.run();
    });
});
// @filename: course.ts
import { Pos } from "@helix-mc/helix";

export const START = Pos(0, 64, 0);
export const CHECKPOINT_1 = Pos(12, 70, 4);
export const CHECKPOINT_2 = Pos(20, 78, -6);
export const FINISH = Pos(31, 85, 0);
// @filename: pack.ts
import { Datapack, v26_3, Selector } from "@helix-mc/helix";

export const dp = new Datapack("parkour", v26_3);

export const checkpointObj = dp.objective("pk_checkpoint");
export const restartObj = dp.objective("pk_restart", "trigger");
export const checkpoint = checkpointObj.score(Selector.self());
export const restart = restartObj.score(Selector.self());
export const timer = dp.objective("pk_ticks").score(Selector.self());
export const best = dp.objective("pk_best").score(Selector.self());
// @filename: runs.ts
import { Selector } from "@helix-mc/helix";
import { START, CHECKPOINT_1, CHECKPOINT_2 } from "./course";
import { dp, checkpoint, timer, restart } from "./pack";

// Starts a run: back to checkpoint 0 and the timer at 0.
export const start = dp.createFunction("start").build(() => {
  checkpoint.set(0);
  timer.set(0);
  restart.enable();
});

// Teleports the player back to the last checkpoint they reached.
export const respawn = dp.createFunction("respawn").build((asCaller) => {
  asCaller
    .if(checkpoint.equal(0), (asCallerIf) => asCallerIf.teleport(Selector.self(), START))
    .elif(checkpoint.equal(1), (asCallerElif) => asCallerElif.teleport(Selector.self(), CHECKPOINT_1))
    .elif(checkpoint.equal(2), (asCallerElif) =>
      asCallerElif.teleport(Selector.self(), CHECKPOINT_2),
    );
});
// @filename: finish.ts
import { Selector, triggerCmd, text, Color, click, hover } from "@helix-mc/helix";
import { dp, restartObj, checkpoint, timer, best } from "./pack";

export const finish = dp.createFunction("finish").build((asCaller) => {
  // First run: no best yet, so take this time.
  asCaller.if(best.atLeast(1), () => best.min(timer)).else(() => best.assign(timer));

  Selector.self().sendMessage([
    text("Finished in ").color(Color.GREEN),
    timer,
    text(" ticks (best "),
    best,
    text(") "),
    text("[ Run again ]")
      .color(Color.AQUA)
      .onClick(click.command(triggerCmd(restartObj, 1)))
      .onHover(hover.text(text("Back to the start").color(Color.GRAY))),
  ]);

  // Off the course until the next start.
  checkpoint.set(-1);
});
```

::: tip Try it
Place heavy weighted pressure plates at the positions in `course.ts` and step on the first one.
:::
