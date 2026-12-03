import { Datapack, ScoreTarget } from "@helix-mc/helix";
import type {
  ExpressionNode,
  FunctionContext,
  FunctionRef,
  Objective,
} from "@helix-mc/helix";

/** Code emitted at a state's enter / tick / exit point. */
export type StateBody = (asCaller: FunctionContext) => void;

/** One state's hooks, all optional. */
export interface StateConfig {
  /** Runs once when the machine enters this state (and at load for the initial state). */
  onEnter?: StateBody;
  /** Runs every dispatch while in this state (gate the dispatch call for throttling). */
  onTick?: StateBody;
  /** Runs once as the machine leaves this state. */
  onExit?: StateBody;
}

interface Transition {
  from: string;
  to: string;
  when: ExpressionNode;
}

/**
 * A scoreboard state machine for quests, dialogue, puzzles and story flow.
 *
 * The dispatch is one if/elif chain, so a transition doesn't also run the new state in the same
 * tick. Call the returned dispatch from a module's `onTick`.
 */
export class StateMachine {
  private readonly states = new Map<string, StateConfig>();
  private readonly order: string[] = []; // declaration order -> stable ids
  private readonly transitions: Transition[] = [];
  private initialState?: string;

  private readonly obj: Objective;
  private readonly holder: ScoreTarget; // the live current-state value

  constructor(
    private readonly dp: Datapack,
    public readonly name: string,
    instance = `#${name}`,
  ) {
    this.obj = dp.objective(name);
    this.holder = ScoreTarget(instance);
  }

  /** The live current-state score. */
  private get cur() {
    return this.obj.score(this.holder);
  }

  /** Declare a state and its lifecycle bodies. */
  state(label: string, config: StateConfig = {}): this {
    if (this.states.has(label)) throw new Error(`Duplicate state "${label}"`);
    this.states.set(label, config);
    this.order.push(label);
    return this;
  }

  /** Set the state the machine starts in (seeded in `load`). */
  initial(label: string): this {
    this.initialState = label;
    return this;
  }

  /** A guarded transition: while in `from`, switch to `to` once `when` holds. */
  transition(from: string, to: string, when: ExpressionNode): this {
    this.transitions.push({ from, to, when });
    return this;
  }

  /** State id (1-based, so 0 reads as "unset" rather than a real state). */
  private id(label: string): number {
    const idx = this.order.indexOf(label);
    if (idx < 0) throw new Error(`Unknown state "${label}"`);
    return idx + 1;
  }

  /** A condition that holds while the machine is in `label` - for external gating. */
  is(label: string): ExpressionNode {
    return this.cur.equal(this.id(label));
  }

  /** Set the state to `label` and run its `onEnter` (the shared "become this state" step). */
  private enter(asCaller: FunctionContext, label: string): void {
    this.cur.set(this.id(label));
    this.states.get(label)!.onEnter?.(asCaller);
  }

  /**
   * Jumps to `label` now: runs the current `onExit`, sets the state, runs `label`'s `onEnter`. For
   * event-driven jumps outside the dispatch.
   */
  go(asCaller: FunctionContext, label: string): void {
    for (const from of this.order) {
      const onExit = this.states.get(from)!.onExit;
      if (onExit) asCaller.if(this.cur.equal(this.id(from)), onExit);
    }
    this.enter(asCaller, label);
  }

  /**
   * Emits the machine's load setup and tick dispatch, and returns the dispatch to call from
   * `onTick`.
   */
  build(): FunctionRef {
    if (this.initialState) {
      const init = this.initialState;
      this.dp.load((asServer) => this.enter(asServer, init));
    }
    const dispatch = this.dp.createFunction(`${this.name}/dispatch`);
    dispatch.build((asCaller) => this.dispatch(asCaller));
    return dispatch;
  }

  /**
   * Per-tick body: one if/elif chain over the states.
   *
   * The chain stops at the first match, so a transition can't also run the new state this tick.
   */
  private dispatch(asCaller: FunctionContext): void {
    const [first, ...rest] = this.order;
    if (first === undefined) return;
    let chain = asCaller.if(this.is(first), (asCallerInState) => this.runState(asCallerInState, first));
    for (const from of rest)
      chain = chain.elif(this.is(from), (asCallerInState) => this.runState(asCallerInState, from));
  }

  /** The body for one state: its `onTick`, then its transitions (first match wins). */
  private runState(asCaller: FunctionContext, from: string): void {
    const cfg = this.states.get(from)!;
    cfg.onTick?.(asCaller);
    const fire = (to: string) => (hit: FunctionContext) => {
      cfg.onExit?.(hit);
      this.enter(hit, to);
    };
    const [first, ...rest] = this.transitions.filter((transition) => transition.from === from);
    if (first === undefined) return;
    let chain = asCaller.if(first.when, fire(first.to));
    for (const transition of rest) chain = chain.elif(transition.when, fire(transition.to));
  }
}
