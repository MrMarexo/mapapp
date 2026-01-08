# Mapventure Mobile App

React Native (Expo) mobile app for the Mapventure game.

## Prerequisites

- Node.js 18+
- Expo CLI (`npm install -g expo-cli`)
- iOS Simulator (Mac only) or Android Emulator
- Backend server running (see `/backend/README.md`)

## Setup

### 1. Install Dependencies

From the project root:

```bash
npm install
```

Or from the mobile directory:

```bash
cd mobile
npm install
```

### 2. Configure API URL

Edit `services/config.ts` to point to your backend:

- **iOS Simulator**: `http://localhost:3001`
- **Android Emulator**: `http://10.0.2.2:3001`
- **Physical Device**: Use your computer's local IP (e.g., `http://192.168.1.100:3001`)

### 3. Configure Mapbox

The app uses Mapbox for maps. The public access token is already configured.

For production, you'll need to:
1. Create a Mapbox account at https://www.mapbox.com
2. Get a secret token for iOS/Android builds
3. Update `app.json` with your secret token

### 4. Run the App

```bash
# Start Expo dev server
npm run start

# Run on iOS Simulator
npm run ios

# Run on Android Emulator
npm run android
```

## Project Structure

```
mobile/
├── app/                    # Expo Router screens
│   ├── (auth)/             # Auth screens (login, register)
│   ├── (game)/             # Game screens (map)
│   ├── _layout.tsx         # Root layout
│   └── index.tsx           # Entry redirect
├── components/             # Reusable components
│   ├── Map.tsx             # Mapbox map component
│   ├── Button.tsx          # Custom button
│   └── Modal/              # Modal components
├── hooks/                  # Custom React hooks
│   └── useLocation.ts      # Location management
├── services/               # API services
│   ├── api.ts              # API client
│   └── config.ts           # App configuration
├── stores/                 # Zustand state stores
│   ├── authStore.ts        # Authentication state
│   └── gameStore.ts        # Game state
├── types/                  # TypeScript definitions
└── assets/                 # Images, fonts, etc.
```

## Features

- **Authentication**: Email-based login/register with secure token storage
- **Interactive Map**: Mapbox-powered map with custom styling
- **Mission System**: Complete missions by reaching real-world locations
- **Choice System**: Branching narrative based on player choices
- **Inventory**: Collect and use items to aid your adventure
- **Progress Sync**: Game progress saved to backend

## Building for Production

### iOS

```bash
# Generate native iOS project
npx expo prebuild --platform ios

# Build with EAS
npx eas build --platform ios
```

### Android

```bash
# Generate native Android project
npx expo prebuild --platform android

# Build with EAS
npx eas build --platform android
```

## Troubleshooting

### "Network request failed"
- Check backend is running
- Verify API URL in `services/config.ts`
- For physical devices, ensure same WiFi network

### Map not loading
- Check Mapbox access token
- Ensure network connectivity
- Check Mapbox style URL exists

### Location not working
- Grant location permissions when prompted
- For iOS Simulator: Features > Location > Custom Location
- For Android Emulator: Extended controls > Location

