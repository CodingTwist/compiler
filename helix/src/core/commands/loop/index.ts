// `ctx.while(cond, body, opts)` and `ctx.repeat(n, body)`: loops as private recursive functions,
// written out in place instead when the pass count is fixed and the copies are small.
//
//   asCaller.repeat(3, (_asCallerLoop, i) => Selector.allPlayers().sendMessage([i]));
//   asCaller.repeat(3, (asCallerLoop, i) => asCallerLoop.say(`pass ${i}`), { unroll: true }); // i is a plain number
//   asCaller.while(applied.equal(1), () => sweep(), { max: 10 });
//   asCaller.while(Detect.block(Pos.here(), AIR), () => steps.remove(1), {
//     advance: (e) => e.positioned(Pos.local(0, 0, 0.5)),
//   }).else((asCallerElse) => asCallerElse.say("hit"));
// Both must be `export *`: they carry the ctx augmentations, which consumers only see through the barrel.
export * from "./node";
export * from "./build";
export * from "./while";
export * from "./repeat";
