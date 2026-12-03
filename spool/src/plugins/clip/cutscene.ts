/**
 * Combines {@link Clip}s and events (camera, sound, titles) on one timeline, played from
 * one call.
 *
 *   const intro = dp.cutscene("intro")
 *     .add(doorOpen, { at: 0 })
 *     .add(camPan,   { at: 0 })
 *     .at(40, (asCaller) => asCaller.playsound(...))
 *     .add(doorClose, { at: 200 });
 *   dp.public("start_intro").build((asCaller) => intro.play(asCaller));
 */
import { FunctionId, Time } from "@helix-mc/helix";
import { FunctionNode } from "@helix-mc/helix/internal";
import type { Datapack, FunctionContext, Selector, Vec3 } from "@helix-mc/helix";
import { Clip } from "./clip";
import type { Keyframe } from "./value";

type Emit = (asCaller: FunctionContext) => void;

export class Cutscene {
  private readonly entries: { clip: Clip; at: number }[] = [];
  private readonly events = new Map<number, Emit[]>();
  private camSeq = 0;
  // Resolved function path, in the caller's group.
  private readonly name: string;

  constructor(
    private readonly dp: Datapack,
    private readonly label: string,
  ) {
    this.name = dp.functionName(label);
  }

  /** Place `clip` on the master timeline starting at tick `at` (default 0). */
  add(clip: Clip, opts: { at?: number } = {}): this {
    clip.markForCutscene();
    this.entries.push({ clip, at: Math.max(0, Math.round(opts.at ?? 0)) });
    return this;
  }

  /** Run `event`'s commands at master tick `tick` (sound, title, anything). */
  at(tick: number, event: Emit): this {
    const at = Math.max(0, Math.round(tick));
    (this.events.get(at) ?? this.events.set(at, []).get(at)!).push(event);
    return this;
  }

  /**
   * Moves `viewer` along a path from tick `at`, as a `tp` clip. Assumes a spectator-style
   * camera.
   */
  camera(
    viewer: Selector,
    keys: readonly Keyframe<Vec3>[],
    opts: { at?: number } = {},
  ): this {
    const cam = new Clip(this.dp, `${this.label}/cam_${this.camSeq++}`).tp(
      viewer,
      keys,
    );
    return this.add(cam, opts);
  }

  /** Emit the master schedule that drives the whole sequence. */
  play(asCaller: FunctionContext): void {
    this.dp.functionAt(`${this.name}/play`).build((asScene) => {
      this.entries.forEach((entry) => entry.clip.scheduleInto(asScene, entry.at));
      for (const [tick, events] of this.events) {
        if (tick === 0) {
          events.forEach((event) => event(asScene));
        } else {
          const id = `${this.name}/event_${tick}`;
          this.dp.functionAt(id).build((asEvent) => events.forEach((event) => event(asEvent)));
          asScene.schedule().function_(
            FunctionId(`${this.dp.name}:${id}`),
            Time(tick),
          );
        }
      }
    });
    asCaller.emit(new FunctionNode(`${this.name}/play`));
  }
}
