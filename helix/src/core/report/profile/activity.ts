// Splits a capture at each player change and mark, so a tick's cost reads next to what the player did.
import type {
  ProfileDump,
  ProfileDumpSpan,
  ProfileSpanReport,
  ProfileStretch,
} from "./types";

/** The capture's stretches between changes, oldest first; empty for dumps without segments. */
export function activityOf(
  raw: ProfileDump,
  analyze: (span: ProfileDumpSpan) => ProfileSpanReport,
): ProfileStretch[] {
  const changes = [...(raw.players ?? []), ...(raw.marks ?? [])].sort(
    (a, b) => a.tick - b.tick,
  );
  const ticks = raw.tickNs ?? [];
  return (raw.segments ?? []).map((seg, i, all) => {
    let peakTick = seg.from;
    for (let t = seg.from; t < seg.to; t++)
      if (ticks[t] > (ticks[peakTick] ?? -1)) peakTick = t;
    // A mark set after the last tick still belongs to the last stretch.
    const last = i === all.length - 1;
    return {
      from: seg.from,
      to: seg.to,
      avgNs: seg.ns / Math.max(seg.to - seg.from, 1),
      peakTick,
      peakNs: ticks[peakTick] ?? 0,
      changes: changes.filter(
        (c) => c.tick === seg.from || (last && c.tick >= seg.to),
      ),
      ...analyze(seg),
    };
  });
}
