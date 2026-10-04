// The same source built for 1.20.4 and 26.3, to compare how each lowers.
import {
  definePack,
  math,
  Selector,
  v1_20_4,
  v26_3_rc_2,
  type PackEntry,
} from "../src";

const body: PackEntry = (dp) => {
  const hp = dp.objective("hp", "health").score(Selector.self());
  const armor = dp.objective("armor_pts", "armor").score(Selector.self());
  const tough = dp.objective("toughness").score(Selector.self());

  dp.createFunction("tick").build((ctx) => {
    ctx
      .execute()
      .as(Selector.allPlayers())
      .run((ctx) => {
        // /compute on 26.3, a scoreboard operation chain on 1.20.4.
        math`${hp} * 10 + ${armor} * 3 - min(${armor}, 5)`.into(tough, ctx);

        ctx
          .if(tough.atLeast(200), (ctx) => ctx.say("tank"))
          .elif(tough.atLeast(100), (ctx) => ctx.say("sturdy"))
          .else((ctx) => ctx.say("squishy"));
      });
  });
};

export const packs = {
  "1.20.4": definePack({ version: v1_20_4 }, (dp, b) => body(dp, b)),
  "26.3": definePack({ version: v26_3_rc_2 }, (dp, b) => body(dp, b)),
};
