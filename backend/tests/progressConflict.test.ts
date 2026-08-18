import { describe, it, expect } from 'vitest';
import { decideProgressWrite } from '../src/lib/progressConflict.js';

const now = new Date('2026-08-18T12:00:00.000Z');
const d = (iso: string) => new Date(iso);

describe('decideProgressWrite', () => {
  it('accepts when the server has no progress yet', () => {
    const result = decideProgressWrite(d('2026-08-18T11:00:00.000Z'), null, now);
    expect(result.accept).toBe(true);
  });

  it('accepts a client write newer than the server copy', () => {
    const result = decideProgressWrite(
      d('2026-08-18T11:30:00.000Z'),
      d('2026-08-18T11:00:00.000Z'),
      now
    );
    expect(result.accept).toBe(true);
  });

  it('rejects a client write older than the server copy', () => {
    const result = decideProgressWrite(
      d('2026-08-18T10:00:00.000Z'),
      d('2026-08-18T11:00:00.000Z'),
      now
    );
    expect(result.accept).toBe(false);
  });

  it('accepts an exactly equal timestamp, so a retry of the same write lands', () => {
    const same = d('2026-08-18T11:00:00.000Z');
    expect(decideProgressWrite(same, same, now).accept).toBe(true);
  });

  // Older clients send nothing; they must keep working.
  it('accepts and stamps now when the client sends no timestamp', () => {
    const result = decideProgressWrite(null, d('2026-08-18T11:00:00.000Z'), now);
    expect(result.accept).toBe(true);
    expect(result.effectiveUpdatedAt).toEqual(now);
  });

  // A phone with a wildly wrong clock must not be able to poison the record
  // with a timestamp nothing can ever beat.
  it('clamps a timestamp far in the future to now', () => {
    const result = decideProgressWrite(d('2027-01-01T00:00:00.000Z'), null, now);
    expect(result.effectiveUpdatedAt).toEqual(now);
  });

  it('allows small clock skew without clamping', () => {
    const slightlyAhead = d('2026-08-18T12:01:00.000Z');
    const result = decideProgressWrite(slightlyAhead, null, now);
    expect(result.effectiveUpdatedAt).toEqual(slightlyAhead);
  });

  it('does not clamp timestamps in the past, however old', () => {
    const ancient = d('2020-01-01T00:00:00.000Z');
    const result = decideProgressWrite(ancient, null, now);
    expect(result.effectiveUpdatedAt).toEqual(ancient);
  });
});
