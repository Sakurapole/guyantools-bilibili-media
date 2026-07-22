export type BilibiliUrl =
  | { kind: 'video'; bvid: string; page?: number }
  | { kind: 'short'; code: string };

export function parseBilibiliUrl(input: string): BilibiliUrl {
  const url = new URL(input);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Unsupported URL protocol');
  const host = url.hostname.toLowerCase();
  if (host === 'b23.tv') {
    const code = url.pathname.replace(/^\//, '').split('/')[0];
    if (!code) throw new Error('Short URL code is missing');
    return { kind: 'short', code };
  }
  if (!host.endsWith('bilibili.com')) throw new Error('URL is not a Bilibili URL');
  const match = url.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/i);
  if (!match) throw new Error('Bilibili video id is missing');
  const page = Number(url.searchParams.get('p') ?? '') || undefined;
  return { kind: 'video', bvid: match[1], page };
}
