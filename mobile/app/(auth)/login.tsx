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
import { CONFIG } from "@/services/config";
import { ApiError } from "@/services/api";

/**
 * Login screen
 */
export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loginSuccess, setLoginSuccess] = useState(false);
  const { login, isLoading, isAuthenticated } = useAuthStore();
  const rootNavigationState = useRootNavigationState();

  // Navigate after successful login when navigation is ready
  useEffect(() => {
    if (loginSuccess && rootNavigationState?.key && isAuthenticated) {
      console.log("[Login] Navigation ready, redirecting to stories...");
      router.replace("/(stories)");
    }
  }, [loginSuccess, rootNavigationState?.key, isAuthenticated]);

  const handleLogin = async () => {
    setError("");

    if (!email.trim() || !password.trim()) {
      setError("Please fill in all fields");
      return;
    }

    console.log("[Login] Attempting login for:", email.trim());
    console.log("[Login] API URL:", CONFIG.API_BASE_URL);

    try {
      await login(email.trim(), password);
      console.log("[Login] Success!");
      setLoginSuccess(true);
    } catch (err) {
      // Handle ApiError with validation details
      if (err instanceof ApiError) {
        const errorMessage = err.getMessage();
        setError(errorMessage);
        // Don't show alert for validation errors - they're shown in the form
        if (!err.fieldErrors && !err.formErrors) {
          Alert.alert("Login Failed", errorMessage);
        }
      } else {
        // Handle other errors
        const errorMessage =
          err instanceof Error ? err.message : "Login failed. Please try again.";
        setError(errorMessage);
        Alert.alert("Login Failed", errorMessage);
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
                Sign in to continue your adventure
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
                  placeholder="••••••••"
                  placeholderTextColor="rgba(242, 229, 213, 0.4)"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="password"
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

              {/* API URL Debug (dev only) */}
              {__DEV__ && (
                <Text className="text-map-white/30 text-xs text-center mt-2">
                  API: {CONFIG.API_BASE_URL}
                </Text>
              )}

              {/* Login Button */}
              <TouchableOpacity
                className={`mt-6 py-4 rounded-lg ${
                  isLoading ? "bg-map-green-200/50" : "bg-map-green-200"
                }`}
                onPress={handleLogin}
                disabled={isLoading}
                activeOpacity={0.8}
              >
                {isLoading ? (
                  <ActivityIndicator color="#f2e5d5" />
                ) : (
                  <Text className="text-map-white text-center font-semibold text-base">
                    Sign In
                  </Text>
                )}
              </TouchableOpacity>

              {/* Register Link */}
              <View className="flex-row justify-center mt-6">
                <Text className="text-map-white/60">
                  Don't have an account?{" "}
                </Text>
                <Link href="/(auth)/register" asChild>
                  <TouchableOpacity>
                    <Text className="text-map-green-100 font-semibold">
                      Sign Up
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
