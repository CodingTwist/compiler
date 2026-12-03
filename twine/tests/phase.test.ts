import { describe, expect, it } from "vitest";
import { makePhaseAllocator } from "../src/core/factory/phase";
import type { Node } from "../src/core/graph";

const node = (): Node => ({ meta: {} }) as unknown as Node;

describe("makePhaseAllocator", () => {
  it("keeps harmonic periods off each other's ticks", () => {
    const phaseOf = makePhaseAllocator();
    const gates = [20, 10, 5, 2].map((period) => [period, phaseOf(node(), period)] as const);
    for (let tick = 0; tick < 20; tick++) {
      const firing = gates.filter(([period, phase]) => tick % period === phase).length;
      // 2 fires on half the ticks, so it must share some; the rest never stack.
      expect(firing).toBeLessThanOrEqual(2);
    }
  });

  it("round-robins same-period modules and reuses a module's phase", () => {
    const phaseOf = makePhaseAllocator();
    const [first, second] = [node(), node()];
    expect([phaseOf(first, 20), phaseOf(second, 20)]).toEqual([0, 1]);
    expect(phaseOf(first, 20)).toBe(0);
  });

  it("uses explicit phases as-is", () => {
    const phaseOf = makePhaseAllocator();
    expect(phaseOf(node(), 20, 3)).toBe(3);
    expect(phaseOf(node(), 20, -1)).toBe(19);
  });
});
