import type { CommandValue } from "./value";

/**
 * A scoreboard team. Create one with `dp.team(name, opts)`; `Team.of(name)` names a team made
 * elsewhere, like a server's.
 */
export class Team implements CommandValue {
  private constructor(readonly name: string) {}

  /** The team `name`, without creating it. */
  static of(name: string): Team {
    return new Team(name);
  }

  render(): string {
    return this.name;
  }
}
