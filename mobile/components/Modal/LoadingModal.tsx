import { View, Text, ActivityIndicator, StyleSheet } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

interface LoadingModalProps {
  isOpen: boolean;
  message: string;
}

/**
 * Loading indicator overlay (centered, uses absolute positioning instead of native Modal
 * to avoid iOS modal presentation conflicts)
 */
export function LoadingModal({ isOpen, message }: LoadingModalProps) {
  if (!isOpen) return null;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      {/* Backdrop */}
      <View style={styles.backdrop} />
      
      {/* Content */}
      <Animated.View
        entering={FadeIn.duration(200)}
        exiting={FadeOut.duration(150)}
      >
        <View className="mx-4 p-4 rounded-lg border border-blue-500 bg-map-blue flex-row items-center w-64">
          <ActivityIndicator color="#60a5fa" size="small" />
          <Text className="ml-3 text-sm font-medium text-blue-200 flex-1">
            {message}
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 1000,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(3, 22, 38, 0.8)",
  },
});
