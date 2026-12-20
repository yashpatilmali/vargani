import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { trusted } from 'mongoose';
import request from 'supertest';
import { SessionModel, MembershipModel } from '../src/models';
import { addMember, createMandal, loginMember, nextMobile, setupTestApp, type TestContext } from './helpers';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await setupTestApp();
});
afterAll(async () => {
  await ctx.close();
});

describe('member OTP login', () => {
  it('rejects an invalid mobile number', async () => {
    const res = await request(ctx.app).post('/api/v1/auth/otp/request').send({ mobile: '12345' }).expect(400);
    expect(res.body.error.code).toBe('INVALID_MOBILE');
  });

  it('enforces a gap between OTP requests', async () => {
    const mobile = nextMobile();
    await request(ctx.app).post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
    const res = await request(ctx.app).post('/api/v1/auth/otp/request').send({ mobile }).expect(429);
    expect(res.body.error.code).toBe('OTP_COOLDOWN');
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('cancels the OTP after 5 wrong tries', async () => {
    const mobile = nextMobile();
    await request(ctx.app).post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
    const right = ctx.otp.lastCodeFor(mobile)!;
    const wrong = right === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i += 1) {
      const res = await request(ctx.app).post('/api/v1/auth/otp/verify').send({ mobile, code: wrong }).expect(400);
      expect(res.body.error.code).toBe('OTP_INVALID');
    }
    const fifth = await request(ctx.app).post('/api/v1/auth/otp/verify').send({ mobile, code: wrong }).expect(429);
    expect(fifth.body.error.code).toBe('OTP_TOO_MANY_ATTEMPTS');
    // Even the right code no longer works.
    await request(ctx.app).post('/api/v1/auth/otp/verify').send({ mobile, code: right }).expect(400);
  });

  it('logs in, sets an httpOnly refresh cookie, and returns memberships', async () => {
    const mobile = nextMobile();
    const mandal = await createMandal();
    await request(ctx.app).post('/api/v1/auth/otp/request').send({ mobile: mobile.slice(3) }).expect(200);
    const code = ctx.otp.lastCodeFor(mobile)!;
    expect(code).toMatch(/^\d{6}$/);

    // An invitation made before the first login becomes active on login.
    const { UserModel } = await import('../src/models');
    const invited = await UserModel.create({ mobile, name: 'नवीन सदस्य' });
    await MembershipModel.create({ mandalId: mandal._id, userId: invited._id, role: 'COLLECTOR', status: 'INVITED' });

    const res = await request(ctx.app).post('/api/v1/auth/otp/verify').send({ mobile, code }).expect(200);
    expect(res.body.accessToken).toBeTypeOf('string');
    expect(res.body.refreshToken).toBeUndefined();
    expect(res.body.user.mobile).toBe(mobile);
    expect(res.body.memberships).toHaveLength(1);
    expect(res.body.memberships[0]).toMatchObject({ role: 'COLLECTOR', status: 'ACTIVE', mandalId: mandal.id });

    const cookie = (res.headers['set-cookie'] as unknown as string[])[0]!;
    expect(cookie).toMatch(/^vg_rt=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it('protects /me and lets members update their profile', async () => {
    await request(ctx.app).get('/api/v1/me').expect(401);
    await request(ctx.app).get('/api/v1/me').set('Authorization', 'Bearer not-a-token').expect(401);

    const { accessToken } = await loginMember(ctx, nextMobile());
    const auth = { Authorization: `Bearer ${accessToken}` };
    const me = await request(ctx.app).get('/api/v1/me').set(auth).expect(200);
    expect(me.body.memberships).toEqual([]);

    const updated = await request(ctx.app).patch('/api/v1/me').set(auth).send({ name: 'गणेश', preferredLang: 'hi' }).expect(200);
    expect(updated.body.user).toMatchObject({ name: 'गणेश', preferredLang: 'hi' });
    await request(ctx.app).patch('/api/v1/me').set(auth).send({ role: 'OWNER' }).expect(400);
  });
});

describe('refresh token rotation', () => {
  it('rotates the token, retries a near-simultaneous refresh, and revokes the family on later reuse', async () => {
    const { cookie: first } = await loginMember(ctx, nextMobile());

    const rotated = await request(ctx.app).post('/api/v1/auth/refresh').set('Cookie', first).expect(200);
    expect(rotated.body.accessToken).toBeTypeOf('string');
    const second = (rotated.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    expect(second).not.toBe(first);

    // The same old token again within seconds: probably a second tab, so "retry", not theft.
    const race = await request(ctx.app).post('/api/v1/auth/refresh').set('Cookie', first).expect(409);
    expect(race.body.error.code).toBe('REFRESH_RETRY');

    // Much later, the old token shows up again: treat as stolen and revoke the whole family.
    await SessionModel.updateMany(
      { revokedAt: trusted({ $ne: null }) },
      { $set: { revokedAt: new Date(Date.now() - 60_000) } },
    );
    const reuse = await request(ctx.app).post('/api/v1/auth/refresh').set('Cookie', first).expect(401);
    expect(reuse.body.error.code).toBe('SESSION_EXPIRED');
    await request(ctx.app).post('/api/v1/auth/refresh').set('Cookie', second).expect(401);
  });

  it('logs out', async () => {
    const { cookie } = await loginMember(ctx, nextMobile());
    await request(ctx.app).post('/api/v1/auth/logout').set('Cookie', cookie).expect(200);
    await request(ctx.app).post('/api/v1/auth/refresh').set('Cookie', cookie).expect(401);
  });

  it('gives the Android app its refresh token in the body instead of a cookie', async () => {
    const mobile = nextMobile();
    await request(ctx.app).post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
    const res = await request(ctx.app)
      .post('/api/v1/auth/otp/verify')
      .set('X-Client', 'mobile')
      .send({ mobile, code: ctx.otp.lastCodeFor(mobile) })
      .expect(200);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.body.refreshToken).toBeTypeOf('string');

    const refreshed = await request(ctx.app)
      .post('/api/v1/auth/refresh')
      .set('X-Client', 'mobile')
      .set('X-Refresh-Token', res.body.refreshToken)
      .expect(200);
    expect(refreshed.body.refreshToken).not.toBe(res.body.refreshToken);
  });
});

describe('member lists', () => {
  it('lists every mandal a person belongs to', async () => {
    const mobile = nextMobile();
    const { accessToken } = await loginMember(ctx, mobile);
    const { UserModel } = await import('../src/models');
    const user = (await UserModel.findOne({ mobile }))!;
    const a = await createMandal();
    const b = await createMandal();
    await addMember(a, user, 'OWNER');
    await addMember(b, user, 'VIEWER');
    const me = await request(ctx.app).get('/api/v1/me').set('Authorization', `Bearer ${accessToken}`).expect(200);
    expect(me.body.memberships.map((m: { role: string }) => m.role).sort()).toEqual(['OWNER', 'VIEWER']);
  });
});
