// Kill-streak tracker: announces streaks, resets on death, lets players check their best.
import {
  click,
  Color,
  definePack,
  math,
  or,
  Selector,
  text,
  triggerCmd,
} from "../src";

export default definePack((dp) => {
  // Every score here belongs to the player running the tick (@s).
  const me = Selector.self();
  const kills = dp.objective("kills", "playerKillCount").score(me);
  const deaths = dp.objective("deaths", "deathCount").score(me);
  const streak = dp.objective("streak").score(me);
  const best = dp.objective("best").score(me);
  const checkBest = dp.objective("check_best", "trigger");
  const asked = checkBest.score(me);

  dp.createFunction("tick").build((ctx) => {
    ctx
      .execute()
      .as(Selector.allPlayers())
      .run((ctx) => {
        // Fold this tick's kills into the streak.
        ctx.if(kills.atLeast(1), (ctx) => {
          streak.plus(kills);
          kills.set(0);
          best.max(streak);

          ctx
            .if(streak.equal(10), (ctx) => ctx.say("is UNSTOPPABLE"))
            .elif(streak.equal(5), (ctx) => ctx.say("is on a rampage"))
            .elif(or(streak.equal(2), streak.equal(3)), (ctx) =>
              ctx.say("is heating up"),
            );
        });

        ctx.if(deaths.atLeast(1), (ctx) => {
          ctx.if(streak.atLeast(5), (ctx) => ctx.say("lost their streak"));
          streak.set(0);
          deaths.set(0);
        });

        ctx.if(asked.atLeast(1), (ctx) => {
          const pct = ctx.let(math`${streak} * 100 / max(${best}, 1)`);
          ctx.tellraw(me, [
            text("Best streak: ").color(Color.GRAY),
            best,
            text(" (current is "),
            pct,
            text("% of it)"),
          ]);
          asked.set(0);
        });
        // A trigger locks after each use, so re-arm it every tick.
        asked.enable();
      });
  });

  dp.public("menu").build((ctx) => {
    ctx.tellraw(
      me,
      text("[show my best]")
        .color(Color.GREEN)
        .onClick(click.command(triggerCmd(checkBest, 1))),
    );
  });
});
