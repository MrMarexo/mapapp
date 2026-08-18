import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  validateStory,
  type ValidatableStory,
} from '../src/lib/seedValidation.js';

const dataPath = path.join(__dirname, '../../public/mission-data.json');

interface SeedStory {
  key: string;
  title: string;
  city: string;
  centerLat: number;
  centerLng: number;
  allowedDiffMeters?: number;
  items: Array<{ key: string }>;
  missions: Array<{
    key: string;
    isFree?: boolean;
    givesItem?: string | null;
    choices?: Array<{ requiresItem?: string; givesItem?: string }>;
  }>;
}

function load(): { stories: SeedStory[] } {
  return JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
}

describe('seed data', () => {
  it('defines two stories with the expected mission and free counts', () => {
    const { stories } = load();
    expect(stories.map((s) => s.key)).toEqual(['brno-noir', 'prague-signal']);

    const brno = stories[0];
    expect(brno.missions).toHaveLength(7);
    expect(brno.missions.filter((m) => m.isFree)).toHaveLength(2);
    expect(brno.allowedDiffMeters).toBe(150);

    const prague = stories[1];
    expect(prague.missions).toHaveLength(3);
    expect(prague.missions.filter((m) => m.isFree)).toHaveLength(1);
    expect(prague.allowedDiffMeters).toBe(120);
  });

  it('gives every story a distinct centre and city', () => {
    const { stories } = load();
    const cities = stories.map((s) => s.city);
    expect(new Set(cities).size).toBe(cities.length);
    for (const story of stories) {
      expect(Number.isFinite(story.centerLat)).toBe(true);
      expect(Number.isFinite(story.centerLng)).toBe(true);
    }
  });

  it('resolves every item reference within the same story', () => {
    const { stories } = load();
    for (const story of stories) {
      const defined = new Set(story.items.map((i) => i.key));
      for (const mission of story.missions) {
        if (mission.givesItem) {
          expect(defined, `${story.key}/${mission.key} givesItem`).toContain(
            mission.givesItem
          );
        }
        for (const choice of mission.choices ?? []) {
          if (choice.requiresItem) {
            expect(defined, `${story.key}/${mission.key} requiresItem`).toContain(
              choice.requiresItem
            );
          }
          if (choice.givesItem) {
            expect(defined, `${story.key}/${mission.key} choice givesItem`).toContain(
              choice.givesItem
            );
          }
        }
      }
    }
  });

  it('gives every story at least one free mission', () => {
    const { stories } = load();
    for (const story of stories) {
      expect(story.missions.filter((m) => m.isFree).length).toBeGreaterThan(0);
    }
  });

  // The rules themselves are tested against crafted stories in
  // seedValidation.test.ts; this asserts the data we actually ship obeys them.
  it('passes every authoring rule the seeder enforces', () => {
    const { stories } = load();
    for (const story of stories) {
      const { errors } = validateStory(story as ValidatableStory);
      expect(errors, story.key).toEqual([]);
    }
  });

  it('carries no top-level keys the seeder does not read', () => {
    const raw = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
    expect(Object.keys(raw)).toEqual(['stories']);
  });
});
