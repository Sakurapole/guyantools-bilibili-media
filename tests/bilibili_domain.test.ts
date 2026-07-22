import { describe, expect, it } from 'vitest';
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

  it('rejects an unauthorized API response without accepting credentials', async () => {
    const api = {
      network: { fetch: async () => ({ status: 200, body: { code: -101, message: '账号未登录' } }) },
      logger: { info: async () => undefined },
    };

    await expect(new BilibiliResolver(api).resolve('https://www.bilibili.com/video/BV1ab411c7mD')).rejects.toThrow('BILIBILI_AUTH_REQUIRED');
  });
});
