import { Range } from "@helix-mc/helix";
import type { FunctionRef } from "@helix-mc/helix";
import type { PlayerMotionInternals } from "./context";

/**
 * `store/{x,y,z}`: writes each axis as 32 bit flags (`#x.0` .. `#x.31`).
 *
 * The enchantment can only test "is this score 1" and apply a fixed push, so each bit gets
 * a
 * push of `0.0001 * 2^bit`, and the set bits add up to the value.
 *
 * Bit 31 is the sign: if negative, set it and add 2^31-1. Bits 30..1 are set by subtracting
 * 2^bit when the value is big enough. Bit 0 is what's left.
 */
export function defineStore(internals: PlayerMotionInternals): void {
  const { storeBit, dummyScore, fStoreX, fStoreY, fStoreZ } = internals;

  const defineAxis = (fn: FunctionRef, axis: string) => {
    const value = dummyScore(`#${axis}`);
    fn.build((asPlayer) => {
      // Clear bits 0..30, set bit 31 = 0 (as the run target so it's one execute).
      const clear = asPlayer.execute();
      for (let bit = 0; bit <= 30; bit++)
        clear.storeResultScore(storeBit(`#${axis}.${bit}`));
      clear.run(() => storeBit(`#${axis}.31`).set(0));

      asPlayer
        .execute()
        .ifScoreMatches(value, new Range(0, 0))
        .run((asPlayerZero) => asPlayerZero.return_(1));

      // Sign bit: if negative, flag bit 31 and add 2^31-1 to make it positive.
      asPlayer
        .execute()
        .storeSuccessScore(storeBit(`#${axis}.31`))
        .ifScoreMatches(value, new Range(undefined, -1))
        .run(() => value.add(2147483647));

      // Bits 30..1: subtract the power of two when present, recording the bit.
      for (let bit = 30; bit >= 1; bit--) {
        const pow = 2 ** bit;
        asPlayer
          .execute()
          .storeSuccessScore(storeBit(`#${axis}.${bit}`))
          .ifScoreMatches(value, new Range(pow, undefined))
          .run(() => value.remove(pow));
      }
      // Bit 0: whatever remains (1) is the lowest bit.
      asPlayer
        .execute()
        .ifScoreMatches(value, new Range(1, undefined))
        .run(() => storeBit(`#${axis}.0`).set(1));
    });
  };

  defineAxis(fStoreX, "x");
  defineAxis(fStoreY, "y");
  defineAxis(fStoreZ, "z");
}
