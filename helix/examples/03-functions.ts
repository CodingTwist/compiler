// A door that shuts itself, a raycast, and the function kinds they use.
import { Block, definePack, Pos, Selector, Time } from "../src";

export default definePack((dp) => {
  // Score function: clamp(x, lo, hi), callable from anywhere with ctx.invoke.
  const clamp = dp.fn("math/clamp", (_ctx, x, lo, hi) => x.max(lo).min(hi));

  // Fixed coordinates: a scheduled function runs at world spawn, not where it was scheduled.
  const doorway = [Pos(10, 64, 10), Pos(10, 67, 10)] as const;
  // Macro function: puts a light `dist` blocks ahead, a distance only known at runtime.
  const mark = dp.macro("mark", (ctx, a: { dist: number }) => {
    ctx.setblock(Pos.local(0, 0, a.dist), Block.GLOWSTONE);
  });

  const door = dp.group("door");
  const close = door.createFunction("close");
  close.build((ctx) => {
    ctx.fill(...doorway, Block.IRON_BLOCK);
  });

  door.public("open").build((ctx) => {
    ctx.fill(...doorway, Block.AIR);
    ctx.repeat(3, (ctx, i) => ctx.tellraw(Selector.nearest(), ["creak ", i]));
    ctx.schedule().function_(dp.idOf(close), Time.seconds(3));
  });

  dp.public("raycast").build((ctx) => {
    const steps = dp.objective("steps").score(Selector.self());
    const range = dp.objective("range").score(Selector.self());

    // Walks forward half a block per step until 64 steps.
    steps.set(0);
    ctx
      .while(steps.lessThan(64), () => steps.add(1), {
        advance: (e) => e.positioned(Pos.local(0, 0, 0.5)),
      })
      .else((ctx) => ctx.say("ray ran out"));

    ctx.invoke(clamp, [steps, 4, 32], range);
    ctx.invoke(mark, { dist: range });
  });
});
