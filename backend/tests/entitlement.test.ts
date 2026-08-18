import { describe, it, expect } from 'vitest';
import {
  isMissionUnlocked,
  serializeMission,
  serializeItem,
  resolveCurrentMissionKey,
  type MissionRecord,
} from '../src/lib/entitlement.js';

function mission(key: string, isFree: boolean, sortOrder: number): MissionRecord {
  return {
    key,
    name: `Name ${key}`,
    sortOrder,
    isFree,
    lat: 49.2,
    lng: 16.6,
    initialZoom: 17.5,
    content: `Secret content for ${key}`,
    puzzleNote: `Secret hint for ${key}`,
    choices: [{ id: 'c1', text: 'Secret choice' }],
    requiresChoice: false,
    givesItem: 'secret_item',
  };
}

const free = { ownsFullGame: false };
const owner = { ownsFullGame: true };

describe('isMissionUnlocked', () => {
  it('unlocks free missions for everyone', () => {
    expect(isMissionUnlocked({ isFree: true }, free)).toBe(true);
  });

  it('locks paid missions without the full game', () => {
    expect(isMissionUnlocked({ isFree: false }, free)).toBe(false);
  });

  it('unlocks paid missions with the full game', () => {
    expect(isMissionUnlocked({ isFree: false }, owner)).toBe(true);
  });
});

describe('serializeMission', () => {
  it('withholds everything but name and position when locked', () => {
    const result = serializeMission(mission('paid', false, 4), free);

    expect(result).toEqual({
      key: 'paid',
      name: 'Name paid',
      sortOrder: 4,
      locked: true,
    });

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('Secret content');
    expect(serialized).not.toContain('Secret hint');
    expect(serialized).not.toContain('Secret choice');
    expect(serialized).not.toContain('secret_item');
    expect(serialized).not.toContain('49.2');
  });

  it('returns full content when unlocked by being free', () => {
    const result = serializeMission(mission('intro', true, 0), free);
    expect(result).toMatchObject({
      key: 'intro',
      locked: false,
      content: 'Secret content for intro',
      lat: 49.2,
      givesItem: 'secret_item',
    });
  });

  it('returns full content when unlocked by ownership', () => {
    const result = serializeMission(mission('paid', false, 4), owner);
    expect(result).toMatchObject({ key: 'paid', locked: false });
  });
});

describe('resolveCurrentMissionKey', () => {
  const missions = [
    mission('a', true, 0),
    mission('b', true, 1),
    mission('c', false, 2),
    mission('d', false, 3),
  ];

  it('starts a fresh player on the first unlocked mission', () => {
    expect(resolveCurrentMissionKey(missions, null, free)).toBe('a');
  });

  it('keeps a stored key that is still unlocked', () => {
    expect(resolveCurrentMissionKey(missions, 'b', free)).toBe('b');
  });

  it('clamps a stored key that is now locked to the last unlocked mission', () => {
    expect(resolveCurrentMissionKey(missions, 'd', free)).toBe('b');
  });

  it('clamps an unknown stored key to the last unlocked mission', () => {
    expect(resolveCurrentMissionKey(missions, 'nonexistent', free)).toBe('b');
  });

  it('keeps a paid stored key for an owner', () => {
    expect(resolveCurrentMissionKey(missions, 'd', owner)).toBe('d');
  });

  it('returns null when nothing is unlocked', () => {
    const allPaid = [mission('x', false, 0), mission('y', false, 1)];
    expect(resolveCurrentMissionKey(allPaid, null, free)).toBeNull();
    expect(resolveCurrentMissionKey(allPaid, 'x', free)).toBeNull();
  });

  it('returns null for an empty story', () => {
    expect(resolveCurrentMissionKey([], null, owner)).toBeNull();
  });
});

describe('serializeItem', () => {
  const clueItem = {
    key: 'encrypted_note',
    name: 'Encrypted note',
    description: 'Covered in ciphertext.',
    type: 'permanent',
    usage: 'showClue',
    usageData: { clueText: 'Plot-bearing secret.' },
  };

  function granting(missionKey: string, isFree: boolean): MissionRecord {
    return { ...mission(missionKey, isFree, 0), givesItem: 'encrypted_note' };
  }

  it('keeps clueText when a free mission grants the item', () => {
    const result = serializeItem(clueItem, [granting('free_one', true)], free);
    expect(result.usageData).toEqual({ clueText: 'Plot-bearing secret.' });
  });

  it('withholds clueText when only a paid mission grants the item', () => {
    const result = serializeItem(clueItem, [granting('paid_one', false)], free);
    expect(result.usageData).toEqual({});
  });

  it('keeps clueText for an owner even when the grant is paid', () => {
    const result = serializeItem(clueItem, [granting('paid_one', false)], owner);
    expect(result.usageData).toEqual({ clueText: 'Plot-bearing secret.' });
  });

  it('keeps the rest of usageData when clueText is withheld', () => {
    const mixed = {
      ...clueItem,
      usageData: { clueText: 'Secret.', searchRadiusBonus: 50 },
    };
    const result = serializeItem(mixed, [granting('paid_one', false)], free);
    expect(result.usageData).toEqual({ searchRadiusBonus: 50 });
  });

  it('keeps clueText when a free mission choice grants the item', () => {
    const viaChoice: MissionRecord = {
      ...mission('free_one', true, 0),
      givesItem: null,
      choices: [{ id: 'c1', text: 'Take it', givesItem: 'encrypted_note' }],
    };
    const result = serializeItem(clueItem, [viaChoice], free);
    expect(result.usageData).toEqual({ clueText: 'Plot-bearing secret.' });
  });

  it('withholds clueText when no mission grants the item at all', () => {
    const result = serializeItem(clueItem, [mission('free_one', true, 0)], free);
    expect(result.usageData).toEqual({});
  });

  it('leaves an item without usageData untouched', () => {
    const plain = { ...clueItem, usage: null, usageData: null };
    const result = serializeItem(plain, [granting('paid_one', false)], free);
    expect(result.usageData).toBeNull();
  });

  it('never mutates the item it is given', () => {
    const original = { ...clueItem, usageData: { clueText: 'Secret.' } };
    serializeItem(original, [granting('paid_one', false)], free);
    expect(original.usageData).toEqual({ clueText: 'Secret.' });
  });
});
