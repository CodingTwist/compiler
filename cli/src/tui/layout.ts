// Terminal layout helpers shared by the TUI views: the size and fitting text to it.
import { useStdout } from "ink";
import { useEffect, useState } from "react";

/** The terminal's columns and rows, re-rendering when it resizes. */
export function useSize(): { width: number; height: number } {
  const { stdout } = useStdout();
  const read = () => ({
    width: stdout.columns ?? 100,
    height: stdout.rows ?? 30,
  });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const resize = () => setSize(read());
    stdout.on("resize", resize);
    return () => void stdout.off("resize", resize);
  }, [stdout]);
  return size;
}

/** Cuts `text` to `width` columns, ending in … when it was longer. */
export const fit = (text: string, width: number) =>
  text.length > width ? `${text.slice(0, Math.max(width - 1, 0))}…` : text;
