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
 * Get your free API key at: https://cloud.maptiler.com/account/keys/
 * Free tier includes 100,000 requests/month - plenty for development!
 *
 * Replace this demo key with your own for production use.
 */
const MAPTILER_API_KEY = "T4VYdBLiuumvbK4W2qGU";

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
const MAPTILER_STYLE = "toner-v2"; // Dark theme matches your app
// const MAPTILER_STYLE = "streets-v2-dark"; // Dark theme matches your app

export const CONFIG = {
  API_BASE_URL: `${DEV_API_URL}/api`,

  // MapLibre style URL
  // Option 1: MapTiler (detailed maps with buildings, POIs - requires free API key)
  MAP_STYLE_URL: `https://api.maptiler.com/maps/${MAPTILER_STYLE}/style.json?key=${MAPTILER_API_KEY}`,

  // Option 2: OpenFreeMap (free, no API key, but less detailed)
  // MAP_STYLE_URL: 'https://tiles.openfreemap.org/styles/liberty',

  // Map defaults
  DEFAULT_CENTER: {
    latitude: 49.20801880401817,
    longitude: 16.62234832689191,
  },
  DEFAULT_ZOOM: 10,
  MIN_ZOOM: 7,
};
