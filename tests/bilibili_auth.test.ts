import { describe, expect, it, vi } from 'vitest';
import { BilibiliAuth, SESSION_SECRET_KEY } from '../src/domain/bilibili_auth';

describe('BilibiliAuth', () => {
  it('stores only the usable Bilibili cookie pairs after QR login succeeds', async () => {
    const api = {
      network: { fetch: vi.fn(async () => ({ body: { code: 0, data: { code: 0, url: 'https://passport.bilibili.com/?SESSDATA=abc&bili_jct=csrf&DedeUserID=42' } } })) },
      secrets: { get: vi.fn(), set: vi.fn(async () => undefined), delete: vi.fn(async () => undefined) },
    };
    const auth = new BilibiliAuth(api);

    await expect(auth.poll('qr-key')).resolves.toEqual({ status: 'logged-in' });
    expect(api.secrets.set).toHaveBeenCalledWith(SESSION_SECRET_KEY, 'SESSDATA=abc; bili_jct=csrf; DedeUserID=42');
  });

  it('reports expiry and deletes a stored session on logout', async () => {
    const api = {
      network: { fetch: vi.fn(async () => ({ body: { code: 0, data: { code: 86038 } } })) },
      secrets: { get: vi.fn(async () => 'SESSDATA=abc'), set: vi.fn(), delete: vi.fn(async () => undefined) },
    };
    const auth = new BilibiliAuth(api);

    await expect(auth.poll('expired-key')).resolves.toEqual({ status: 'expired' });
    await expect(auth.logout()).resolves.toEqual({ status: 'logged-out' });
    expect(api.secrets.delete).toHaveBeenCalledWith(SESSION_SECRET_KEY);
  });
});
