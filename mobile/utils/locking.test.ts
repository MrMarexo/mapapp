import { describe, it, expect } from "vitest";
import {
  isChoiceLocked,
  isItemEffectLocked,
  resolveChoiceStep,
  classifyCompletion,
} from "./locking";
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

describe("resolveChoiceStep", () => {
  const gatedByItem: Choice = {
    id: "c_gated",
    text: "Unlock the case",
    requiresItem: "brass_key",
  };
  const open: Choice = { id: "c_open", text: "Walk away" };

  const enablerItem: Item = {
    key: "cathedral_key",
    name: "Cathedral key",
    description: "Heavy.",
    type: "permanent",
    usage: "enableChoice",
    usageData: { enablesChoiceId: "c_enabled" },
  };
  const enabled: Choice = { id: "c_enabled", text: "Open the side door" };

  it("advances when the mission has no choices at all", () => {
    expect(resolveChoiceStep([], [], [])).toEqual({ kind: "advance" });
  });

  it("offers the choices a player can actually take", () => {
    expect(resolveChoiceStep([open], [], [])).toEqual({
      kind: "choose",
      choices: [open],
    });
  });

  it("advances rather than trapping when every choice is gated behind a missing item", () => {
    expect(resolveChoiceStep([gatedByItem], [], [])).toEqual({ kind: "advance" });
  });

  it("offers a requiresItem choice once the player holds the item", () => {
    expect(resolveChoiceStep([gatedByItem], ["brass_key"], [])).toEqual({
      kind: "choose",
      choices: [gatedByItem],
    });
  });

  it("hides only the gated choice when another is open", () => {
    expect(resolveChoiceStep([gatedByItem, open], [], [])).toEqual({
      kind: "choose",
      choices: [open],
    });
  });

  it("advances when the only choice needs an enableChoice item the player lacks", () => {
    expect(resolveChoiceStep([enabled], [], [enablerItem])).toEqual({
      kind: "advance",
    });
  });

  it("offers an enableChoice choice once the player holds the enabling item", () => {
    expect(resolveChoiceStep([enabled], ["cathedral_key"], [enablerItem])).toEqual({
      kind: "choose",
      choices: [enabled],
    });
  });
});

describe("classifyCompletion", () => {
  const freeA: StoryMission = {
    key: "a",
    name: "First",
    sortOrder: 0,
    locked: false,
    lat: 49.2,
    lng: 16.6,
    initialZoom: 17.5,
    content: "c",
    puzzleNote: null,
    choices: [],
    requiresChoice: false,
    givesItem: null,
  };
  const freeB: StoryMission = { ...freeA, key: "b", name: "Second", sortOrder: 1 };
  const paidC: LockedMission = {
    key: "c",
    name: "Third",
    sortOrder: 2,
    locked: true,
  };

  it("reports more to come when an unlocked mission follows", () => {
    expect(classifyCompletion([freeA, freeB], "a")).toBe("more-to-come");
  });

  it("reports the paywall boundary on the last free mission of a paid story", () => {
    expect(classifyCompletion([freeA, freeB, paidC], "b")).toBe(
      "paywall-boundary"
    );
  });

  it("reports story complete on the last mission when nothing is locked", () => {
    expect(classifyCompletion([freeA, freeB], "b")).toBe("story-complete");
  });

  it("reports story complete for an owner who finished a paid story", () => {
    const ownedC: StoryMission = { ...freeA, key: "c", name: "Third", sortOrder: 2 };
    expect(classifyCompletion([freeA, freeB, ownedC], "c")).toBe(
      "story-complete"
    );
  });

  it("reports more to come from an earlier mission even when locked ones exist", () => {
    expect(classifyCompletion([freeA, freeB, paidC], "a")).toBe("more-to-come");
  });

  it("treats an unknown current mission as more to come, never a sales prompt", () => {
    expect(classifyCompletion([freeA, freeB, paidC], "nonexistent")).toBe(
      "more-to-come"
    );
  });

  it("treats an empty story as more to come", () => {
    expect(classifyCompletion([], "a")).toBe("more-to-come");
  });
});
