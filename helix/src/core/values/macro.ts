import { CommandValue } from "./value";

/** The `$(name)` placeholder a `dp.macro` body reads its arg `name` as. */
export function macroArg(name: string): CommandValue {
  const token = `$(${name})`;
  return { render: () => token, toString: () => token } as CommandValue;
}
