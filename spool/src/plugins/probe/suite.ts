import {
  Color,
  Datapack,
  Detect,
  detect,
  FunctionContext,
  FunctionRef,
  Range,
  Score,
  ScoreTarget,
  Selector,
  Time,
  text,
} from "@helix-mc/helix";
import type { Detector } from "@helix-mc/helix";

/** One in-game test: do something, wait, then check the world says what it should. */
export interface ProbeCase {
  /** Put the world into the state under test. Omit for a case that only observes. */
  setup?(asCaller: FunctionContext): void;
  /** Ticks between `setup` and the check - long enough for whatever is being tested to happen. */
  after?: number;
  /** The condition that must hold. Any {@link Detector}, so `Detect.all(...)` composes. */
  expect: Detector;
  /** Undoes `setup`. Always runs after the check. */
  teardown?(asCaller: FunctionContext): void;
}

export interface ProbeOptions {
  /** When `false`, emits nothing at all. Pass the build's dev flag. */
  enabled?: boolean;
  /** Function-path prefix. Defaults to `probe`, i.e. `/function <ns>:probe/run`. */
  name?: string;
}

const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

/**
 * In-game tests, run with `/function <ns>:probe/run`.
 *
 * Each case runs `setup`, waits `after` ticks, checks `expect`, then `teardown`. Cases run
 * one
 * after another so they never share the world. Results go to chat. Nothing runs on load or
 * tick.
 */
export class Suite {
  private readonly enabled: boolean;
  private readonly root: string;
  private readonly cases: { name: string; spec: ProbeCase }[] = [];

  constructor(
    private readonly dp: Datapack,
    opts: ProbeOptions = {},
  ) {
    this.enabled = opts.enabled ?? true;
    this.root = opts.name ?? "probe";
  }

  /** Add a case. No-op (and nothing retained) when the suite is disabled. */
  case(name: string, spec: ProbeCase): this {
    if (this.enabled) this.cases.push({ name, spec });
    return this;
  }

  /**
   * Emits the suite and returns `<root>/run`, or `undefined` if disabled or empty. Call
   * once, after every `case`.
   */
  run(): FunctionRef | undefined {
    if (!this.cases.length) return undefined;

    const obj = this.dp.objective("Probe");
    const ok = obj.score(ScoreTarget("#ok"));
    const passed = obj.score(ScoreTarget("#passed"));
    const total = this.cases.length;

    const report = this.dp.createFunction(`${this.root}/report`);
    report.build(() => {
      Selector.allPlayers().sendMessage([
        text("[probe] ").color(Color.GRAY),
        passed,
        text(`/${total} passed`),
      ]);
    });

    // Refs first, bodies second: each check schedules the *next* case's setup.
    const fns = this.cases.map(({ name, spec }) => {
      const path = `${this.root}/${slug(name)}`;
      return {
        name,
        spec,
        setup: this.dp.createFunction(`${path}/setup`),
        check: this.dp.createFunction(`${path}/check`),
      };
    });

    fns.forEach((test, i) => {
      test.setup.build((asCaller) => {
        test.spec.setup?.(asCaller);
        this.dp.after(asCaller, Time(test.spec.after ?? 1), test.check);
      });

      test.check.build((asCaller) => {
        // `store success` with no `run` gives both pass and fail from one detector, so no
        // negation is needed.
        const chain = asCaller.execute().storeSuccessScore(ok);
        test.spec.expect(chain);
        chain.done();

        this.result(asCaller, ok, passed, test.name);
        test.spec.teardown?.(asCaller);

        const next = fns[i + 1]?.setup ?? report;
        this.dp.after(asCaller, Time(1), next);
      });
    });

    const entry = this.dp.public(`${this.root}/run`);
    entry.build(() => {
      passed.set(0);
      fns[0].setup.run();
    });
    return entry;
  }

  private result(
    asCaller: FunctionContext,
    ok: Score,
    passed: Score,
    name: string,
  ): void {
    detect(asCaller, Detect.score(ok, Range.exactly(1)), () => {
      Selector.allPlayers().sendMessage([
        text("[PASS] ").color(Color.GREEN),
        text(name),
      ]);
      passed.add(1);
    });
    detect(asCaller, Detect.score(ok, Range.exactly(0)), () => {
      Selector.allPlayers().sendMessage([
        text("[FAIL] ").color(Color.RED),
        text(name),
      ]);
    });
  }
}
