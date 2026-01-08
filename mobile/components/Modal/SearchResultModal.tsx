import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  StyleSheet,
} from "react-native";
import { CheckCircle, XCircle, X } from "lucide-react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

interface SearchResultModalProps {
  isOpen: boolean;
  type: "success" | "failure" | null;
  message: string;
  onClose: () => void;
}

/**
 * Search result popup (uses overlay instead of native Modal
 * to avoid iOS modal presentation conflicts)
 */
export function SearchResultModal({
  isOpen,
  type,
  message,
  onClose,
}: SearchResultModalProps) {
  if (!isOpen || !type) return null;

  const isSuccess = type === "success";

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      {/* Backdrop */}
      <Pressable style={styles.backdrop} onPress={onClose} />

      {/* Content */}
      <Animated.View
        entering={FadeIn.duration(200)}
        exiting={FadeOut.duration(150)}
      >
        <View
          className={`
            mx-4 p-4 rounded-lg border flex-row items-center
            ${
              isSuccess
                ? "border-green-500 bg-map-blue"
                : "border-red-500 bg-map-blue"
            }
          `}
          style={{ maxWidth: 320, minWidth: 280 }}
        >
          {/* Icon */}
          {isSuccess ? (
            <CheckCircle size={32} color="#4ade80" />
          ) : (
            <XCircle size={32} color="#f87171" />
          )}

          {/* Message */}
          <Text
            className={`flex-1 mx-3 text-sm ${
              isSuccess ? "text-green-200" : "text-red-200"
            }`}
            style={{
              flexShrink: 1,
              color: isSuccess ? "#86efac" : "#fca5a5",
              fontSize: 14,
            }}
            numberOfLines={0}
          >
            {message}
          </Text>

          {/* Close button */}
          <TouchableOpacity onPress={onClose} hitSlop={8}>
            <X size={20} color="#9ca3af" />
          </TouchableOpacity>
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
