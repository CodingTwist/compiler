// A short stable hash for build-time version stamps.

/** A stable 32-bit hash of `text` (FNV-1a), small enough for a score. */
export const hashOf = (text: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h | 0;
};
