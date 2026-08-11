import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { resetDb } from './helpers/db.js';

const app = createApp();

describe('POST /api/auth/register', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('returns 201 and a token for a valid email and password', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@test.dev', password: 'password123' });

    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
  });

  it('creates no GameProgress rows for the new user', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@test.dev', password: 'password123' });

    const count = await prisma.gameProgress.count({
      where: { userId: res.body.user.id },
    });
    expect(count).toBe(0);
  });

  it('allows login with the same credentials afterward', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@test.dev', password: 'password123' })
      .expect(201);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@test.dev', password: 'password123' });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
  });
});
