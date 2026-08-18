# Mapventure Backend

Node.js + Express + TypeScript backend for Mapventure mobile game.

## Setup

### Prerequisites

- Node.js 18+
- Docker (for PostgreSQL)

### Environment Variables

Create a `.env` file in the `backend/` directory:

```bash
# Database
DATABASE_URL="postgresql://mapventure:mapventure_secret@localhost:5432/mapventure?schema=public"

# JWT
JWT_SECRET="your-super-secret-jwt-key-change-in-production"
JWT_EXPIRES_IN="7d"

# Server
PORT=3002
NODE_ENV=development
```

### Running the Database

From the project root:

```bash
# Start PostgreSQL container
npm run db:up

# Run migrations
npm run db:migrate

# Seed the database with story data
npm run db:seed
```

`db:seed` replaces stories, missions, items and progress from
`public/mission-data.json`. It leaves user accounts alone, and validates the
whole file before writing anything — a bad reference or a free mission sitting
after a paid one fails the run rather than seeding a subtly broken story.

### Running the Tests

```bash
# From the project root: both workspaces
npm test
npm run typecheck

# Or one at a time
npm run test:backend
npm run test:mobile
```

The backend suite needs the database running (`npm run db:up`).

### Running the Server

```bash
# Development mode (with hot reload)
npm run dev:backend

# Or from backend directory
npm run dev
```

## API Endpoints

### Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Login user |
| GET | `/api/auth/me` | Get current user (auth required) |

### Stories

All routes require authentication.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/stories` | The catalogue: one entry per story, with counts and this player's progress. Carries no mission content. |
| GET | `/api/stories/:key` | One story's playable detail: items and missions, with locked missions reduced to metadata. |
| GET | `/api/stories/:key/progress` | This player's progress in one story. |
| PUT | `/api/stories/:key/progress` | Save progress. Rejects a `currentMissionKey` the player has not unlocked. |

### Entitlement

A mission is unlocked when it is free or the player owns the full game. A
locked mission is sent as `{ key, name, sortOrder, locked: true }` and nothing
else — no coordinates, content, puzzle note, choices or item grant. Items are
sent to every player regardless of entitlement (a free player holding a key
for a door they cannot open yet is the intended teaser), except that
`usageData.clueText` travels only when some unlocked mission grants the item.

The rules live in `src/lib/entitlement.ts` and are unit-tested there.

## Request/Response Examples

### Register

```bash
POST /api/auth/register
Content-Type: application/json

{
  "email": "player@example.com",
  "password": "secret123"
}
```

### Login

```bash
POST /api/auth/login
Content-Type: application/json

{
  "email": "player@example.com",
  "password": "secret123"
}

# Response:
{
  "message": "Login successful",
  "user": { "id": "...", "email": "..." },
  "token": "eyJhbGciOiJI..."
}
```

### List Stories (with auth)

```bash
GET /api/stories
Authorization: Bearer <token>
```

### Get One Story (with auth)

```bash
GET /api/stories/brno-noir
Authorization: Bearer <token>
```

### Update Progress

```bash
PUT /api/stories/brno-noir/progress
Authorization: Bearer <token>
Content-Type: application/json

{
  "currentMissionKey": "zelnak",
  "playerItems": ["magnifying_glass", "encrypted_note"],
  "playerChoices": ["follow_money"]
}
```

