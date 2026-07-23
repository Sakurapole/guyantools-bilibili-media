export const SESSION_SECRET_KEY = 'bilibili.session';

export type BilibiliLoginState =
  | { status: 'logged-out' }
  | { status: 'waiting' }
  | { status: 'scanned' }
  | { status: 'logged-in' }
  | { status: 'expired' }
  | { status: 'error'; message: string };

export type BilibiliQrCode = { url: string; key: string };

type BilibiliAuthApi = {
  network: { fetch(input: { url: string; headers?: Record<string, string>; responseType?: 'json' }): Promise<{ body: unknown }> };
  secrets: { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; delete(key: string): Promise<void> };
};

const QR_HEADERS = { Referer: 'https://www.bilibili.com/' };
const QR_GENERATE_URL = 'https://passport.bilibili.com/x/passport-login/web/qrcode/generate';
const QR_POLL_URL = 'https://passport.bilibili.com/x/passport-login/web/qrcode/poll';
const COOKIE_NAMES = ['SESSDATA', 'bili_jct', 'DedeUserID', 'buvid3'];

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' ? value as Record<string, unknown> : undefined;
}

function extractCookie(urlValue: unknown) {
  if (typeof urlValue !== 'string') throw new Error('BILIBILI_LOGIN_COOKIE_MISSING');
  const url = new URL(urlValue);
  const pairs = COOKIE_NAMES.flatMap(name => {
    const value = url.searchParams.get(name);
    return value ? [`${name}=${value}`] : [];
  });
  if (!pairs.some(pair => pair.startsWith('SESSDATA='))) throw new Error('BILIBILI_LOGIN_COOKIE_MISSING');
  return pairs.join('; ');
}

export class BilibiliAuth {
  constructor(private readonly api: BilibiliAuthApi) {}

  async start(): Promise<BilibiliQrCode> {
    const response = await this.api.network.fetch({ url: QR_GENERATE_URL, headers: QR_HEADERS, responseType: 'json' });
    const payload = asRecord(response.body);
    const data = asRecord(payload?.data);
    if (payload?.code !== 0 || typeof data?.url !== 'string' || typeof data?.qrcode_key !== 'string') throw new Error('BILIBILI_LOGIN_QR_UNAVAILABLE');
    return { url: data.url, key: data.qrcode_key };
  }

  async poll(key: string): Promise<BilibiliLoginState> {
    const response = await this.api.network.fetch({ url: `${QR_POLL_URL}?qrcode_key=${encodeURIComponent(key)}`, headers: QR_HEADERS, responseType: 'json' });
    const payload = asRecord(response.body);
    const data = asRecord(payload?.data);
    const code = data?.code;
    if (payload?.code !== 0 || typeof code !== 'number') return { status: 'error', message: 'BILIBILI_LOGIN_POLL_FAILED' };
    if (code === 0) {
      await this.api.secrets.set(SESSION_SECRET_KEY, extractCookie(data?.url));
      return { status: 'logged-in' };
    }
    if (code === 86101) return { status: 'waiting' };
    if (code === 86090) return { status: 'scanned' };
    if (code === 86038) return { status: 'expired' };
    return { status: 'error', message: 'BILIBILI_LOGIN_POLL_FAILED' };
  }

  async getStatus(): Promise<BilibiliLoginState> {
    return await this.api.secrets.get(SESSION_SECRET_KEY) ? { status: 'logged-in' } : { status: 'logged-out' };
  }

  async logout(): Promise<BilibiliLoginState> {
    await this.api.secrets.delete(SESSION_SECRET_KEY);
    return { status: 'logged-out' };
  }
}
