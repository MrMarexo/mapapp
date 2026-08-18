import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * The only module that talks to AsyncStorage.
 *
 * Deliberately thin and deliberately untested: everything worth testing lives
 * above it in contentCache, which can be pointed at a fake. Keeping the
 * untestable edge this small is the point.
 */

export async function readString(key: string): Promise<string | null> {
  return AsyncStorage.getItem(key);
}

export async function writeString(key: string, value: string): Promise<void> {
  await AsyncStorage.setItem(key, value);
}

export async function removeKey(key: string): Promise<void> {
  await AsyncStorage.removeItem(key);
}

export async function allKeys(): Promise<string[]> {
  return [...(await AsyncStorage.getAllKeys())];
}
