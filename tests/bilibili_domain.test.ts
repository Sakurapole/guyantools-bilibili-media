import { describe, expect, it, vi } from 'vitest';
import { parseBilibiliUrl } from '../src/domain/bilibili_url';
import { BilibiliResolver } from '../src/domain/bilibili_resolver';

describe('Bilibili URL parsing', () => {
  it('parses BV URLs and page numbers without site API concerns', () => {
    expect(parseBilibiliUrl('https://www.bilibili.com/video/BV1ab411c7mD?p=3')).toEqual({
      kind: 'video',
      bvid: 'BV1ab411c7mD',
      page: 3,
    });
  });

  it('rejects non-Bilibili URLs', () => {
    expect(() => parseBilibiliUrl('https://example.com/video/BV1ab411c7mD')).toThrow('BILIBILI_URL_INVALID');
  });

  it('accepts AV ids and bare AV/BV inputs', () => {
    expect(parseBilibiliUrl('av170001')).toEqual({ kind: 'video', aid: '170001' });
    expect(parseBilibiliUrl('BV1ab411c7mD')).toEqual({ kind: 'video', bvid: 'BV1ab411c7mD' });
    expect(parseBilibiliUrl('https://www.bilibili.com/video/av170001?p=2')).toEqual({ kind: 'video', aid: '170001', page: 2 });
  });
});

describe('Bilibili resolver', () => {
  it('maps multiple DASH resources into plugin-local stream records', async () => {
    const api = {
      network: {
        fetch: async () => ({
          status: 200,
          finalUrl: 'https://api.bilibili.com/x/web-interface/view?bvid=BV1ab411c7mD',
          body: {
            code: 0,
            data: {
              bvid: 'BV1ab411c7mD',
              title: 'Fixture video',
              owner: { name: 'Uploader' },
              dash: {
                video: [
                  { id: 80, baseUrl: 'https://cdn.example/video-80.m4s', mimeType: 'video/mp4', bandwidth: 1200000 },
                  { id: 32, baseUrl: 'https://cdn.example/video-32.m4s', mimeType: 'video/mp4', bandwidth: 600000 },
                ],
                audio: [{ id: 30280, baseUrl: 'https://cdn.example/audio.m4s', mimeType: 'audio/mp4', bandwidth: 128000 }],
              },
            },
          },
        }),
      },
      logger: { info: async () => undefined },
    };

    const result = await new BilibiliResolver(api).resolve('https://www.bilibili.com/video/BV1ab411c7mD');
    expect(result.title).toBe('Fixture video');
    expect(result.streams).toHaveLength(3);
    expect(result.streams[0]).toMatchObject({ id: '80', url: 'https://cdn.example/video-80.m4s', kind: 'video' });
  });

  it('resolves player streams using the selected page cid and quality labels', async () => {
    const calls: string[] = [];
    const api = {
      network: {
        fetch: async ({ url }: { url: string }) => {
          calls.push(url);
          if (url.includes('/view?')) return {
            status: 200,
            body: { code: 0, data: { bvid: 'BV1ab411c7mD', title: 'Paged video', pages: [{ page: 1, cid: 99 }], pic: 'thumb' } },
          };
          return {
            status: 200,
            body: { code: 0, data: { dash: { video: [{ id: 80, base_url: 'https://cdn.example/video.m4s', width: 1920, height: 1080 }], audio: [{ id: 30280, base_url: 'https://cdn.example/audio.m4s', bandwidth: 128000 }] } } },
          };
        },
      },
      logger: { info: async () => undefined },
    };

    const result = await new BilibiliResolver(api).resolve('https://www.bilibili.com/video/BV1ab411c7mD?p=1');
    expect(calls[1]).toContain('cid=99');
    expect(calls[1]).toContain('fnval=4048');
    expect(result.streams).toMatchObject([
      { kind: 'video', quality: '1080p' },
      { kind: 'audio', quality: 'high' },
    ]);
  });

  it('follows a b23.tv short URL before resolving the canonical video id', async () => {
    const api = {
      network: {
        fetch: async ({ url }: { url: string }) => url.startsWith('https://b23.tv/')
          ? { status: 200, finalUrl: 'https://www.bilibili.com/video/BV1ab411c7mD', body: '' }
          : { status: 200, body: { code: 0, data: { title: 'Short video', dash: { video: [{ id: 80, baseUrl: 'https://cdn.example/video.m4s' }] } } } },
      },
      logger: { info: async () => undefined },
    };
    const result = await new BilibiliResolver(api).resolve('https://b23.tv/abc123');
    expect(result.source).toMatchObject({ kind: 'video', bvid: 'BV1ab411c7mD' });
  });

  it('rejects an unauthorized API response without accepting credentials', async () => {
    const api = {
      network: { fetch: async () => ({ status: 200, body: { code: -101, message: '账号未登录' } }) },
      logger: { info: async () => undefined },
    };

    await expect(new BilibiliResolver(api).resolve('https://www.bilibili.com/video/BV1ab411c7mD')).rejects.toThrow('BILIBILI_AUTH_REQUIRED');
  });

  it('uses the encrypted Bilibili session reference for API stream resolution', async () => {
    const fetch = vi.fn(async ({ url }: { url: string }) => url.includes('/view?')
      ? { body: { code: 0, data: { title: 'Member video', pages: [{ page: 1, cid: 1 }] } } }
      : { body: { code: 0, data: { dash: { video: [{ id: 120, baseUrl: 'https://cdn.example/video.m4s' }], audio: [{ id: 30280, baseUrl: 'https://cdn.example/audio.m4s' }] } } } });
    const api = {
      network: { fetch },
      secrets: { get: vi.fn(async () => 'SESSDATA=member'), delete: vi.fn() },
      logger: { info: vi.fn(async () => undefined) },
    };

    await new BilibiliResolver(api).resolve('BV1ab411c7mD');

    expect(fetch).toHaveBeenCalledWith(expect.objectContaining({
      credential: { secretKey: 'bilibili.session', allowedOrigins: ['https://api.bilibili.com'] },
    }));
  });
});
