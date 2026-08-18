/**
 * Authoring checks for seed data, run before anything is written.
 *
 * These exist because the mistakes an author actually makes are silent: a
 * choice pointing at a mission that is not there does nothing, an
 * `enableChoice` item naming a choice id that does not exist never fires, and
 * a free mission sitting after a paid one makes a free player skip a scene
 * and play on out of order. None of these produce an error at runtime - the
 * game simply behaves slightly wrongly forever.
 *
 * Pure by design, and separate from seed.ts, so each rule can be tested
 * against a crafted story rather than only against the shipped data.
 */

export interface ValidatableChoice {
  id?: string;
  requiresItem?: string;
  givesItem?: string;
  nextMissionKey?: string;
}

export interface ValidatableMission {
  key: string;
  isFree?: boolean;
  givesItem?: string | null;
  /** Raw JSON from the seed file - narrowed by `choicesOf`, never trusted. */
  choices?: unknown;
}

export interface ValidatableItem {
  key: string;
  usage?: string | null;
  usageData?: unknown;
}

export interface ValidatableStory {
  key: string;
  items: ValidatableItem[];
  missions: ValidatableMission[];
}

export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

function choicesOf(mission: ValidatableMission): ValidatableChoice[] {
  return Array.isArray(mission.choices)
    ? (mission.choices as ValidatableChoice[])
    : [];
}

export function validateStory(story: ValidatableStory): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const definedItems = new Set(story.items.map((i) => i.key));
  const missionKeys = new Set(story.missions.map((m) => m.key));
  const choiceIds = new Set(
    story.missions.flatMap((m) =>
      choicesOf(m)
        .map((c) => c.id)
        .filter((id): id is string => Boolean(id))
    )
  );

  for (const mission of story.missions) {
    const where = `${story.key}/${mission.key}`;

    if (mission.givesItem && !definedItems.has(mission.givesItem)) {
      errors.push(
        `${where} grants item "${mission.givesItem}", which the story does not define.`
      );
    }

    for (const choice of choicesOf(mission)) {
      if (choice.requiresItem && !definedItems.has(choice.requiresItem)) {
        errors.push(
          `${where} choice "${choice.id}" requires item "${choice.requiresItem}", which the story does not define.`
        );
      }
      if (choice.givesItem && !definedItems.has(choice.givesItem)) {
        errors.push(
          `${where} choice "${choice.id}" grants item "${choice.givesItem}", which the story does not define.`
        );
      }
      if (choice.nextMissionKey && !missionKeys.has(choice.nextMissionKey)) {
        errors.push(
          `${where} choice "${choice.id}" leads to mission "${choice.nextMissionKey}", which the story does not define.`
        );
      }
    }
  }

  for (const item of story.items) {
    if (item.usage !== 'enableChoice') continue;

    const usageData = item.usageData as { enablesChoiceId?: string } | null;
    const enables = usageData?.enablesChoiceId;
    if (enables && !choiceIds.has(enables)) {
      errors.push(
        `${story.key} item "${item.key}" enables choice "${enables}", which no mission offers.`
      );
    }
  }

  // Free missions must be a contiguous prefix. Ordering is the array's own,
  // which is what seed.ts turns into sortOrder.
  const firstPaid = story.missions.findIndex((m) => !m.isFree);
  if (firstPaid !== -1) {
    for (const mission of story.missions.slice(firstPaid + 1)) {
      if (mission.isFree) {
        errors.push(
          `${story.key}/${mission.key} is free but follows a paid mission. Free missions must form a contiguous prefix, or a free player skips the paid one and plays on out of order.`
        );
      }
    }
  }

  if (story.missions.length > 0 && !story.missions.some((m) => m.isFree)) {
    warnings.push(
      `Story "${story.key}" has no free missions - it will be fully locked to new players.`
    );
  }

  return { errors, warnings };
}
