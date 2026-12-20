// Tenant isolation: a member of mandal A must never see mandal B (spec, Privacy & Security).
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import request from 'supertest';
import { MandalModel, UserModel, type MandalDoc } from '../src/models';
import { attachSocketServer } from '../src/realtime/socket';
import { addMember, createMandal, loginMember, nextMobile, setupTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let mandalA: MandalDoc;
let mandalB: MandalDoc;
let tokenA = '';

beforeAll(async () => {
  ctx = await setupTestApp();
  mandalA = await createMandal();
  mandalB = await createMandal();
  const mobile = nextMobile();
  const login = await loginMember(ctx, mobile);
  tokenA = login.accessToken;
  const user = (await UserModel.findOne({ mobile }))!;
  await addMember(mandalA, user, 'VIEWER');
});
afterAll(async () => {
  await ctx.close();
});

describe('mandal routes', () => {
  it('lets a member open their own mandal', async () => {
    const res = await request(ctx.app).get(`/api/v1/mandals/${mandalA.id}`).set('Authorization', `Bearer ${tokenA}`).expect(200);
    expect(res.body).toMatchObject({ role: 'VIEWER', readOnly: false, mandal: { id: mandalA.id } });
  });

  it('returns 403 for another mandal, a made-up id, or a malformed id', async () => {
    const auth = { Authorization: `Bearer ${tokenA}` };
    await request(ctx.app).get(`/api/v1/mandals/${mandalB.id}`).set(auth).expect(403);
    await request(ctx.app).get('/api/v1/mandals/0123456789abcdef01234567').set(auth).expect(403);
    await request(ctx.app).get('/api/v1/mandals/not-an-id').set(auth).expect(403);
    await request(ctx.app).get(`/api/v1/mandals/${mandalA.id}`).expect(401);
  });

  it('marks a suspended mandal read-only', async () => {
    await MandalModel.updateOne({ _id: mandalA._id }, { $set: { status: 'SUSPENDED' } });
    const res = await request(ctx.app).get(`/api/v1/mandals/${mandalA.id}`).set('Authorization', `Bearer ${tokenA}`).expect(200);
    expect(res.body.readOnly).toBe(true);
    await MandalModel.updateOne({ _id: mandalA._id }, { $set: { status: 'ACTIVE' } });
  });
});

describe('public mandal page data', () => {
  it('shows approved mandals and hides ones that are still pending', async () => {
    const res = await request(ctx.app).get(`/api/v1/public/mandals/${mandalA.slug}`).expect(200);
    expect(res.body).toMatchObject({ slug: mandalA.slug, collecting: false, name: { en: mandalA.name.en } });
    const pending = await createMandal({ status: 'PENDING' });
    await request(ctx.app).get(`/api/v1/public/mandals/${pending.slug}`).expect(404);
    await request(ctx.app).get('/api/v1/public/mandals/no-such-mandal').expect(404);
  });
});

describe('realtime rooms', () => {
  let server: Server;
  let url = '';
  const sockets: Socket[] = [];

  beforeAll(async () => {
    server = createServer(ctx.app);
    attachSocketServer(server, ctx.deps);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    sockets.forEach((s) => s.disconnect());
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  function open(token?: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = connect(url, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false });
      sockets.push(socket);
      socket.on('connect', () => resolve(socket));
      socket.on('connect_error', reject);
    });
  }

  const join = (socket: Socket, mandalId: string) =>
    new Promise<{ ok: boolean; error?: string }>((resolve) => socket.emit('mandal:join', { mandalId }, resolve));

  it('refuses connections without a valid member token', async () => {
    await expect(open()).rejects.toThrow('UNAUTHORIZED');
    await expect(open('bad-token')).rejects.toThrow('UNAUTHORIZED');
  });

  it('lets a member join only their own mandal room', async () => {
    const socket = await open(tokenA);
    expect(await join(socket, mandalA.id)).toEqual({ ok: true });
    expect(await join(socket, mandalB.id)).toEqual({ ok: false, error: 'FORBIDDEN' });
    expect(await join(socket, 'garbage')).toEqual({ ok: false, error: 'FORBIDDEN' });
  });
});
