// A door that shuts itself, a raycast, and the function kinds they use.
import { and, Block, definePack, Detect, Pos, Selector, Time } from "../src";

export default definePack((dp) => {
  const steps = dp.objective("steps").score(Selector.self());
  const range = dp.objective("range").score(Selector.self());

  // Score function: clamp(x, lo, hi), callable from anywhere with ctx.invoke.
  const clamp = dp.fn("math/clamp", (_ctx, x, lo, hi) => x.max(lo).min(hi));

  // Macro function: puts a light `dist` blocks ahead, a distance only known at runtime.
  const mark = dp.macro("mark", (ctx, a: { dist: number }) => {
    ctx.setblock(Pos.local(0, 0, a.dist), Block.GLOWSTONE);
  });

  // Fixed coordinates: a scheduled function runs at world spawn, not where it was scheduled.
  const doorway = [Pos(10, 64, 10), Pos(10, 67, 10)] as const;

  const door = dp.group("door");
  const close = door.createFunction("close");
  close.build((ctx) => {
    ctx.fill(...doorway, Block.IRON_BLOCK);
  });

  door.public("open").build((ctx) => {
    ctx.fill(...doorway, Block.AIR);
    ctx.schedule().function_(dp.idOf(close), Time.seconds(3));
  });

  // Marks the first solid block within 32 blocks of where the caller looks.
  dp.public("raycast").build((ctx) => {
    steps.set(0);
    ctx.while(
      and(steps.lessThan(32), Detect.block(Pos.here(), Block.AIR)),
      () => steps.add(1),
      { advance: (e) => e.positioned(Pos.local(0, 0, 1)) },
    );

    // At least 2 blocks out, so it never lands on the caller.
    ctx.invoke(clamp, [steps, 2, 32], range);
    ctx.invoke(mark, { dist: range });
  });
});
