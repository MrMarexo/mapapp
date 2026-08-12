import { describe, it, expect } from "vitest";
import { isChoiceLocked, isItemEffectLocked } from "./locking";
import type { Choice, Item, LockedMission, StoryMission } from "@/types";

/**
 * The server never sends `choices` for a locked mission (see
 * backend/src/lib/entitlement.ts) - a genuine `LockedMission` value is
 * exactly the four fields below. This extension exists only so a test can
 * exercise the "found on a mission whose `locked` is true" branch of
 * `isItemEffectLocked` without an `as` cast: it is a distinct, wider type,
 * assignable to `LockedMission` (and therefore to `StoryMission`) because
 * extra properties on a non-literal value never trigger excess-property
 * checks.
 */
interface LockedMissionWithChoices extends LockedMission {
  choices: Choice[];
}

const unlockedMission: StoryMission = {
  key: "spilberk",
  name: "Spilberk Castle",
  sortOrder: 0,
  locked: false,
  lat: 49.1,
  lng: 16.6,
  initialZoom: 17,
  content: "Investigate the fortress.",
  requiresChoice: true,
  choices: [
    { id: "follow_money", text: "Follow the money", nextMissionKey: "zelnak" },
  ],
};

const lockedMission: StoryMission = {
  key: "petrov",
  name: "Petrov Hill",
  sortOrder: 1,
  locked: true,
};

const missions: StoryMission[] = [unlockedMission, lockedMission];

describe("isChoiceLocked", () => {
  it("is true for a choice targeting a locked mission", () => {
    const choice: Choice = {
      id: "ask_witnesses",
      text: "Ask the witnesses",
      nextMissionKey: "petrov",
    };
    expect(isChoiceLocked(choice, missions)).toBe(true);
  });

  it("is false for a choice targeting an unlocked mission", () => {
    const choice: Choice = {
      id: "follow_money",
      text: "Follow the money",
      nextMissionKey: "spilberk",
    };
    expect(isChoiceLocked(choice, missions)).toBe(false);
  });

  it("is false for a choice with no nextMissionKey", () => {
    const choice: Choice = {
      id: "watch_and_wait",
      text: "Watch and wait",
    };
    expect(isChoiceLocked(choice, missions)).toBe(false);
  });

  it("is false for a choice naming a mission absent from the list", () => {
    const choice: Choice = {
      id: "typo_choice",
      text: "Go somewhere",
      nextMissionKey: "atlantis",
    };
    expect(isChoiceLocked(choice, missions)).toBe(false);
  });
});

describe("isItemEffectLocked", () => {
  it("is true for an enableChoice item whose choice lives on a locked mission", () => {
    const lockedWithHiddenChamber: LockedMissionWithChoices = {
      key: "petrov",
      name: "Petrov Hill",
      sortOrder: 1,
      locked: true,
      choices: [{ id: "hidden_chamber", text: "Enter the hidden chamber" }],
    };
    const missionsWithHiddenChoice: StoryMission[] = [
      unlockedMission,
      lockedWithHiddenChamber,
    ];
    const item: Item = {
      key: "cathedral_key",
      name: "Cathedral Key",
      description: "Opens a hidden chamber.",
      type: "permanent",
      usage: "enableChoice",
      usageData: { enablesChoiceId: "hidden_chamber" },
    };

    expect(isItemEffectLocked(item, missionsWithHiddenChoice)).toBe(true);
  });

  it("is false for an enableChoice item whose choice lives on an unlocked mission", () => {
    const item: Item = {
      key: "map_fragment",
      name: "Map Fragment",
      description: "Reveals a path.",
      type: "permanent",
      usage: "enableChoice",
      usageData: { enablesChoiceId: "follow_money" },
    };

    expect(isItemEffectLocked(item, missions)).toBe(false);
  });

  it("is false for a non-enableChoice item", () => {
    const item: Item = {
      key: "magnifying_glass",
      name: "Magnifying Glass",
      description: "Broadens the search radius.",
      type: "consumable",
      usage: "broadenSearch",
      usageData: { searchRadiusBonus: 50 },
    };

    expect(isItemEffectLocked(item, missions)).toBe(false);
  });

  it("is locked when the id is found nowhere but a locked mission exists - the cathedral_key case", () => {
    // Locked missions carry no `choices` at all, so this is exactly what a
    // free-tier client's story payload looks like for cathedral_key /
    // hidden_chamber / the paid petrov: `missions` here already contains
    // `lockedMission` with no choices field, so the search cannot find
    // "hidden_chamber" anywhere - yet it must still resolve to locked,
    // because a locked mission is present to have hidden it.
    const item: Item = {
      key: "cathedral_key",
      name: "Cathedral Key",
      description: "Opens a hidden chamber.",
      type: "permanent",
      usage: "enableChoice",
      usageData: { enablesChoiceId: "hidden_chamber" },
    };

    expect(isItemEffectLocked(item, missions)).toBe(true);
  });

  it("is false for an item whose enablesChoiceId matches no choice, when there is no locked mission to have hidden it", () => {
    // No locked mission anywhere in the story means every mission's choices
    // were searchable, so an unfindable id is a genuine typo, not a paywall.
    const noLockedMissions: StoryMission[] = [unlockedMission];
    const item: Item = {
      key: "cathedral_key",
      name: "Cathedral Key",
      description: "Opens a hidden chamber.",
      type: "permanent",
      usage: "enableChoice",
      usageData: { enablesChoiceId: "nonexistent_choice" },
    };

    expect(isItemEffectLocked(item, noLockedMissions)).toBe(false);
  });
});
