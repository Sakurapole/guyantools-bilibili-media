export const SESSION_SECRET_KEY = 'bilibili.session';
const QR_HEADERS = { Referer: 'https://www.bilibili.com/' };
const QR_GENERATE_URL = 'https://passport.bilibili.com/x/passport-login/web/qrcode/generate';
const QR_POLL_URL = 'https://passport.bilibili.com/x/passport-login/web/qrcode/poll';
const COOKIE_NAMES = ['SESSDATA', 'bili_jct', 'DedeUserID', 'buvid3'];
function asRecord(value) {
    return value && typeof value === 'object' ? value : undefined;
}
function extractCookie(urlValue) {
    if (typeof urlValue !== 'string')
        throw new Error('BILIBILI_LOGIN_COOKIE_MISSING');
    const url = new URL(urlValue);
    const pairs = COOKIE_NAMES.flatMap(name => {
        const value = url.searchParams.get(name);
        return value ? [`${name}=${value}`] : [];
    });
    if (!pairs.some(pair => pair.startsWith('SESSDATA=')))
        throw new Error('BILIBILI_LOGIN_COOKIE_MISSING');
    return pairs.join('; ');
}
export class BilibiliAuth {
    api;
    constructor(api) {
        this.api = api;
    }
    async start() {
        const response = await this.api.network.fetch({ url: QR_GENERATE_URL, headers: QR_HEADERS, responseType: 'json' });
        const payload = asRecord(response.body);
        const data = asRecord(payload?.data);
        if (payload?.code !== 0 || typeof data?.url !== 'string' || typeof data?.qrcode_key !== 'string')
            throw new Error('BILIBILI_LOGIN_QR_UNAVAILABLE');
        return { url: data.url, key: data.qrcode_key };
    }
    async poll(key) {
        const response = await this.api.network.fetch({ url: `${QR_POLL_URL}?qrcode_key=${encodeURIComponent(key)}`, headers: QR_HEADERS, responseType: 'json' });
        const payload = asRecord(response.body);
        const data = asRecord(payload?.data);
        const code = data?.code;
        if (payload?.code !== 0 || typeof code !== 'number')
            return { status: 'error', message: 'BILIBILI_LOGIN_POLL_FAILED' };
        if (code === 0) {
            await this.api.secrets.set(SESSION_SECRET_KEY, extractCookie(data?.url));
            return { status: 'logged-in' };
        }
        if (code === 86101)
            return { status: 'waiting' };
        if (code === 86090)
            return { status: 'scanned' };
        if (code === 86038)
            return { status: 'expired' };
        return { status: 'error', message: 'BILIBILI_LOGIN_POLL_FAILED' };
    }
    async getStatus() {
        return await this.api.secrets.get(SESSION_SECRET_KEY) ? { status: 'logged-in' } : { status: 'logged-out' };
    }
    async logout() {
        await this.api.secrets.delete(SESSION_SECRET_KEY);
        return { status: 'logged-out' };
    }
}
