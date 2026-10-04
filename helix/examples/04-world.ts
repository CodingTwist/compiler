// Builds a small arena and runs a TNT-rain round inside it.
import {
  Block,
  Color,
  definePack,
  EntityType,
  Pos,
  Range,
  Selector,
  selectorText,
  text,
  Tnt,
} from "../src";

export default definePack((dp) => {
  const arena = dp.group("arena");
  const inArena = (sel: Selector) => sel.distance(Range.atMost(10));

  arena.public("build").build((ctx) => {
    ctx.fill(Pos.rel(-8, -1, -8), Pos.rel(8, -1, 8), Block.SMOOTH_STONE);
    ctx.fill().hollow(Pos.rel(-8, 0, -8), Pos.rel(8, 4, 8), Block.GLASS);
    ctx.setblock(Pos.here(), Block.BEACON);
  });

  arena.public("rain").build((ctx) => {
    ctx
      .execute()
      .as(inArena(Selector.allPlayers()))
      .at(Selector.self())
      .run((ctx) => {
        ctx.summon(Tnt({ fuse: 60, motion: [0, -0.2, 0] }), Pos.rel(0, 6, 0));
      });
  });

  arena.public("finish").build((ctx) => {
    // Crown a random player still in the arena, then clean up leftover TNT.
    ctx
      .execute()
      .as(inArena(Selector.random()))
      .at(Selector.self())
      .run((ctx) => {
        ctx.tellraw(Selector.allPlayers(), [
          selectorText(Selector.self()),
          text(" wins!").color(Color.GOLD),
        ]);
        ctx.summon(EntityType.FIREWORK_ROCKET, Pos.here());
      });
    ctx.kill(Selector.allEntities().type(EntityType.TNT));
  });
});
