import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { authApi } from '@/services/api';

interface User {
  id: string;
  email: string;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
}

interface AuthActions {
  initialize: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const TOKEN_KEY = 'mapventure_token';
const USER_KEY = 'mapventure_user';

/**
 * Authentication store using Zustand
 * Persists token and user data in secure storage
 */
export const useAuthStore = create<AuthState & AuthActions>((set, get) => ({
  user: null,
  token: null,
  isLoading: true,
  isAuthenticated: false,

  /**
   * Initialize auth state from secure storage
   */
  initialize: async () => {
    try {
      const [token, userJson] = await Promise.all([
        SecureStore.getItemAsync(TOKEN_KEY),
        SecureStore.getItemAsync(USER_KEY),
      ]);

      if (token && userJson) {
        const user = JSON.parse(userJson) as User;
        set({
          token,
          user,
          isAuthenticated: true,
          isLoading: false,
        });
      } else {
        set({ isLoading: false });
      }
    } catch (error) {
      console.error('Failed to initialize auth:', error);
      set({ isLoading: false });
    }
  },

  /**
   * Login with email and password
   */
  login: async (email: string, password: string) => {
    set({ isLoading: true });

    try {
      const response = await authApi.login(email, password);

      // Save to secure storage
      await Promise.all([
        SecureStore.setItemAsync(TOKEN_KEY, response.token),
        SecureStore.setItemAsync(USER_KEY, JSON.stringify(response.user)),
      ]);

      set({
        token: response.token,
        user: response.user,
        isAuthenticated: true,
        isLoading: false,
      });
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  /**
   * Register new user
   */
  register: async (email: string, password: string) => {
    set({ isLoading: true });

    try {
      const response = await authApi.register(email, password);

      // Save to secure storage
      await Promise.all([
        SecureStore.setItemAsync(TOKEN_KEY, response.token),
        SecureStore.setItemAsync(USER_KEY, JSON.stringify(response.user)),
      ]);

      set({
        token: response.token,
        user: response.user,
        isAuthenticated: true,
        isLoading: false,
      });
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  /**
   * Logout and clear stored data
   */
  logout: async () => {
    try {
      await Promise.all([
        SecureStore.deleteItemAsync(TOKEN_KEY),
        SecureStore.deleteItemAsync(USER_KEY),
      ]);
    } catch (error) {
      console.error('Failed to clear secure storage:', error);
    }

    set({
      user: null,
      token: null,
      isAuthenticated: false,
    });
  },
}));

