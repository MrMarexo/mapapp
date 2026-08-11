import { View, Text, TouchableOpacity } from "react-native";
import { Lock, Circle, CircleDot } from "lucide-react-native";
import type { StoryMission } from "@/types";

interface MissionRowProps {
  mission: StoryMission;
  isCurrent: boolean;
  onPressLocked: () => void;
}

/**
 * One mission in a story's list. Locked rows are greyed and open the upgrade
 * prompt; unlocked rows are read-only - play is entered via the Continue button.
 */
export function MissionRow({
  mission,
  isCurrent,
  onPressLocked,
}: MissionRowProps) {
  const locked = mission.locked;

  const body = (
    <View
      className={`flex-row items-center gap-3 p-3 rounded-lg border ${
        locked
          ? "border-map-white/10 bg-map-white/5"
          : isCurrent
            ? "border-map-green-200 bg-map-blue/50"
            : "border-map-white/30 bg-map-blue/50"
      }`}
    >
      {locked ? (
        <Lock size={16} color="#6b7280" />
      ) : isCurrent ? (
        <CircleDot size={16} color="#86efac" />
      ) : (
        <Circle size={16} color="#f2e5d5" />
      )}

      <View className="flex-1">
        <Text
          className={
            locked ? "text-map-white/40" : "text-map-white font-semibold"
          }
          numberOfLines={1}
        >
          {mission.name}
        </Text>
        {isCurrent && !locked && (
          <Text className="text-xs text-map-green-200 mt-0.5">
            You are here
          </Text>
        )}
      </View>

      {locked && <Text className="text-xs text-map-white/40">Locked</Text>}
    </View>
  );

  if (!locked) return body;

  return (
    <TouchableOpacity onPress={onPressLocked} activeOpacity={0.7}>
      {body}
    </TouchableOpacity>
  );
}
