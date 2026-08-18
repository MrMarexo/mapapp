import { ReactNode } from "react";
import { Modal, View, TouchableWithoutFeedback, Pressable } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

interface ModalWrapperProps {
  isOpen: boolean;
  onClose?: () => void;
  children: ReactNode;
  dismissible?: boolean;
  /**
   * For card-style modals that size to their content. Without it the card is
   * laid out from the top of the screen and slides under the status bar and
   * the Dynamic Island. Full-screen modals fill the wrapper deliberately and
   * must not pass it.
   */
  center?: boolean;
}

/**
 * Centres a card and keeps it clear of the status bar and home indicator.
 *
 * A separate component because insets must be read *inside* the
 * SafeAreaProvider below - reading them in ModalWrapper itself would use the
 * parent tree's provider, which is exactly the stale-insets problem the inner
 * provider exists to avoid.
 *
 * Only justifyContent is set: leaving alignItems alone lets each card keep
 * its own horizontal sizing (mx-4, minWidth, maxWidth).
 */
function CenteredContent({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={{
        flex: 1,
        justifyContent: "center",
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}
    >
      {children}
    </View>
  );
}

/**
 * Base modal wrapper with backdrop
 */
export function ModalWrapper({
  isOpen,
  onClose,
  children,
  dismissible = false,
  center = false,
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
            {center ? <CenteredContent>{children}</CenteredContent> : children}
          </Animated.View>
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}
