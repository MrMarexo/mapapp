import { View, Text } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Lock } from "lucide-react-native";
import { ModalWrapper } from "./ModalWrapper";
import { ModalHeader } from "./ModalHeader";
import { Button } from "../Button";

/**
 * Which moment brought the player here. `locked-door` is a specific mission
 * they just tried to reach; `run-complete` is having finished every free
 * mission of the story, where there is no one mission to name.
 */
export type UpgradeReason = "locked-door" | "run-complete";

interface UpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  missionName?: string;
  reason?: UpgradeReason;
}

/**
 * Shown when a locked mission is tapped, or when the free run ends. A dead
 * end by design: the payment work replaces this modal's body and nothing else.
 */
export function UpgradeModal({
  isOpen,
  onClose,
  missionName,
  reason = "locked-door",
}: UpgradeModalProps) {
  const insets = useSafeAreaInsets();

  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose} dismissible>
      <SafeAreaView className="flex-1 bg-map-blue" edges={["bottom"]}>
        <View className="flex-1" style={{ paddingTop: insets.top + 8 }}>
          <ModalHeader
            icon={<Lock size={24} color="#f2e5d5" />}
            title={reason === "run-complete" ? "That's the free run" : "Locked"}
            onClose={onClose}
          />

          <View className="flex-1 p-6 gap-3">
            {missionName && (
              <Text className="text-xl font-semibold text-white">
                {missionName}
              </Text>
            )}
            <Text className="text-map-white leading-6">
              {reason === "run-complete"
                ? "You have finished every free mission in this story. The rest of it is waiting, and unlocking opens every paid mission in every story - including the ones you have not started yet."
                : "This mission is part of the full game. Unlocking it opens every paid mission in every story, including the ones you have not started yet."}
            </Text>
            <Text className="text-sm text-map-white/60">
              Purchasing is not available yet.
            </Text>
          </View>

          <View className="px-4 pb-6 pt-4 border-t border-map-white/20">
            <Button onPress={onClose} variant="primary" className="w-full">
              <Text className="text-map-white font-semibold">Close</Text>
            </Button>
          </View>
        </View>
      </SafeAreaView>
    </ModalWrapper>
  );
}
