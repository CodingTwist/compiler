// The pack both modes run against: helix/spool code under test, nothing test-specific.
//
// Tests call these functions by name and read the result off the running game.
import {
  Block,
  ContextInt as i,
  Datapack,
  Display,
  Husk,
  ScoreTarget,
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

/** A twine module that counts its own ticks, so tests can switch it off and on in game. */
export const counter = defineModule(
  { name: "counter" },
  { onTick: () => s("#ticked").add(1) },
);
DatapackFactory.mount(dp, defineModule({ name: "app", imports: [counter] }, {}));
