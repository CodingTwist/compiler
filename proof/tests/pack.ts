// The pack both modes run against: helix/spool code under test, nothing test-specific.
//
// Tests call these functions by name and read the result off the running game.
import {
  Block,
  ContextInt as i,
  Datapack,
  Display,
  EntityType,
  Husk,
  Range,
  ScoreTarget,
  Selector,
  math,
  quat,
  v26_3,
} from "helix";
import { defineMob } from "spool/plugins/mob";
import { DatapackFactory, defineModule } from "twine";

export const dp = new Datapack("proof", v26_3);

export const objective = "proof.sb";
const obj = dp.objective(objective);
const s = (name: string) => obj.score(ScoreTarget(name));

/** A minimal spool mob, so tests can summon one and watch it behave. */
export const golem = defineMob(Husk({}), Display(Block.STONE))
  .gesture("nod", { members: [0], pivot: [0, 0, 0], rotate: quat("x", 20) })
  .build("golem");
golem.register(dp);

dp.createFunction("tick", "tick").build((ctx) => golem.tick(ctx));
dp.public("wake").build((ctx) => ctx.call(golem.wake));

dp.public("compute_float32").build(() => {
  math`${s("#a")} * 1.5`.into(s("#out"));
});

dp.public("compute_overflow").build((ctx) => {
  ctx
    .execute()
    .storeResultScore(s("#out"))
    .run((c) => c.compute().defaultInteger(i.mul(i.score(s("#big")), i.score(s("#big")))));
});

// A score read twice, so the build writes it as a registered provider and the line names it.
dp.public("compute_interned").build(() => {
  math`${s("#r")} * ${s("#r")} * 0.5 + ${s("#q")}`.into(s("#out"));
});

// Chains of known cost, to check where the game stops one against helix's Sim.
const n = s("#n");
const add5 = dp.createFunction("chain/add5").build(() => {
  for (let k = 0; k < 5; k++) n.add(1);
});
dp.public("chain/plain").build(() => {
  for (let k = 0; k < 20; k++) n.add(1);
});
dp.public("chain/guarded").build((ctx) => {
  for (let k = 0; k < 20; k++) ctx.execute().ifScoreMatches(n, Range.atLeast(0)).run(() => n.add(1));
});
dp.public("chain/nested").build((ctx) => {
  for (let k = 0; k < 5; k++) ctx.call(add5);
});
const forked = Selector.allEntities().type(EntityType.MARKER).tag("proof.fork");
dp.public("chain/forked").build((ctx) => {
  for (let k = 0; k < 5; k++) ctx.execute().as(forked).run(() => n.add(1));
});

/** A twine module that counts its own ticks, so tests can switch it off and on in game. */
export const counter = defineModule(
  { name: "counter" },
  { onTick: () => s("#ticked").add(1) },
);
DatapackFactory.mount(dp, defineModule({ name: "app", imports: [counter] }, {}));
