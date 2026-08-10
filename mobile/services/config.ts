/**
 * App configuration
 *
 * In development, use your local backend URL
 * In production, change this to your deployed backend URL
 */

// Your local machine IP - update this if your IP changes
const LOCAL_IP = "10.0.1.31";

// For iOS Simulator: localhost works
// For Expo Go / physical device: use your machine's IP
const DEV_API_URL = __DEV__
  ? `http://${LOCAL_IP}:3001`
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
