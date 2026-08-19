import { useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Pressable,
  ScrollView,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import {
  X,
  User,
  LogIn,
  LogOut,
  UserPlus,
  BookOpen,
  Map,
} from "lucide-react-native";
import { useAuthStore } from "@/stores/authStore";
import { useStoryStore } from "@/stores/storyStore";
import { router } from "expo-router";

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Right-side drawer menu component
 */
export function Drawer({ isOpen, onClose }: DrawerProps) {
  const insets = useSafeAreaInsets();
  const translateX = useSharedValue(300); // Start off-screen to the right
  const { user, isAuthenticated, logout } = useAuthStore();
  const { clearSelection, selectedStoryKey } = useStoryStore();

  useEffect(() => {
    translateX.value = withTiming(isOpen ? 0 : 300, {
      duration: 300,
    });
  }, [isOpen]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: translateX.value }],
    };
  });

  const backdropOpacity = useSharedValue(0);

  useEffect(() => {
    backdropOpacity.value = withTiming(isOpen ? 1 : 0, {
      duration: 300,
    });
  }, [isOpen]);

  const backdropStyle = useAnimatedStyle(() => {
    return {
      opacity: backdropOpacity.value,
    };
  });

  const handleLogout = async () => {
    await logout();
    onClose();
    router.replace("/(auth)/login");
  };

  const handleLogin = () => {
    onClose();
    router.push("/(auth)/login");
  };

  const handleProfile = () => {
    onClose();
    router.push("/(game)/profile");
  };

  // Deliberately keeps the selection: this is the way back to the mission
  // list - including the greyed-out locked rows and the upgrade prompt -
  // without leaving the story. "Change story" below is the destructive one.
  const handleStoryDetails = () => {
    if (!selectedStoryKey) return;
    onClose();
    // `from` tells the detail screen there is a game screen underneath it, so
    // Continue pops back to it rather than pushing a second one.
    router.push({
      pathname: "/(stories)/[key]",
      params: { key: selectedStoryKey, from: "game" },
    });
  };

  const handleChangeStory = async () => {
    await clearSelection();
    onClose();
    router.push("/(stories)");
  };

  const handleSignup = () => {
    onClose();
    router.push("/(auth)/register");
  };

  return (
    <>
      {/* Backdrop */}
      {isOpen && (
        <Animated.View
          style={[
            StyleSheet.absoluteFillObject,
            { backgroundColor: "rgba(0, 0, 0, 0.5)", zIndex: 999 },
            backdropStyle,
          ]}
          pointerEvents={isOpen ? "auto" : "none"}
        >
          <Pressable style={StyleSheet.absoluteFillObject} onPress={onClose} />
        </Animated.View>
      )}

      {/* Drawer */}
      <Animated.View
        style={[
          styles.drawer,
          {
            paddingTop: insets.top + 8,
            paddingBottom: insets.bottom,
          },
          animatedStyle,
        ]}
        pointerEvents={isOpen ? "auto" : "none"}
      >
        <SafeAreaView edges={[]} style={styles.safeArea}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Menu</Text>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <X size={24} color="#9ca3af" />
            </TouchableOpacity>
          </View>

          {/* Content */}
          <ScrollView
            style={styles.content}
            contentContainerStyle={styles.contentContainer}
            showsVerticalScrollIndicator={false}
          >
            {/* User Info Section */}
            {isAuthenticated && user ? (
              <View style={styles.userSection}>
                <View style={styles.userAvatar}>
                  <User size={32} color="#f2e5d5" />
                </View>
                <Text style={styles.userEmail}>{user.email}</Text>
              </View>
            ) : (
              <View style={styles.userSection}>
                <View style={styles.userAvatar}>
                  <User size={32} color="#9ca3af" />
                </View>
                <Text style={styles.guestText}>Guest User</Text>
              </View>
            )}

            {/* Menu Items */}
            <View style={styles.menuSection}>
              {isAuthenticated ? (
                <>
                  {selectedStoryKey && (
                    <DrawerItem
                      icon={<Map size={20} color="#f2e5d5" />}
                      label="Story details"
                      onPress={handleStoryDetails}
                    />
                  )}
                  <DrawerItem
                    icon={<BookOpen size={20} color="#f2e5d5" />}
                    label="Change story"
                    onPress={handleChangeStory}
                  />
                  <DrawerItem
                    icon={<User size={20} color="#f2e5d5" />}
                    label="Profile"
                    onPress={handleProfile}
                  />
                  <DrawerItem
                    icon={<LogOut size={20} color="#f87171" />}
                    label="Logout"
                    onPress={handleLogout}
                    variant="danger"
                  />
                </>
              ) : (
                <>
                  <DrawerItem
                    icon={<LogIn size={20} color="#60a5fa" />}
                    label="Login"
                    onPress={handleLogin}
                  />
                  <DrawerItem
                    icon={<UserPlus size={20} color="#60a5fa" />}
                    label="Sign Up"
                    onPress={handleSignup}
                  />
                </>
              )}

              {/* Placeholder for future menu items */}
              {/* <DrawerItem
                icon={<Settings size={20} color="#f2e5d5" />}
                label="Settings"
                onPress={() => {}}
              /> */}
            </View>
          </ScrollView>
        </SafeAreaView>
      </Animated.View>
    </>
  );
}

interface DrawerItemProps {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  variant?: "default" | "danger";
}

function DrawerItem({
  icon,
  label,
  onPress,
  variant = "default",
}: DrawerItemProps) {
  return (
    <TouchableOpacity
      style={[styles.menuItem, variant === "danger" && styles.menuItemDanger]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={styles.menuItemIcon}>{icon}</View>
      <Text
        style={[
          styles.menuItemLabel,
          variant === "danger" && styles.menuItemLabelDanger,
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  drawer: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: 300,
    backgroundColor: "#031626",
    borderLeftWidth: 1,
    borderLeftColor: "rgba(242, 229, 213, 0.2)",
    zIndex: 1000,
    shadowColor: "#000",
    shadowOffset: { width: -2, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 10,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(242, 229, 213, 0.2)",
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#f2e5d5",
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: 16,
  },
  userSection: {
    alignItems: "center",
    paddingVertical: 24,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(242, 229, 213, 0.2)",
    marginBottom: 16,
  },
  userAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(59, 130, 246, 0.2)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  userEmail: {
    fontSize: 16,
    fontWeight: "600",
    color: "#f2e5d5",
    marginBottom: 4,
  },
  userId: {
    fontSize: 12,
    color: "rgba(242, 229, 213, 0.6)",
  },
  guestText: {
    fontSize: 14,
    color: "rgba(242, 229, 213, 0.6)",
    marginTop: 8,
  },
  menuSection: {
    gap: 8,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: "rgba(242, 229, 213, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(242, 229, 213, 0.1)",
  },
  menuItemDanger: {
    borderColor: "rgba(248, 113, 113, 0.3)",
    backgroundColor: "rgba(248, 113, 113, 0.05)",
  },
  menuItemIcon: {
    marginRight: 12,
  },
  menuItemLabel: {
    fontSize: 16,
    color: "#f2e5d5",
    fontWeight: "500",
  },
  menuItemLabelDanger: {
    color: "#f87171",
  },
});
