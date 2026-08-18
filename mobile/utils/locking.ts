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
 * What finishing the current mission means for this player.
 *
 * "Last unlocked" is not "last in the story": for a player without the full
 * game it is the paywall boundary, and telling them they finished the story
 * there would be untrue. An unknown current mission degrades to
 * `more-to-come` - never invent a sales moment from a state we cannot place.
 */
export type CompletionKind =
  | "more-to-come"
  | "paywall-boundary"
  | "story-complete";

export function classifyCompletion(
  missions: StoryMission[],
  currentMissionKey: string | null
): CompletionKind {
  const unlocked = missions.filter((m) => !m.locked);
  if (unlocked.length === 0) return "more-to-come";

  const isLastUnlocked =
    unlocked[unlocked.length - 1].key === currentMissionKey;
  if (!isLastUnlocked) return "more-to-come";

  return missions.some((m) => m.locked) ? "paywall-boundary" : "story-complete";
}

/** What a mission's choices mean for the player standing on it. */
export type ChoiceStep =
  | { kind: "choose"; choices: Choice[] }
  | { kind: "advance" };

/**
 * Decides what happens once a mission is completed: offer the choices the
 * player can actually take, or move on.
 *
 * A choice is takeable when the player holds its `requiresItem`, or holds the
 * `enableChoice` item that unlocks it, or is gated by neither.
 *
 * Crucially, choices existing is not the same as choices being available. A
 * mission whose choices are *all* gated behind items the player lacks used to
 * leave them stuck on a completed mission with no way forward - the modal
 * never opened and nothing advanced. Such a mission resolves to `advance`,
 * exactly as one with no choices at all does.
 */
export function resolveChoiceStep(
  choices: Choice[],
  playerItems: string[],
  items: Item[]
): ChoiceStep {
  const available = choices.filter((choice) => {
    if (choice.requiresItem) {
      return playerItems.includes(choice.requiresItem);
    }

    const itemThatEnables = items.find(
      (item) =>
        item.usage === "enableChoice" &&
        item.usageData?.enablesChoiceId === choice.id
    );
    if (itemThatEnables) {
      return playerItems.includes(itemThatEnables.key);
    }

    return true;
  });

  if (available.length === 0) return { kind: "advance" };
  return { kind: "choose", choices: available };
}

/**
 * True when `item.usage` is `enableChoice` and the choice it enables
 * (`item.usageData.enablesChoiceId`) lives on a mission whose `locked` is
 * true. Ownership is found by checking which mission's `choices` contains
 * that id - narrowing on the `choices` key's presence rather than on
 * `locked` itself, so the mission's real `locked` value (not the type
 * system's assumption about it) is what gets returned.
 *
 * When the id is not found on any mission in the list, that is NOT the same
 * "typo, degrade safely" situation as `isChoiceLocked`'s missing-mission
 * case. A locked mission carries no `choices` at all (see
 * backend/src/lib/entitlement.ts) - every mission whose choices we could
 * actually search was, by definition, unlocked. So an id findable nowhere
 * has only two possible explanations: it is a genuine typo (the story
 * contains no locked missions at all, so nothing was hidden from this
 * search), or it lives on one of the missions this search could not see
 * into (the story does contain a locked mission). Do not "simplify" this to
 * `return false` - that reintroduces the exact bug this predicate exists to
 * fix: an `enableChoice` item whose door is a locked mission (e.g.
 * `cathedral_key` / `hidden_chamber` / the paid `petrov`) would silently
 * read as "not locked" again.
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

  // Not found anywhere searchable. If the story has no locked missions,
  // everything was searchable and this is a typo - not locked. If the story
  // does have a locked mission, the id must live there, invisible to us -
  // locked.
  return missions.some((m) => m.locked);
}
