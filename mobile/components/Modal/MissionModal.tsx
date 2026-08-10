import { ReactNode } from "react";
import { View, Text, ScrollView } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { FileText } from "lucide-react-native";
import { ModalWrapper } from "./ModalWrapper";
import { ModalHeader } from "./ModalHeader";
import { Button } from "../Button";

interface MissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  missionName?: string;
  children: ReactNode;
}

/**
 * Modal for displaying mission details
 */
export function MissionModal({
  isOpen,
  onClose,
  missionName,
  children,
}: MissionModalProps) {
  const insets = useSafeAreaInsets();

  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose}>
      <SafeAreaView className="flex-1 bg-map-blue" edges={["bottom"]}>
        <View className="flex-1" style={{ paddingTop: insets.top + 8 }}>
          <ModalHeader
            icon={<FileText size={24} color="#f2e5d5" />}
            title="Mission"
            onClose={onClose}
          />

          {/* Content - the mission name scrolls with it, and shares its padding */}
          <ScrollView
            className="flex-1"
            contentContainerStyle={{ padding: 24, paddingBottom: 16 }}
            showsVerticalScrollIndicator={false}
          >
            {missionName && (
              <Text className="text-xl font-semibold text-white mb-3">
                {missionName}
              </Text>
            )}
            {children}
          </ScrollView>

          {/* Close Button - Higher position for rounded screens */}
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
