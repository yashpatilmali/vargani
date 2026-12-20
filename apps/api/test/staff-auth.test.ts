import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { totpCode, totpStep } from '../src/lib/totp';
import { StaffUserModel } from '../src/models';
import { hashPassword } from '../src/modules/staff-auth/staff-auth.service';
import { loginMember, nextMobile, setupTestApp, type TestContext } from './helpers';

let ctx: TestContext;
const PASSWORD = 'Correct-Horse-9';

beforeAll(async () => {
  ctx = await setupTestApp();
  const passwordHash = await hashPassword(PASSWORD);
  await StaffUserModel.create([
    { email: 'admin@test.local', name: 'Admin', role: 'SUPER_ADMIN', passwordHash },
    { email: 'locked@test.local', name: 'Locked', role: 'SUPPORT', passwordHash },
  ]);
});
afterAll(async () => {
  await ctx.close();
});

function passwordStep(email: string, password = PASSWORD) {
  return request(ctx.app).post('/api/v1/admin/auth/login').send({ email, password });
}

describe('staff login with TOTP', () => {
  let secret = '';
  let backupCodes: string[] = [];

  it('rejects wrong passwords and unknown emails the same way', async () => {
    const wrong = await passwordStep('admin@test.local', 'wrong-password').expect(401);
    const unknown = await passwordStep('nobody@test.local').expect(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('enrolls an authenticator on first login and returns backup codes once', async () => {
    const login = await passwordStep('ADMIN@test.local').expect(200);
    expect(login.body.step).toBe('enroll');
    const setup = await request(ctx.app).post('/api/v1/admin/auth/2fa/setup').send({ mfaToken: login.body.mfaToken }).expect(200);
    expect(setup.body.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(setup.body.otpauthUrl).toContain('otpauth://totp/');
    secret = setup.body.secret;

    await request(ctx.app)
      .post('/api/v1/admin/auth/2fa/enable')
      .send({ mfaToken: login.body.mfaToken, code: '000000' })
      .expect(401);

    const enabled = await request(ctx.app)
      .post('/api/v1/admin/auth/2fa/enable')
      .send({ mfaToken: login.body.mfaToken, code: totpCode(secret, totpStep()) })
      .expect(200);
    expect(enabled.body.staff).toMatchObject({ email: 'admin@test.local', role: 'SUPER_ADMIN' });
    expect(enabled.body.backupCodes).toHaveLength(8);
    backupCodes = enabled.body.backupCodes;
    const cookie = (enabled.headers['set-cookie'] as unknown as string[])[0]!;
    expect(cookie).toMatch(/^vg_art=/);
    expect(cookie).toMatch(/Path=\/api\/v1\/admin\/auth/);
    expect(cookie).toMatch(/SameSite=Strict/i);

    const me = await request(ctx.app).get('/api/v1/admin/me').set('Authorization', `Bearer ${enabled.body.accessToken}`).expect(200);
    expect(me.body.staff.name).toBe('Admin');

    const refreshed = await request(ctx.app).post('/api/v1/admin/auth/refresh').set('Cookie', cookie.split(';')[0]!).expect(200);
    expect(refreshed.body.accessToken).toBeTypeOf('string');
  });

  it('does not accept the same authenticator code twice', async () => {
    const login = await passwordStep('admin@test.local').expect(200);
    expect(login.body.step).toBe('verify');
    const staff = (await StaffUserModel.findOne({ email: 'admin@test.local' }))!;
    const usedStep = staff.totp.lastUsedStep!;
    const replay = await request(ctx.app)
      .post('/api/v1/admin/auth/2fa')
      .send({ mfaToken: login.body.mfaToken, code: totpCode(secret, usedStep) })
      .expect(401);
    expect(replay.body.error.code).toBe('MFA_INVALID');
    // The code for the following step is fresh and inside the allowed clock drift, so it works.
    await request(ctx.app)
      .post('/api/v1/admin/auth/2fa')
      .send({ mfaToken: login.body.mfaToken, code: totpCode(secret, usedStep + 1) })
      .expect(200);
  });

  it('accepts each backup code once', async () => {
    const first = await passwordStep('admin@test.local').expect(200);
    await request(ctx.app).post('/api/v1/admin/auth/2fa').send({ mfaToken: first.body.mfaToken, code: backupCodes[0] }).expect(200);
    const second = await passwordStep('admin@test.local').expect(200);
    await request(ctx.app).post('/api/v1/admin/auth/2fa').send({ mfaToken: second.body.mfaToken, code: backupCodes[0] }).expect(401);
  });

  it('keeps member and staff tokens apart', async () => {
    const { accessToken } = await loginMember(ctx, nextMobile());
    await request(ctx.app).get('/api/v1/admin/me').set('Authorization', `Bearer ${accessToken}`).expect(401);
  });

  it('locks the account after 5 wrong passwords', async () => {
    for (let i = 0; i < 5; i += 1) await passwordStep('locked@test.local', 'bad-password').expect(401);
    const locked = await passwordStep('locked@test.local').expect(423);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
  });
});
