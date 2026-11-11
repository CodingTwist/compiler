// A node in Minecraft's commands.json (Brigadier tree). Only fields we use are typed.
export interface BrigadierNode {
  type: "root" | "literal" | "argument";
  children?: Record<string, BrigadierNode>;
  parser?: string;
  /** Parser options; 26.4+ adds `context`, the loot context an inline value is checked against. */
  properties?: Record<string, unknown>;
  executable?: boolean;
  redirect?: string[];
}
