/**
 * App configuration
 *
 * In development, use your local backend URL
 * In production, change this to your deployed backend URL
 */

/**
 * Host serving the dev backend.
 *
 * Machine-specific, so it lives in mobile/.env rather than in source:
 *   EXPO_PUBLIC_DEV_API_HOST=192.168.0.239
 *
 * The iOS Simulator reaches the host machine on localhost (the default), but
 * the Android emulator needs 10.0.2.2 and a physical device needs your
 * machine's LAN IP - which changes whenever the network does.
 */
const DEV_API_HOST = process.env.EXPO_PUBLIC_DEV_API_HOST ?? "localhost";

const DEV_API_URL = __DEV__
  ? `http://${DEV_API_HOST}:3002`
  : "https://your-production-api.com";

/**
 * MapTiler API Key
 *
 * Set EXPO_PUBLIC_MAPTILER_API_KEY in mobile/.env - see mobile/.env.example.
 * Get a free key at: https://cloud.maptiler.com/account/keys/
 * Free tier includes 100,000 requests/month - plenty for development!
 *
 * Note: Expo inlines EXPO_PUBLIC_* values into the JS bundle, so this key is
 * still readable in a shipped build. Restrict it to the app's bundle IDs in the
 * MapTiler dashboard rather than relying on it staying secret.
 */
const MAPTILER_API_KEY = process.env.EXPO_PUBLIC_MAPTILER_API_KEY ?? "";

/**
 * Available MapTiler Styles (all include buildings, POIs, terrain):
 * - streets-v2       : Full detailed street map (like Google Maps)
 * - streets-v2-dark  : Dark theme street map
 * - outdoor-v2       : Great for adventure/hiking apps
 * - basic-v2         : Clean, simple map
 * - topo-v2          : Topographic with elevation
 * - satellite        : Satellite imagery
 * - hybrid           : Satellite + labels
 */
const MAPTILER_STYLE = "streets-v2-dark"; // Dark theme matches the app palette

// Keyless fallback, so the map still renders when no MapTiler key is set.
// Less detailed than MapTiler and light rather than dark.
const OPENFREEMAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

if (__DEV__ && !MAPTILER_API_KEY) {
  console.warn(
    "EXPO_PUBLIC_MAPTILER_API_KEY is not set - falling back to OpenFreeMap. " +
      "Copy mobile/.env.example to mobile/.env and add your key."
  );
}

export const CONFIG = {
  API_BASE_URL: `${DEV_API_URL}/api`,

  // MapLibre style URL: MapTiler when a key is configured, OpenFreeMap otherwise
  MAP_STYLE_URL: MAPTILER_API_KEY
    ? `https://api.maptiler.com/maps/${MAPTILER_STYLE}/style.json?key=${MAPTILER_API_KEY}`
    : OPENFREEMAP_STYLE_URL,

  // Map defaults
  DEFAULT_CENTER: {
    latitude: 49.20801880401817,
    longitude: 16.62234832689191,
  },
  DEFAULT_ZOOM: 10,
  MIN_ZOOM: 7,
};
