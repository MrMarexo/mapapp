import { useEffect, useState } from "react";
import { View, Text, ScrollView, ActivityIndicator, TouchableOpacity } from "react-native";
import { ChevronLeft } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { storiesApi } from "@/services/api";
import { useStoryStore } from "@/stores/storyStore";
import { useAuthStore } from "@/stores/authStore";
import { useDownloadStore, downloadStateFor } from "@/stores/downloadStore";
import { MissionRow } from "@/components/MissionRow";
import { UpgradeModal } from "@/components/Modal";
import { Button } from "@/components/Button";
import type { StoryDetail, StoryProgress } from "@/types";

/**
 * A story's mission list. Read-only: play is entered via Continue, which starts
 * at the mission the server says the player is on.
 */
export default function StoryDetailScreen() {
  const { key, from } = useLocalSearchParams<{ key: string; from?: string }>();
  const selectStory = useStoryStore((state) => state.selectStory);
  const [story, setStory] = useState<StoryDetail | null>(null);
  const [progress, setProgress] = useState<StoryProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lockedName, setLockedName] = useState<string | null>(null);
  const entries = useDownloadStore((s) => s.entries);
  const download = useDownloadStore((s) => s.download);
  const removeDownload = useDownloadStore((s) => s.remove);
  const summary = useStoryStore((s) => s.stories.find((x) => x.key === key));
  const downloadState = downloadStateFor(entries, key);

  const handleDownload = async () => {
    const user = useAuthStore.getState().user;
    if (!user || !summary) return;
    await download(user.id, key, summary.contentVersion, user.ownsFullGame);
  };

  /**
   * This screen is reachable from the story list *and* from the game drawer's
   * "Story details". Without a back control the second route was a dead end:
   * the only way out was Continue, which pushes another game screen on top of
   * the one the player was already in.
   *
   * Falls back to the story list when there is nothing to pop - a deep link
   * straight to this screen has no history behind it.
   */
  /**
   * Reached from the game drawer there is already a game screen underneath,
   * so pushing another one duplicates it and grows the stack. Pop back to the
   * one that is already running instead.
   */
  const handlePlay = () => {
    if (from === "game" && router.canGoBack()) {
      router.back();
      return;
    }
    router.push("/(game)");
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/(stories)");
  };

  const handleDeleteDownload = async () => {
    const user = useAuthStore.getState().user;
    if (!user) return;
    await removeDownload(user.id, key);
  };

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [detail, prog] = await Promise.all([
          storiesApi.get(key),
          storiesApi.getProgress(key),
        ]);
        if (cancelled) return;
        setStory(detail);
        setProgress(prog);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load story");
        }
        return;
      }

      // The story on screen is the selected story, however this screen was
      // reached - the list, a restored selection, or a `mapventure://` deep
      // link. Without this, Continue would enter whichever story the store
      // happened to be holding. Kept out of the try above so that a failure to
      // persist the key cannot present the story itself as unloadable; the
      // in-memory selection is set synchronously either way.
      try {
        await selectStory(key);
      } catch (err) {
        console.error("Failed to persist story selection:", err);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [key, selectStory]);

  if (error) {
    return (
      <SafeAreaView className="flex-1 bg-map-blue" edges={["top", "bottom"]}>
        <View className="p-4 gap-3">
          <Text className="text-red-200">{error}</Text>
          <Button onPress={() => router.replace("/(stories)")} variant="primary">
            <Text className="text-map-white font-semibold">Back to stories</Text>
          </Button>
        </View>
      </SafeAreaView>
    );
  }

  if (!story || !progress) {
    return (
      <SafeAreaView className="flex-1 bg-map-blue" edges={["top", "bottom"]}>
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#60a5fa" />
        </View>
      </SafeAreaView>
    );
  }

  const canPlay = progress.currentMissionKey !== null;

  return (
    <SafeAreaView className="flex-1 bg-map-blue" edges={["top", "bottom"]}>
      <UpgradeModal
        isOpen={lockedName !== null}
        onClose={() => setLockedName(null)}
        missionName={lockedName ?? undefined}
      />

      <View className="px-4 pt-2 pb-3 flex-row items-start gap-2">
        <TouchableOpacity
          onPress={handleBack}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Back"
          className="pt-1"
        >
          <ChevronLeft size={28} color="#f2e5d5" />
        </TouchableOpacity>
        <View className="flex-1">
          <Text className="font-handwriting text-3xl font-bold text-map-white">
            {story.title}
          </Text>
          <Text className="text-sm text-map-white/70 mt-0.5">{story.city}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 8 }}
        showsVerticalScrollIndicator={false}
      >
        {story.missions.map((mission) => (
          <MissionRow
            key={mission.key}
            mission={mission}
            isCurrent={mission.key === progress.currentMissionKey}
            onPressLocked={() => setLockedName(mission.name)}
          />
        ))}
      </ScrollView>

      <View className="px-4 pb-6 pt-4 border-t border-map-white/20">
        {canPlay ? (
          <Button
            onPress={handlePlay}
            variant="primary"
            className="w-full"
          >
            <Text className="text-map-white font-semibold">
              {progress.updatedAt ? "Continue" : "Start"}
            </Text>
          </Button>
        ) : (
          <Text className="text-map-white/60 text-center">
            This story has no free missions. Unlock the full game to play it.
          </Text>
        )}

        {/* Offline download. Deleting removes content only - progress is small
            and precious, and freeing disk space must not cost the player
            their place in the story. */}
        <View className="mt-3">
          {downloadState === "downloading" ? (
            <View className="flex-row items-center justify-center gap-2 py-3">
              <ActivityIndicator color="#f2e5d5" />
              <Text className="text-map-white">Downloading…</Text>
            </View>
          ) : downloadState === "ready" ? (
            <Button onPress={handleDeleteDownload} variant="outline" className="w-full">
              <Text className="text-map-white">Remove download</Text>
            </Button>
          ) : downloadState === "update-available" ? (
            <Button onPress={handleDownload} variant="secondary" className="w-full">
              <Text className="text-map-white">Update download</Text>
            </Button>
          ) : (
            <Button onPress={handleDownload} variant="outline" className="w-full">
              <Text className="text-map-white">
                {downloadState === "failed"
                  ? "Retry download"
                  : "Download for offline"}
              </Text>
            </Button>
          )}

          {downloadState === "failed" && entries[key]?.error && (
            <Text className="text-sm text-red-300 mt-2 text-center">
              {entries[key].error}
            </Text>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}
