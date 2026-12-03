// Lowers `AdvancementDef`/`Trigger` input to advancement JSON for a version.
import type { VersionProfile } from "../../../../versions/profile";
import { AdvancementDef, CriterionJson } from "../../../values/advancement";
import type { ItemValue } from "../../../values/item";
import { componentsJson } from "../item/forms";
import { textJson } from "../item/text";
import { criterionJson } from "./criterion";

export { criterionJson };

/** `display.icon`: the item id, plus its components when it has any. */
function iconJson(
  icon: ItemValue,
  version: VersionProfile,
): Record<string, unknown> {
  const components = componentsJson(icon.state, version);
  return Object.keys(components).length
    ? { id: icon.baseId(), components }
    : { id: icon.baseId() };
}

/** The advancement file JSON for `def` on `version`. */
export function advancementJson(
  def: AdvancementDef,
  version: VersionProfile,
): Record<string, unknown> {
  const criteria: Record<string, CriterionJson> = {};
  for (const [name, trigger] of Object.entries(def.criteria)) {
    criteria[name] = criterionJson(trigger, version);
  }
  const out: Record<string, unknown> = { criteria };
  if (def.parentId !== undefined) out.parent = def.parentId;
  if (def.displaySpec) {
    const display = def.displaySpec;
    out.display = {
      icon: iconJson(display.icon, version),
      title: textJson(display.title),
      description: textJson(display.description),
      frame: display.frame ?? "task",
      show_toast: display.showToast ?? true,
      announce_to_chat: display.announceToChat ?? true,
      hidden: display.hidden ?? false,
      ...(display.background !== undefined ? { background: display.background } : {}),
    };
  }
  if (def.requirementGroups) out.requirements = def.requirementGroups;
  const rewards: Record<string, unknown> = {};
  if (def.rewardXp !== undefined) rewards.experience = def.rewardXp;
  if (def.rewardFn !== undefined) rewards.function = def.rewardFn;
  if (Object.keys(rewards).length) out.rewards = rewards;
  return out;
}
