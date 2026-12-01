// `AdvancementDef`: criteria, reward, parent and display for `dp.advancement`.
import { ItemValue, TextComponent } from "../item";
import type { Advancement, FunctionId } from "../resource.generated";
import type { Trigger } from "./trigger";

/** `display.frame` - the advancement's toast/tree shape. */
export type AdvancementFrame = "task" | "goal" | "challenge";

/** An advancement's `display` block. */
export interface AdvancementDisplay {
  title: TextComponent;
  description: TextComponent;
  icon: ItemValue;
  frame?: AdvancementFrame;
  showToast?: boolean;
  announceToChat?: boolean;
  hidden?: boolean;
  /** A texture path shown as the advancement tab's background (root advancements only). */
  background?: string;
}

/**
 * An advancement built from {@link Trigger}s plus an optional reward function.
 *
 * Usually hidden, with one criterion and a reward that revokes it to re-arm:
 *
 *   dp.advancement("zzz/item/wand/on_attack",
 *     Advancement().criterion("trigger", Trigger.playerHurtEntity(wand))
 *       .reward("mypack:zzz/item/wand/on_attack"));
 */
export class AdvancementDef {
  readonly criteria: Record<string, Trigger> = {};
  rewardFn?: string;
  rewardXp?: number;
  requirementGroups?: string[][];
  parentId?: string;
  displaySpec?: AdvancementDisplay;

  /** Adds a named criterion. */
  criterion(name: string, trigger: Trigger): this {
    this.criteria[name] = trigger;
    return this;
  }

  /** Set `rewards.function` to the function resource id (`<ns>:name`). */
  reward(functionId: string | FunctionId): this {
    this.rewardFn =
      typeof functionId === "string" ? functionId : functionId.render();
    return this;
  }

  /** Set `rewards.experience`: experience points given on completion. */
  experience(points: number): this {
    this.rewardXp = points;
    return this;
  }

  /**
   * Set `requirements`: the advancement is done when every group has one criterion done.
   * Without it, every criterion is needed. `anyOf()` is the one-group shorthand.
   */
  requirements(...groups: string[][]): this {
    this.requirementGroups = groups;
    return this;
  }

  /** Done when any one criterion is done (one `requirements` group of every criterion). */
  anyOf(): this {
    return this.requirements(Object.keys(this.criteria));
  }

  /** Set `parent` to another advancement's resource id (`<ns>:name`). */
  parent(advancementId: string | Advancement): this {
    this.parentId =
      typeof advancementId === "string"
        ? advancementId
        : advancementId.render();
    return this;
  }

  /** Set the `display` block (title/description/icon/frame/visibility). */
  display(spec: AdvancementDisplay): this {
    this.displaySpec = spec;
    return this;
  }
}
