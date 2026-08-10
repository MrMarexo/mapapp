import { ReactNode } from "react";
import { Modal, View, TouchableWithoutFeedback, Pressable } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

interface ModalWrapperProps {
  isOpen: boolean;
  onClose?: () => void;
  children: ReactNode;
  dismissible?: boolean;
}

/**
 * Base modal wrapper with backdrop
 */
export function ModalWrapper({
  isOpen,
  onClose,
  children,
  dismissible = false,
}: ModalWrapperProps) {
  if (!isOpen) return null;

  return (
    <Modal
      visible={isOpen}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {/* A Modal is a separate native window, so it needs its own provider -
          insets read from the parent tree are 0/stale in here (notably on
          Android with statusBarTranslucent). */}
      <SafeAreaProvider>
        <View className="flex-1">
          {/* Backdrop */}
          <Pressable
            className="absolute inset-0 bg-map-blue/80"
            onPress={dismissible ? onClose : undefined}
            style={{ zIndex: 0 }}
          />
          {/* Content */}
          <Animated.View
            style={{ flex: 1, zIndex: 1 }}
            entering={FadeIn.duration(200)}
            exiting={FadeOut.duration(150)}
          >
            {children}
          </Animated.View>
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}
