import { describe, expect, it, vi } from 'vitest';
import { runMediaPipeline, selectStream, selectStreams } from '../src/domain/media_pipeline';

const media = {
  source: { kind: 'video' as const, bvid: 'BV1ab411c7mD' },
  title: 'Fixture video',
  streams: [
    { id: '32', kind: 'video' as const, url: 'https://cdn.example/low.m4s', mimeType: 'video/mp4', quality: '360p', bitrate: 600000 },
    { id: '80', kind: 'video' as const, url: 'https://cdn.example/high.m4s', mimeType: 'video/mp4', quality: '1080p', bitrate: 1200000 },
  ],
};

describe('media pipeline', () => {
  it('selects the highest stream not exceeding the requested quality', () => {
    expect(selectStream(media.streams, '720p').id).toBe('32');
    expect(selectStream(media.streams, '1080p').id).toBe('80');
  });

  it('selects independent video and audio streams', () => {
    const selected = selectStreams([
      ...media.streams,
      { id: 'audio', kind: 'audio' as const, url: 'https://cdn.example/audio.m4s', mimeType: 'audio/mp4', quality: 'high' },
    ], '1080p', 'high');
    expect(selected.video.id).toBe('80');
    expect(selected.audio.id).toBe('audio');
  });

  it('downloads both DASH streams and merges them when requested', async () => {
    const api = {
      downloads: { direct: vi.fn(async ({ fileName }: { fileName: string }) => `downloads/${fileName}`) },
      media: { transcode: vi.fn(async () => 'downloads/fixture.mp4') },
      jobs: { create: vi.fn(async () => ({ id: 'job-merge' })), update: vi.fn(async (_id: string, input: unknown) => ({ id: 'job-merge', ...input })) },
    };
    const result = await runMediaPipeline(api, {
      media: { ...media, streams: [...media.streams, { id: 'audio', kind: 'audio' as const, url: 'https://cdn.example/audio.m4s', mimeType: 'audio/mp4', quality: 'high' }] },
      videoQuality: '1080p', audioQuality: 'high', mode: 'merge', grantId: 'grant-1', fileName: 'fixture.mp4',
    });
    expect(api.downloads.direct).toHaveBeenCalledTimes(2);
    expect(api.media.transcode).toHaveBeenCalledWith(expect.objectContaining({ options: expect.objectContaining({ additionalInputPaths: [expect.stringContaining('.audio.')] }), outputPath: 'fixture.mp4' }));
    expect(result.outputPath).toBe('downloads/fixture.mp4');
  });

  it('orchestrates direct download, optional media operations, preview, and job completion', async () => {
    const api = {
      downloads: { direct: vi.fn(async () => 'downloads/fixture.m4s') },
      media: {
        transcode: vi.fn(async () => 'downloads/fixture.mp4'),
        writeTags: vi.fn(async () => 'downloads/fixture.tagged.mp4'),
        preview: vi.fn(async () => ({ id: 'preview-1', pluginId: 'guyantools.bilibili-media', url: 'https://cdn.example/high.m4s', expiresAt: 'later' })),
      },
      jobs: {
        create: vi.fn(async () => ({ id: 'job-1', status: 'queued' })),
        update: vi.fn(async (_id: string, input: unknown) => ({ id: 'job-1', ...input })),
      },
    };

    const result = await runMediaPipeline(api, {
      media,
      quality: '1080p',
      grantId: 'grant-1',
      fileName: 'fixture.mp4',
      transcode: { outputGrantId: 'grant-1', outputPath: 'fixture.mp4', options: { format: 'mp4', videoCodec: 'copy' } },
      tags: { title: 'Fixture video', artist: 'Uploader' },
      preview: true,
    });

    expect(api.downloads.direct).toHaveBeenCalledWith({ url: 'https://cdn.example/high.m4s', grantId: 'grant-1', fileName: 'fixture.m4s' });
    expect(api.media.transcode).toHaveBeenCalledWith(expect.objectContaining({ inputGrantId: 'grant-1', inputPath: 'downloads/fixture.m4s' }));
    expect(api.media.writeTags).toHaveBeenCalled();
    expect(api.media.preview).toHaveBeenCalledWith('https://cdn.example/high.m4s', 'video/mp4');
    expect(api.jobs.update).toHaveBeenLastCalledWith('job-1', expect.objectContaining({ status: 'completed' }));
    expect(result.outputPath).toBe('downloads/fixture.tagged.mp4');
  });

  it('does not start a download when cancelled before execution', async () => {
    const api = {
      downloads: { direct: vi.fn() },
      jobs: { create: vi.fn(), update: vi.fn() },
    };
    const controller = new AbortController();
    controller.abort();
    await expect(runMediaPipeline(api, { media, grantId: 'grant-1', fileName: 'fixture.mp4', signal: controller.signal })).rejects.toThrow('BILIBILI_PIPELINE_CANCELLED');
    expect(api.downloads.direct).not.toHaveBeenCalled();
  });

  it('retries a transient direct-download failure within the plugin pipeline', async () => {
    let attempts = 0;
    const api = {
      downloads: { direct: vi.fn(async () => { attempts += 1; if (attempts === 1) throw new Error('temporary'); return 'downloads/fixture.m4s'; }) },
      jobs: {
        create: vi.fn(async () => ({ id: 'job-2' })),
        update: vi.fn(async () => undefined),
      },
    };
    const result = await runMediaPipeline(api, { media, grantId: 'grant-1', fileName: 'fixture.mp4', maxRetries: 1 });
    expect(result.outputPath).toBe('downloads/fixture.m4s');
    expect(api.downloads.direct).toHaveBeenCalledTimes(2);
  });
});
