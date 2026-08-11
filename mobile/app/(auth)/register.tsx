import { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from "react-native";
import { Link, router, useRootNavigationState } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuthStore } from "@/stores/authStore";
import { ApiError } from "@/services/api";

/**
 * Register screen
 */
export default function RegisterScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [registerSuccess, setRegisterSuccess] = useState(false);
  const { register, isLoading, isAuthenticated } = useAuthStore();
  const rootNavigationState = useRootNavigationState();

  // Navigate after successful registration when navigation is ready
  useEffect(() => {
    if (registerSuccess && rootNavigationState?.key && isAuthenticated) {
      console.log("[Register] Navigation ready, redirecting to stories...");
      router.replace("/(stories)");
    }
  }, [registerSuccess, rootNavigationState?.key, isAuthenticated]);

  const handleRegister = async () => {
    setError("");

    if (!email.trim() || !password.trim() || !confirmPassword.trim()) {
      setError("Please fill in all fields");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    try {
      await register(email.trim(), password);
      console.log("[Register] Success!");
      setRegisterSuccess(true);
    } catch (err) {
      // Handle ApiError with validation details
      if (err instanceof ApiError) {
        const errorMessage = err.getMessage();
        setError(errorMessage);
        // Don't show alert for validation errors - they're shown in the form
        if (!err.fieldErrors && !err.formErrors) {
          Alert.alert("Registration Failed", errorMessage);
        }
      } else {
        // Handle other errors
        const errorMessage =
          err instanceof Error
            ? err.message
            : "Registration failed. Please try again.";
        setError(errorMessage);
        Alert.alert("Registration Failed", errorMessage);
      }
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-map-blue">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
        >
          <View className="flex-1 justify-center px-6 py-8">
            {/* Title */}
            <View className="items-center mb-12">
              <Text className="font-handwriting text-5xl text-map-white mb-2">
                Mapventure
              </Text>
              <Text className="text-map-white/70 text-base">
                Create an account to start playing
              </Text>
            </View>

            {/* Form */}
            <View className="space-y-4">
              {/* Email Input */}
              <View>
                <Text className="text-map-white/80 text-sm mb-2 ml-1">
                  Email
                </Text>
                <TextInput
                  className="bg-map-blue border border-map-white/30 rounded-lg px-4 py-3 text-map-white text-base"
                  placeholder="your@email.com"
                  placeholderTextColor="rgba(242, 229, 213, 0.4)"
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoComplete="email"
                />
              </View>

              {/* Password Input */}
              <View className="mt-4">
                <Text className="text-map-white/80 text-sm mb-2 ml-1">
                  Password
                </Text>
                <TextInput
                  className="bg-map-blue border border-map-white/30 rounded-lg px-4 py-3 text-map-white text-base"
                  placeholder="At least 6 characters"
                  placeholderTextColor="rgba(242, 229, 213, 0.4)"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="new-password"
                />
              </View>

              {/* Confirm Password Input */}
              <View className="mt-4">
                <Text className="text-map-white/80 text-sm mb-2 ml-1">
                  Confirm Password
                </Text>
                <TextInput
                  className="bg-map-blue border border-map-white/30 rounded-lg px-4 py-3 text-map-white text-base"
                  placeholder="••••••••"
                  placeholderTextColor="rgba(242, 229, 213, 0.4)"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry
                  autoComplete="new-password"
                />
              </View>

              {/* Error Message */}
              {error ? (
                <View className="mt-4 p-3 bg-red-900/30 border border-red-500/50 rounded-lg">
                  <Text className="text-red-300 text-sm text-center">
                    {error}
                  </Text>
                </View>
              ) : null}

              {/* Register Button */}
              <TouchableOpacity
                className={`mt-6 py-4 rounded-lg ${
                  isLoading ? "bg-map-green-200/50" : "bg-map-green-200"
                }`}
                onPress={handleRegister}
                disabled={isLoading}
                activeOpacity={0.8}
              >
                {isLoading ? (
                  <ActivityIndicator color="#f2e5d5" />
                ) : (
                  <Text className="text-map-white text-center font-semibold text-base">
                    Create Account
                  </Text>
                )}
              </TouchableOpacity>

              {/* Login Link */}
              <View className="flex-row justify-center mt-6">
                <Text className="text-map-white/60">
                  Already have an account?{" "}
                </Text>
                <Link href="/(auth)/login" asChild>
                  <TouchableOpacity>
                    <Text className="text-map-green-100 font-semibold">
                      Sign In
                    </Text>
                  </TouchableOpacity>
                </Link>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
