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
  const components = componentsJson(icon.s, version);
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
    const d = def.displaySpec;
    out.display = {
      icon: iconJson(d.icon, version),
      title: textJson(d.title),
      description: textJson(d.description),
      frame: d.frame ?? "task",
      show_toast: d.showToast ?? true,
      announce_to_chat: d.announceToChat ?? true,
      hidden: d.hidden ?? false,
      ...(d.background !== undefined ? { background: d.background } : {}),
    };
  }
  if (def.requirementGroups) out.requirements = def.requirementGroups;
  const rewards: Record<string, unknown> = {};
  if (def.rewardXp !== undefined) rewards.experience = def.rewardXp;
  if (def.rewardFn !== undefined) rewards.function = def.rewardFn;
  if (Object.keys(rewards).length) out.rewards = rewards;
  return out;
}
