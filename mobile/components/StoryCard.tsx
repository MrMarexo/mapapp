import { View, Text, TouchableOpacity } from "react-native";
import { MapPin, Lock } from "lucide-react-native";
import { DownloadBadge } from "@/components/DownloadBadge";
import type { DownloadState } from "@/stores/downloadStore";
import type { StorySummary } from "@/types";

interface StoryCardProps {
  story: StorySummary;
  isNearest: boolean;
  distanceMeters: number | null;
  downloadState?: DownloadState;
  onPress: () => void;
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m away`;
  return `${Math.round(meters / 1000)} km away`;
}

/**
 * One story in the catalogue.
 */
export function StoryCard({
  story,
  isNearest,
  distanceMeters,
  downloadState = "not-downloaded",
  onPress,
}: StoryCardProps) {
  const paidCount = story.missionCount - story.freeMissionCount;

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      className={`p-4 rounded-lg border bg-map-blue/50 ${
        isNearest ? "border-map-green-200" : "border-map-white/30"
      }`}
    >
      {isNearest && (
        <View className="flex-row items-center gap-1 mb-2">
          <MapPin size={14} color="#86efac" />
          <Text className="text-xs text-map-green-200">
            Closest to you
            {distanceMeters !== null ? ` · ${formatDistance(distanceMeters)}` : ""}
          </Text>
        </View>
      )}

      <Text className="text-xl font-semibold text-white">{story.title}</Text>
      <Text className="text-sm text-map-white/70 mt-0.5">{story.city}</Text>
      <Text className="text-sm text-map-white/70 mt-2">{story.blurb}</Text>

      <View className="flex-row items-center gap-3 mt-3">
        <Text className="text-xs text-map-white/60">
          {story.missionCount} missions
        </Text>
        {paidCount > 0 && (
          <View className="flex-row items-center gap-1">
            <Lock size={12} color="#9ca3af" />
            <Text className="text-xs text-map-white/60">{paidCount} locked</Text>
          </View>
        )}
        {story.started && (
          <Text className="text-xs text-blue-300">In progress</Text>
        )}
        <DownloadBadge state={downloadState} />
      </View>
    </TouchableOpacity>
  );
}
