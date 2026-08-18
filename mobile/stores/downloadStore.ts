import { create } from "zustand";
import { storiesApi } from "@/services/api";
import { readStory, writeStory, removeStory } from "@/services/contentCache";
import { entitlementOf, isStoryStale } from "@/utils/cache";
import type { StorySummary } from "@/types";

/**
 * What is on the phone, per story.
 *
 * The single source for anything the UI says about downloads, so the story
 * list and the story detail screen cannot disagree.
 */
export type DownloadState =
  | "not-downloaded"
  | "downloading"
  | "ready"
  | "update-available"
  | "failed";

export interface DownloadEntry {
  state: DownloadState;
  error?: string;
  contentVersion?: string;
}

interface DownloadStoreState {
  entries: Record<string, DownloadEntry>;
}

interface DownloadStoreActions {
  download: (
    userId: string,
    storyKey: string,
    contentVersion: string,
    ownsFullGame: boolean
  ) => Promise<void>;
  remove: (userId: string, storyKey: string) => Promise<void>;
  reconcile: (
    userId: string,
    catalogue: StorySummary[],
    ownsFullGame: boolean
  ) => Promise<void>;
  reset: () => void;
}

function setEntry(
  entries: Record<string, DownloadEntry>,
  storyKey: string,
  entry: DownloadEntry
): Record<string, DownloadEntry> {
  return { ...entries, [storyKey]: entry };
}

export const useDownloadStore = create<DownloadStoreState & DownloadStoreActions>(
  (set, get) => ({
    entries: {},

    /**
     * One request, one write. The cache write happens only after the whole
     * payload has arrived, so a failure leaves nothing behind: a story is
     * either fully on the phone or not on it at all.
     *
     * contentVersion comes from the catalogue rather than being stamped here.
     * Stamping locally would make the very next reconcile see a mismatch and
     * wrongly report an update.
     */
    download: async (userId, storyKey, contentVersion, ownsFullGame) => {
      set({ entries: setEntry(get().entries, storyKey, { state: "downloading" }) });

      try {
        const payload = await storiesApi.get(storyKey);

        await writeStory(userId, storyKey, {
          contentVersion,
          entitlement: entitlementOf(ownsFullGame),
          fetchedAt: new Date().toISOString(),
          payload,
        });

        set({
          entries: setEntry(get().entries, storyKey, {
            state: "ready",
            contentVersion,
          }),
        });
      } catch (error) {
        set({
          entries: setEntry(get().entries, storyKey, {
            state: "failed",
            error: error instanceof Error ? error.message : "Download failed",
          }),
        });
      }
    },

    /** Drops content only. Progress is small, precious, and left alone. */
    remove: async (userId, storyKey) => {
      await removeStory(userId, storyKey);
      set({ entries: setEntry(get().entries, storyKey, { state: "not-downloaded" }) });
    },

    /**
     * Compares what is cached against the catalogue the server just sent.
     * This is the only thing that produces `update-available`; a download is
     * otherwise pinned and never notices the world moving on.
     */
    reconcile: async (userId, catalogue, ownsFullGame) => {
      const entitlement = entitlementOf(ownsFullGame);
      let entries = get().entries;

      for (const summary of catalogue) {
        const cached = await readStory(userId, summary.key);

        if (!cached) {
          entries = setEntry(entries, summary.key, { state: "not-downloaded" });
          continue;
        }

        const stale = isStoryStale(cached, summary.contentVersion, entitlement);
        entries = setEntry(entries, summary.key, {
          state: stale ? "update-available" : "ready",
          contentVersion: cached.contentVersion,
        });
      }

      set({ entries });
    },

    reset: () => set({ entries: {} }),
  })
);

/** Reads a story's state without callers having to know the entries shape. */
export function downloadStateFor(
  entries: Record<string, DownloadEntry>,
  storyKey: string
): DownloadState {
  return entries[storyKey]?.state ?? "not-downloaded";
}
