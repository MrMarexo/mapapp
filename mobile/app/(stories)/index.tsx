import { useEffect } from "react";
import { View, Text, ScrollView, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useStoryStore } from "@/stores/storyStore";
import { useLocation } from "@/hooks/useLocation";
import { StoryCard } from "@/components/StoryCard";
import { useAuthStore } from "@/stores/authStore";
import { useDownloadStore, downloadStateFor } from "@/stores/downloadStore";
import { calculateDistance } from "@/utils/geo";

/**
 * The catalogue, and where a player without a selected story lands.
 */
export default function StoryListScreen() {
  const {
    stories,
    isLoading,
    error,
    nearestStoryKey,
    fetchStories,
    restoreSelection,
    computeNearest,
    selectStory,
  } = useStoryStore();
  const { currentLocation } = useLocation();
  const entries = useDownloadStore((s) => s.entries);
  const reconcile = useDownloadStore((s) => s.reconcile);

  useEffect(() => {
    let cancelled = false;

    async function loadAndRestore() {
      await fetchStories();
      const restoredKey = await restoreSelection();
      if (cancelled) return;
      if (restoredKey) {
        router.replace(`/(stories)/${restoredKey}`);
      }
    }

    loadAndRestore();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    computeNearest(currentLocation);
  }, [currentLocation, stories.length]);

  // Reconcile what is on the phone against the catalogue the server sent.
  // This is the only thing that surfaces "Update available".
  useEffect(() => {
    const user = useAuthStore.getState().user;
    if (user && stories.length > 0) {
      void reconcile(user.id, stories, user.ownsFullGame);
    }
  }, [stories, reconcile]);

  const handleSelect = async (key: string) => {
    await selectStory(key);
    router.push(`/(stories)/${key}`);
  };

  return (
    <SafeAreaView className="flex-1 bg-map-blue" edges={["top", "bottom"]}>
      <View className="px-4 pt-2 pb-3">
        <Text className="font-handwriting text-4xl font-bold text-map-white">
          Stories
        </Text>
        <Text className="text-sm text-map-white/70 mt-1">
          Pick an adventure. Travel to its city to play it.
        </Text>
      </View>

      {isLoading && stories.length === 0 ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#60a5fa" />
        </View>
      ) : error ? (
        <View className="p-4">
          <Text className="text-red-200">{error}</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, gap: 12 }}
          showsVerticalScrollIndicator={false}
        >
          {stories.map((story) => (
            <StoryCard
              key={story.key}
              story={story}
              isNearest={story.key === nearestStoryKey}
              downloadState={downloadStateFor(entries, story.key)}
              distanceMeters={
                currentLocation
                  ? calculateDistance(currentLocation, {
                      latitude: story.centerLat,
                      longitude: story.centerLng,
                    })
                  : null
              }
              onPress={() => handleSelect(story.key)}
            />
          ))}
          {stories.length === 0 && (
            <Text className="text-map-white/60 text-center py-8">
              No stories available yet.
            </Text>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
