# Mapventure

An interactive map-based adventure game where players explore real-world locations to complete missions.

## Architecture

This is a monorepo containing:

- **`/mobile`** - React Native (Expo) mobile app
- **`/backend`** - Node.js REST API with Express and Prisma

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Mobile App    │────▶│   Backend API   │────▶│   PostgreSQL    │
│  (Expo + RN)    │     │  (Express + TS) │     │   (Docker)      │
└─────────────────┘     └─────────────────┘     └─────────────────┘
```

## Quick Start

### Prerequisites

- Node.js 18+
- Docker (for PostgreSQL)
- Expo CLI (`npm install -g expo-cli`)

### 1. Clone and Install

```bash
git clone <repository-url>
cd mapventure
npm install
```

### 2. Start the Database

```bash
npm run db:up
```

### 3. Set Up Backend

Create `backend/.env`:

```bash
DATABASE_URL="postgresql://mapventure:mapventure_secret@localhost:5433/mapventure?schema=public"
JWT_SECRET="your-super-secret-jwt-key-change-in-production"
JWT_EXPIRES_IN="7d"
PORT=3002
NODE_ENV=development
```

Run migrations and seed:

```bash
npm run db:migrate
npm run db:seed
```

### 4. Start Backend

```bash
npm run dev:backend
```

### 5. Start Mobile App

In a new terminal:

```bash
npm run dev:mobile
```

Then press `i` for iOS Simulator or `a` for Android Emulator.

## Project Scripts

| Script                | Description                     |
| --------------------- | ------------------------------- |
| `npm run dev:backend` | Start backend in dev mode       |
| `npm run dev:mobile`  | Start Expo dev server           |
| `npm run db:up`       | Start PostgreSQL container      |
| `npm run db:down`     | Stop PostgreSQL container       |
| `npm run db:migrate`  | Run Prisma migrations           |
| `npm run db:seed`     | Seed database with mission data |
| `npm run db:studio`   | Open Prisma Studio              |

## Game Features

- **Mission System**: Story-driven missions with locations to discover
- **Choice System**: Branching narrative based on player decisions
- **Inventory**: Collect and use items to aid your adventure
- **Real-world Exploration**: Use GPS to verify you've reached locations
- **Progress Sync**: Game progress saved to backend

## Tech Stack

### Mobile

- React Native with Expo
- Expo Router for navigation
- NativeWind (Tailwind CSS)
- @rnmapbox/maps for maps
- expo-location for GPS
- Zustand for state management
- expo-secure-store for auth tokens

### Backend

- Express.js with TypeScript
- Prisma ORM
- PostgreSQL database
- JWT authentication
- Zod validation

## API Documentation

See [backend/README.md](backend/README.md) for API endpoints.

## Mobile App Documentation

See [mobile/README.md](mobile/README.md) for mobile setup details.

## License

MIT
