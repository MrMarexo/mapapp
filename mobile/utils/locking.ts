/**
 * Pure predicates for the paywall's "hitting a locked door" mechanic. A free
 * player may legitimately hold an item, or have a choice offered, whose
 * effect lives on a mission they have not paid for - see
 * docs/story-sets-follow-ups.md, "Resolved decision: free players may hold
 * items for paid content". These functions only decide whether that door is
 * locked; they hold no opinion on what to show for it.
 *
 * Deliberately free of React, store and screen imports so they can be
 * unit-tested in isolation and reused wherever the same question comes up.
 */

import type { Choice, Item, StoryMission } from "@/types";

/**
 * True when `choice.nextMissionKey` names a mission in `missions` whose
 * `locked` is true. A choice with no `nextMissionKey` is not locked (it does
 * not lead anywhere paid). A `nextMissionKey` naming a mission absent from
 * `missions` is also not locked - a data typo should degrade to today's
 * behaviour rather than show a spurious paywall on content the player may
 * have already paid for.
 */
export function isChoiceLocked(
  choice: Choice,
  missions: StoryMission[]
): boolean {
  if (!choice.nextMissionKey) return false;

  const target = missions.find((m) => m.key === choice.nextMissionKey);
  if (!target) return false;

  return target.locked;
}

/**
 * True when `item.usage` is `enableChoice` and the choice it enables
 * (`item.usageData.enablesChoiceId`) lives on a mission whose `locked` is
 * true. Ownership is found by checking which mission's `choices` contains
 * that id - narrowing on the `choices` key's presence rather than on
 * `locked` itself, so the mission's real `locked` value (not the type
 * system's assumption about it) is what gets returned. A choice id found on
 * no mission at all is not locked, for the same degrade-safely reason as
 * `isChoiceLocked`.
 */
export function isItemEffectLocked(
  item: Item,
  missions: StoryMission[]
): boolean {
  if (item.usage !== "enableChoice") return false;

  const choiceId = item.usageData?.enablesChoiceId;
  if (!choiceId) return false;

  for (const mission of missions) {
    if (!("choices" in mission) || !mission.choices) continue;
    if (mission.choices.some((c) => c.id === choiceId)) {
      return mission.locked;
    }
  }

  return false;
}
