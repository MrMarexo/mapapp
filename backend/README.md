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

# Seed the database with mission data
npm run db:seed
```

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

### Missions

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/missions` | Get all missions + items + config (auth required) |
| GET | `/api/missions/:key` | Get single mission by key (auth required) |

### Progress

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/progress` | Get user's game progress (auth required) |
| PUT | `/api/progress` | Update game progress (auth required) |
| DELETE | `/api/progress` | Reset game progress (auth required) |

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

### Get Missions (with auth)

```bash
GET /api/missions
Authorization: Bearer <token>
```

### Update Progress

```bash
PUT /api/progress
Authorization: Bearer <token>
Content-Type: application/json

{
  "currentMissionIndex": 2,
  "playerItems": ["magnifying_glass", "encrypted_note"],
  "playerChoices": ["follow_money"]
}
```

