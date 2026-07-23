export type BilibiliUrl =
  | { kind: 'video'; bvid?: string; aid?: string; page?: number }
  | { kind: 'short'; code: string };

export function parseBilibiliUrl(input: string): BilibiliUrl {
  const trimmed = input.trim();
  const bareBvid = trimmed.match(/^BV[0-9A-Za-z]+$/i);
  if (bareBvid) return { kind: 'video', bvid: bareBvid[0] };
  const bareAid = trimmed.match(/^av?(\d+)$/i);
  if (bareAid) return { kind: 'video', aid: bareAid[1] };
  let url: URL;
  try { url = new URL(trimmed); } catch { throw new Error('BILIBILI_URL_INVALID'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('BILIBILI_URL_INVALID');
  const host = url.hostname.toLowerCase();
  if (host === 'b23.tv') {
    const code = url.pathname.replace(/^\//, '').split('/')[0];
    if (!code) throw new Error('BILIBILI_URL_INVALID');
    return { kind: 'short', code };
  }
  if (host !== 'bilibili.com' && !host.endsWith('.bilibili.com')) throw new Error('BILIBILI_URL_INVALID');
  const match = url.pathname.match(/\/video\/(BV[0-9A-Za-z]+|av?\d+)/i);
  if (!match) throw new Error('BILIBILI_URL_INVALID');
  const page = Number(url.searchParams.get('p') ?? '') || undefined;
  const id = match[1];
  return /^av/i.test(id) ? { kind: 'video', aid: id.replace(/^av/i, ''), page } : { kind: 'video', bvid: id, page };
}
