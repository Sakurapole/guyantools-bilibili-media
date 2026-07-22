import { describe, expect, it, vi } from 'vitest';
import { createBilibiliWorker } from '../src/worker';

describe('Bilibili worker protocol', () => {
  it('resolves through a typed message without exposing host internals', async () => {
    const api = {
      network: {
        fetch: vi.fn(async () => ({ body: { code: 0, data: { title: 'Worker fixture', dash: { video: [{ id: 80, baseUrl: 'https://cdn.example/video.m4s', mimeType: 'video/mp4' }] } } } })),
      },
      logger: { info: vi.fn(async () => undefined) },
      downloads: { direct: vi.fn(async () => 'fixture.m4s') },
      media: { preview: vi.fn(), transcode: vi.fn(), writeTags: vi.fn() },
      jobs: { create: vi.fn(async () => ({ id: 'job-1' })), update: vi.fn(async () => undefined) },
    };

    const worker = createBilibiliWorker(api);
    const response = await worker.handle({ type: 'resolve', url: 'https://www.bilibili.com/video/BV1ab411c7mD' });
    expect(response.type).toBe('resolved');
    expect(response.media.title).toBe('Worker fixture');
    expect(api.network.fetch).toHaveBeenCalledWith(expect.objectContaining({ responseType: 'json' }));
  });
});
