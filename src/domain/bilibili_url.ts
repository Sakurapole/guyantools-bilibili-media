export type BilibiliUrl =
  | { kind: 'video'; bvid: string; page?: number }
  | { kind: 'short'; code: string };

export function parseBilibiliUrl(input: string): BilibiliUrl {
  let url: URL;
  try { url = new URL(input); } catch { throw new Error('BILIBILI_URL_INVALID'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('BILIBILI_URL_INVALID');
  const host = url.hostname.toLowerCase();
  if (host === 'b23.tv') {
    const code = url.pathname.replace(/^\//, '').split('/')[0];
    if (!code) throw new Error('BILIBILI_URL_INVALID');
    return { kind: 'short', code };
  }
  if (host !== 'bilibili.com' && !host.endsWith('.bilibili.com')) throw new Error('BILIBILI_URL_INVALID');
  const match = url.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/i);
  if (!match) throw new Error('BILIBILI_URL_INVALID');
  const page = Number(url.searchParams.get('p') ?? '') || undefined;
  return { kind: 'video', bvid: match[1], page };
}
