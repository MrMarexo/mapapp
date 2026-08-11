import { describe, it, expect } from 'vitest';
import {
  isMissionUnlocked,
  serializeMission,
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
