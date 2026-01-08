import { ReactNode } from "react";
import { View, Text, ScrollView, TouchableOpacity } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { FileText, X } from "lucide-react-native";
import { ModalWrapper } from "./ModalWrapper";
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
          {/* Header */}
          <View className="flex-row items-center justify-between px-4 pt-2 pb-4 border-b border-map-white/20">
            <View className="flex-row items-center gap-2">
              <FileText size={24} color="#f2e5d5" />
              <Text className="text-2xl font-semibold text-white">Mission</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <X size={24} color="#9ca3af" />
            </TouchableOpacity>
          </View>

          {/* Mission Name */}
          {missionName && (
            <View className="px-4 pt-4 pb-2">
              <Text className="text-xl font-semibold text-white">
                {missionName}
              </Text>
            </View>
          )}

          {/* Content */}
          <ScrollView
            className="flex-1"
            contentContainerStyle={{ padding: 24, paddingBottom: 16 }}
            showsVerticalScrollIndicator={false}
          >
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
