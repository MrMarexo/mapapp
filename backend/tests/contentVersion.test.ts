import { describe, it, expect } from 'vitest';
import { contentVersionOf } from '../src/lib/contentVersion.js';

const t = (iso: string) => ({ updatedAt: new Date(iso) });

describe('contentVersionOf', () => {
  it('uses the story timestamp when it is the newest', () => {
    expect(
      contentVersionOf(t('2026-03-02T10:00:00.000Z'), [t('2026-01-01T00:00:00.000Z')], [])
    ).toBe('2026-03-02T10:00:00.000Z');
  });

  it('uses a mission timestamp when a mission is newer than the story', () => {
    expect(
      contentVersionOf(t('2026-01-01T00:00:00.000Z'), [t('2026-05-05T12:00:00.000Z')], [])
    ).toBe('2026-05-05T12:00:00.000Z');
  });

  it('uses an item timestamp when an item is newest', () => {
    expect(
      contentVersionOf(
        t('2026-01-01T00:00:00.000Z'),
        [t('2026-02-01T00:00:00.000Z')],
        [t('2026-06-01T00:00:00.000Z')]
      )
    ).toBe('2026-06-01T00:00:00.000Z');
  });

  it('handles a story with no missions or items', () => {
    expect(contentVersionOf(t('2026-01-01T00:00:00.000Z'), [], [])).toBe(
      '2026-01-01T00:00:00.000Z'
    );
  });

  it('changes when any one row changes, which is the whole point', () => {
    const before = contentVersionOf(t('2026-01-01T00:00:00.000Z'), [t('2026-01-01T00:00:00.000Z')], []);
    const after = contentVersionOf(t('2026-01-01T00:00:00.000Z'), [t('2026-01-02T00:00:00.000Z')], []);
    expect(after).not.toBe(before);
  });
});
