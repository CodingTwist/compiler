// A thrown marker that falls under gravity, with positions in real block units.
import {
  definePack,
  Marker,
  math,
  Path,
  Pos,
  Selector,
  ScoreVec3,
  v26_3_rc_2,
} from "../src";

export default definePack({ version: v26_3_rc_2 }, (dp) => {
  // 1000 units per block, so formulas read in blocks.
  const blocks = (name: string) =>
    dp.objective(`phys.${name}`).score(Selector.self()).scaled(1000);
  const vel = new ScoreVec3(blocks("vx"), blocks("vy"), blocks("vz"));
  const pos = new ScoreVec3(blocks("px"), blocks("py"), blocks("pz"));

  dp.public("throw").build((ctx) => {
    // "fresh" finds the marker just summoned, to set it up as itself.
    ctx.summon(Marker({ tags: ["projectile", "fresh"] }), Pos.local(0, 1.5, 1));
    ctx
      .execute()
      .as(Selector.allEntities().tag("fresh"))
      .run((ctx) => {
        pos.readEntity(Selector.self(), Path.Entity.Pos);
        vel.y.set(0.5);
        ctx.tag().remove(Selector.self(), "fresh");
      });
  });

  dp.createFunction("tick").build((ctx) => {
    ctx
      .execute()
      .as(Selector.allEntities().tag("projectile"))
      .run((ctx) => {
        math`${vel.y} - 0.08`.into(vel.y, ctx);
        pos.add(vel, ctx);
        pos.storeEntity(Selector.self(), Path.Entity.Pos, "double");
        const speed = ctx.let(math`len(${vel})`);
        ctx.if(speed.greaterThan(3), (ctx) => ctx.say("terminal velocity"));
      });
  });
});
