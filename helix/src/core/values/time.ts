import { CommandValue } from "./value";

type Unit = "t" | "s" | "d";

/**
 * A duration in ticks, seconds or days.
 *
 *   Time(20)            -> "20"   (ticks)
 *   Time.seconds(5)     -> "5s"
 *   Time.days(1)        -> "1d"
 */
export class TimeValue implements CommandValue {
  constructor(
    private readonly amount: number,
    private readonly unit: Unit,
  ) {}

  /** The duration in game ticks, rounded as `schedule` rounds it. */
  get ticks(): number {
    return Math.round(this.amount * { t: 1, s: 20, d: 24000 }[this.unit]);
  }

  render(): string {
    return this.unit === "t" ? `${this.amount}` : `${this.amount}${this.unit}`;
  }
}

export type Time = TimeValue;

/** A duration in ticks, e.g. `Time(20)`; `Time.seconds(5)` and `Time.days(1)` for other units. */
export const Time = Object.assign(
  (ticks: number): TimeValue => new TimeValue(ticks, "t"),
  {
    /** `n` ticks (20 per second). */
    ticks: (ticks: number): TimeValue => new TimeValue(ticks, "t"),
    /** `n` seconds (`5s`). */
    seconds: (seconds: number): TimeValue => new TimeValue(seconds, "s"),
    /** `n` in-game days (`1d`, 24000 ticks). */
    days: (days: number): TimeValue => new TimeValue(days, "d"),
  },
);
