// `ctx.while(cond, body, opts)` and `ctx.repeat(n, body)`: loops as private recursive functions,
// written out in place instead when the pass count is fixed and the copies are small.
//
//   ctx.repeat(3, (c, i) => Selector.allPlayers().sendMessage([i]));
//   ctx.repeat(3, (c, i) => c.say(`pass ${i}`), { unroll: true }); // i is a plain number
//   ctx.while(applied.equal(1), () => sweep(), { max: 10 });
//   ctx.while(Detect.block(Pos.here(), AIR), () => steps.remove(1), {
//     advance: (e) => e.positioned(Pos.local(0, 0, 0.5)),
//   }).else((c) => c.say("hit"));
// Both must be `export *`: they carry the ctx augmentations, which consumers only see through the barrel.
export * from "./node";
export * from "./build";
export * from "./while";
export * from "./repeat";
