import { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Stack, Slot, useRootNavigationState, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useAuthStore } from '@/stores/authStore';
import { setUnauthorizedHandler } from '@/services/api';

import '../global.css';

// Keep the splash screen visible while we fetch resources
SplashScreen.preventAutoHideAsync();

/**
 * Root layout component
 * Handles authentication state and navigation
 */
export default function RootLayout() {
  const { initialize, isLoading, isAuthenticated, logout } = useAuthStore();
  const [isReady, setIsReady] = useState(false);
  const rootNavigationState = useRootNavigationState();

  useEffect(() => {
    async function prepare() {
      // Initialize auth state from secure storage
      await initialize();
      setIsReady(true);
      // Hide splash screen
      await SplashScreen.hideAsync();
    }

    prepare();
  }, [initialize]);

  // Register a single, app-wide handler for a stale/invalid token (401).
  // api.ts cannot import the store or router directly (that would create a
  // circular import with authStore, which already imports authApi from
  // api.ts), so it calls back through this registered handler instead.
  useEffect(() => {
    setUnauthorizedHandler(async () => {
      await logout();
      router.replace('/(auth)/login');
    });

    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // Handle navigation after layout is mounted
  useEffect(() => {
    if (!isReady || !rootNavigationState?.key) return;
    
    // Navigation is ready, redirect based on auth state
    if (isAuthenticated) {
      router.replace('/(stories)');
    }
  }, [isReady, isAuthenticated, rootNavigationState?.key]);

  // Always render the Stack to ensure navigation is mounted
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="light" />
      {!isReady ? (
        // Show loading while initializing
        <View style={{ flex: 1, backgroundColor: '#031626', justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#f2e5d5" />
        </View>
      ) : (
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: '#031626' },
            animation: 'fade',
          }}
        >
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(stories)" />
          <Stack.Screen name="(game)" />
        </Stack>
      )}
    </GestureHandlerRootView>
  );
}

