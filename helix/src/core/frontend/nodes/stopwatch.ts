// A real-time stopwatch: restart it, then read how long has passed into a score.
//
//   const watch = dp.stopwatch("tick");
//   watch.restart();
//   elapsed.scaled(Unit.MS).set(watch);   // milliseconds since the restart
import type { FunctionContext } from "../context";
import { IdValue } from "../../values/id";
import { emitInto } from "./item-slot";

/** A stopwatch (`/stopwatch`) that counts real time, not ticks; get one from `dp.stopwatch`. */
export class Stopwatch extends IdValue {
  // Makes the class nominal, so a plain Id can't be passed where a stopwatch is expected.
  declare private readonly brand: "stopwatch";

  /** Starts it again from zero. */
  restart(asCaller?: FunctionContext): void {
    emitInto(asCaller, "Stopwatch.restart").stopwatch().restart(this);
  }

  /** `stopwatch query` in seconds times `scale`, as the command's result. @internal */
  emitGet(asCaller: FunctionContext, scale?: number): void {
    asCaller.stopwatch().query(this, scale);
  }
}
