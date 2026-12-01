// Encodes and decodes the playground's files in a URL hash. `#files=` holds a JSON
// map of file name to source; old `#code=` links hold one file, read as main.ts.
// Both are base64url of UTF-8, so they survive in a hash without escaping.
// plugins/compile-helix.mjs writes the same format for "Open in playground" links.
import { ENTRY } from "./bundle.mjs";

const fromB64 = (s: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
      c.charCodeAt(0),
    ),
  );

const toB64 = (s: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** The files in a `#files=` or `#code=` hash, or null when it has neither or is corrupt. */
export function decodeShare(hash: string): Record<string, string> | null {
  try {
    const files = /[#&]files=([^&]+)/.exec(hash);
    if (files) return JSON.parse(fromB64(files[1]));
    const code = /[#&]code=([^&]+)/.exec(hash);
    if (code) return { [ENTRY]: fromB64(code[1]) };
  } catch {}
  return null;
}

/** A `files=...` hash payload for `files`. */
export const encodeShare = (files: Record<string, string>) =>
  `files=${toB64(JSON.stringify(files))}`;
