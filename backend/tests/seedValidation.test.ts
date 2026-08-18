import { describe, it, expect } from 'vitest';
import { validateStory, type ValidatableStory } from '../src/lib/seedValidation.js';

function story(overrides: Partial<ValidatableStory> = {}): ValidatableStory {
  return {
    key: 'brno',
    items: [{ key: 'lamp' }],
    missions: [
      { key: 'a', isFree: true, givesItem: 'lamp' },
      { key: 'b', isFree: true },
    ],
    ...overrides,
  };
}

function errorsFor(input: ValidatableStory): string[] {
  return validateStory(input).errors;
}

describe('validateStory', () => {
  it('accepts a well-formed story', () => {
    expect(validateStory(story())).toEqual({ errors: [], warnings: [] });
  });

  describe('item references', () => {
    it('rejects a mission granting an undefined item', () => {
      const errors = errorsFor(
        story({ missions: [{ key: 'a', isFree: true, givesItem: 'ghost' }] })
      );
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain('ghost');
    });

    it('rejects a choice requiring an undefined item', () => {
      const errors = errorsFor(
        story({
          missions: [
            {
              key: 'a',
              isFree: true,
              choices: [{ id: 'c1', requiresItem: 'ghost' }],
            },
          ],
        })
      );
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain('ghost');
    });

    it('rejects a choice granting an undefined item', () => {
      const errors = errorsFor(
        story({
          missions: [
            { key: 'a', isFree: true, choices: [{ id: 'c1', givesItem: 'ghost' }] },
          ],
        })
      );
      expect(errors).toHaveLength(1);
    });
  });

  // The reference kind that was live in the shipped seed as a silent dead end
  // before the locked-door work: a choice pointing at a mission that is not
  // there at all does nothing, with no complaint from code or seed.
  describe('choice.nextMissionKey', () => {
    it('rejects a choice pointing at a mission the story does not define', () => {
      const errors = errorsFor(
        story({
          missions: [
            {
              key: 'a',
              isFree: true,
              choices: [{ id: 'c1', nextMissionKey: 'nowhere' }],
            },
            { key: 'b', isFree: true },
          ],
        })
      );
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain('nowhere');
    });

    it('accepts a choice pointing at a paid mission, which is the teaser', () => {
      expect(
        errorsFor(
          story({
            missions: [
              {
                key: 'a',
                isFree: true,
                choices: [{ id: 'c1', nextMissionKey: 'b' }],
              },
              { key: 'b', isFree: false },
            ],
          })
        )
      ).toEqual([]);
    });
  });

  describe('usageData.enablesChoiceId', () => {
    it('rejects an enableChoice item naming a choice that does not exist', () => {
      const errors = errorsFor(
        story({
          items: [
            {
              key: 'key_item',
              usage: 'enableChoice',
              usageData: { enablesChoiceId: 'c_missing' },
            },
          ],
          missions: [
            { key: 'a', isFree: true, choices: [{ id: 'c1' }] },
          ],
        })
      );
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain('c_missing');
    });

    it('accepts one naming a choice on a paid mission', () => {
      expect(
        errorsFor(
          story({
            items: [
              {
                key: 'key_item',
                usage: 'enableChoice',
                usageData: { enablesChoiceId: 'c_paid' },
              },
            ],
            missions: [
              { key: 'a', isFree: true },
              { key: 'b', isFree: false, choices: [{ id: 'c_paid' }] },
            ],
          })
        )
      ).toEqual([]);
    });
  });

  // With `free, paid, free` a free player skips the paid mission and plays on
  // out of narrative order - the story reads as if a scene were cut.
  describe('free missions form a contiguous prefix', () => {
    it('rejects a free mission appearing after a paid one', () => {
      const errors = errorsFor(
        story({
          missions: [
            { key: 'a', isFree: true },
            { key: 'b', isFree: false },
            { key: 'c', isFree: true },
          ],
        })
      );
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain('c');
    });

    it('accepts free missions followed only by paid ones', () => {
      expect(
        errorsFor(
          story({
            missions: [
              { key: 'a', isFree: true },
              { key: 'b', isFree: true },
              { key: 'c', isFree: false },
              { key: 'd', isFree: false },
            ],
          })
        )
      ).toEqual([]);
    });

    it('accepts a story that is entirely paid', () => {
      expect(
        errorsFor(
          story({ missions: [{ key: 'a', isFree: false }] })
        )
      ).toEqual([]);
    });
  });

  describe('warnings', () => {
    it('warns, but does not fail, on a story with no free missions', () => {
      const result = validateStory(
        story({ missions: [{ key: 'a', isFree: false }] })
      );
      expect(result.errors).toEqual([]);
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings[0]).toContain('brno');
    });
  });

  it('reports every problem at once rather than only the first', () => {
    const errors = errorsFor(
      story({
        missions: [
          { key: 'a', isFree: true, givesItem: 'ghost' },
          { key: 'b', isFree: false },
          { key: 'c', isFree: true, choices: [{ id: 'c1', nextMissionKey: 'nowhere' }] },
        ],
      })
    );
    expect(errors).toHaveLength(3);
  });
});
