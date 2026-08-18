/**
 * A story's content version: the newest updatedAt across the story itself,
 * its missions and its items.
 *
 * Prisma's @updatedAt fires only when that row is written, so a story's own
 * timestamp does not move when one of its missions is edited. Taking the max
 * across all three is what makes "has this story changed?" answerable from
 * the catalogue alone, without sending any content.
 */

export interface VersionedRow {
  updatedAt: Date;
}

export function contentVersionOf(
  story: VersionedRow,
  missions: VersionedRow[],
  items: VersionedRow[]
): string {
  let newest = story.updatedAt.getTime();

  for (const row of [...missions, ...items]) {
    const t = row.updatedAt.getTime();
    if (t > newest) newest = t;
  }

  return new Date(newest).toISOString();
}
