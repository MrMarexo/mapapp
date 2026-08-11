import { useEffect, useState } from "react";
import { View, Text, ScrollView, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { storiesApi } from "@/services/api";
import { useStoryStore } from "@/stores/storyStore";
import { MissionRow } from "@/components/MissionRow";
import { UpgradeModal } from "@/components/Modal";
import { Button } from "@/components/Button";
import type { StoryDetail, StoryProgress } from "@/types";

/**
 * A story's mission list. Read-only: play is entered via Continue, which starts
 * at the mission the server says the player is on.
 */
export default function StoryDetailScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const selectStory = useStoryStore((state) => state.selectStory);
  const [story, setStory] = useState<StoryDetail | null>(null);
  const [progress, setProgress] = useState<StoryProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lockedName, setLockedName] = useState<string | null>(null);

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

      <View className="px-4 pt-2 pb-3">
        <Text className="font-handwriting text-3xl font-bold text-map-white">
          {story.title}
        </Text>
        <Text className="text-sm text-map-white/70 mt-0.5">{story.city}</Text>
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
            onPress={() => router.push("/(game)")}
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
      </View>
    </SafeAreaView>
  );
}
