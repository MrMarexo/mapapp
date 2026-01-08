import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  Image,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, User, Lock, Camera, Settings } from "lucide-react-native";
import { router } from "expo-router";
import { useAuthStore } from "@/stores/authStore";
import { fetchWithAuth } from "@/services/api";

/**
 * Profile screen with password change and avatar settings
 */
export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuthStore();

  // Password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  // Avatar state (placeholder for future implementation)
  const [avatarUri, setAvatarUri] = useState<string | null>(null);

  /**
   * Handle password change
   */
  const handleChangePassword = async () => {
    setPasswordError("");

    // Validation
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError("Please fill in all fields");
      return;
    }

    if (newPassword.length < 6) {
      setPasswordError("New password must be at least 6 characters");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match");
      return;
    }

    if (currentPassword === newPassword) {
      setPasswordError("New password must be different from current password");
      return;
    }

    setIsChangingPassword(true);

    try {
      // TODO: Implement backend endpoint for password change
      // await fetchWithAuth("/auth/change-password", {
      //   method: "POST",
      //   body: JSON.stringify({
      //     currentPassword,
      //     newPassword,
      //   }),
      // });

      // For now, show a message that this feature is coming soon
      Alert.alert(
        "Coming Soon",
        "Password change functionality will be available soon. The backend endpoint needs to be implemented."
      );

      // Clear form
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Failed to change password";
      setPasswordError(errorMessage);
      Alert.alert("Error", errorMessage);
    } finally {
      setIsChangingPassword(false);
    }
  };

  /**
   * Handle avatar change (placeholder)
   */
  const handleChangeAvatar = () => {
    Alert.alert(
      "Coming Soon",
      "Avatar upload functionality will be available soon."
    );
    // TODO: Implement image picker and upload
    // This would use expo-image-picker and upload to backend
  };

  return (
    <SafeAreaView className="flex-1 bg-map-blue" edges={["top", "bottom"]}>
      {/* Header */}
      <View
        className="flex-row items-center px-4 py-3 border-b border-map-white/20"
        style={{ paddingTop: insets.top + 8 }}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={8}
          className="mr-4"
        >
          <ArrowLeft size={24} color="#f2e5d5" />
        </TouchableOpacity>
        <Text className="text-2xl font-semibold text-map-white">Profile</Text>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16 }}
        showsVerticalScrollIndicator={false}
      >
        {/* User Info Section */}
        <View className="items-center mb-8 mt-4">
          <View className="relative mb-4">
            {avatarUri ? (
              <Image
                source={{ uri: avatarUri }}
                className="w-24 h-24 rounded-full"
              />
            ) : (
              <View className="w-24 h-24 rounded-full bg-blue-500/20 items-center justify-center">
                <User size={48} color="#60a5fa" />
              </View>
            )}
            <TouchableOpacity
              onPress={handleChangeAvatar}
              className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-map-blue border-2 border-map-white items-center justify-center"
            >
              <Camera size={16} color="#f2e5d5" />
            </TouchableOpacity>
          </View>
          <Text className="text-xl font-semibold text-map-white mb-1">
            {user?.email || "Guest"}
          </Text>
          {user && (
            <Text className="text-sm text-map-white/60">User ID: {user.id}</Text>
          )}
        </View>

        {/* Change Password Section */}
        <View className="mb-8">
          <View className="flex-row items-center mb-4">
            <Lock size={20} color="#f2e5d5" />
            <Text className="text-lg font-semibold text-map-white ml-2">
              Change Password
            </Text>
          </View>

          <View className="gap-4">
            <View>
              <Text className="text-sm text-map-white/70 mb-2">
                Current Password
              </Text>
              <TextInput
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder="Enter current password"
                placeholderTextColor="rgba(242, 229, 213, 0.5)"
                secureTextEntry
                className="bg-map-blue/50 border border-map-white/30 rounded-lg px-4 py-3 text-map-white"
                style={{ color: "#f2e5d5" }}
              />
            </View>

            <View>
              <Text className="text-sm text-map-white/70 mb-2">
                New Password
              </Text>
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Enter new password (min 6 characters)"
                placeholderTextColor="rgba(242, 229, 213, 0.5)"
                secureTextEntry
                className="bg-map-blue/50 border border-map-white/30 rounded-lg px-4 py-3 text-map-white"
                style={{ color: "#f2e5d5" }}
              />
            </View>

            <View>
              <Text className="text-sm text-map-white/70 mb-2">
                Confirm New Password
              </Text>
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Confirm new password"
                placeholderTextColor="rgba(242, 229, 213, 0.5)"
                secureTextEntry
                className="bg-map-blue/50 border border-map-white/30 rounded-lg px-4 py-3 text-map-white"
                style={{ color: "#f2e5d5" }}
              />
            </View>

            {passwordError && (
              <View className="bg-red-900/20 border border-red-500/50 rounded-lg p-3">
                <Text className="text-red-200 text-sm">{passwordError}</Text>
              </View>
            )}

            <TouchableOpacity
              onPress={handleChangePassword}
              disabled={isChangingPassword}
              className="bg-blue-500 rounded-lg py-3 items-center"
              activeOpacity={0.7}
            >
              {isChangingPassword ? (
                <ActivityIndicator color="#f2e5d5" />
              ) : (
                <Text className="text-map-white font-semibold">
                  Change Password
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Settings Section (Placeholder) */}
        <View className="mb-8">
          <View className="flex-row items-center mb-4">
            <Settings size={20} color="#f2e5d5" />
            <Text className="text-lg font-semibold text-map-white ml-2">
              Settings
            </Text>
          </View>

          <View className="bg-map-blue/30 border border-map-white/20 rounded-lg p-4">
            <Text className="text-map-white/60 text-center">
              Additional settings will be available here in the future.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

