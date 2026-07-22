import type { ResolvedBilibiliMedia, ResolvedBilibiliStream } from './bilibili_resolver';

export interface PipelineApi {
  downloads: { direct(input: { url: string; grantId: string; fileName: string }): Promise<string> };
  media?: {
    transcode(input: { inputGrantId: string; inputPath: string; outputGrantId: string; outputPath: string; options?: { audioCodec?: string; videoCodec?: string; format?: string } }): Promise<string>;
    writeTags(grantId: string, targetPath: string, tags: Record<string, string | undefined>): Promise<string>;
    preview(url: string, mimeType?: string): Promise<unknown>;
  };
  jobs: {
    create(kind: string, input: unknown): Promise<{ id: string }>;
    update(id: string, input: unknown): Promise<unknown>;
  };
}

export interface MediaPipelineInput {
  media: ResolvedBilibiliMedia;
  quality?: string;
  grantId: string;
  fileName: string;
  transcode?: { outputGrantId: string; outputPath: string; options?: { audioCodec?: string; videoCodec?: string; format?: string } };
  tags?: Record<string, string | undefined>;
  preview?: boolean;
  maxRetries?: number;
  signal?: AbortSignal;
}

function qualityValue(value: string | undefined) {
  const match = value?.match(/(\d+)/);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
}

export function selectStream(streams: ResolvedBilibiliStream[], requestedQuality?: string) {
  if (!streams.length) throw new Error('BILIBILI_STREAMS_UNAVAILABLE');
  const candidates = streams.filter(stream => stream.kind === 'video');
  const available = candidates.length ? candidates : streams;
  const max = qualityValue(requestedQuality);
  const underLimit = available.filter(stream => qualityValue(stream.quality) <= max);
  return [...(underLimit.length ? underLimit : available)].sort((left, right) => qualityValue(right.quality) - qualityValue(left.quality))[0];
}

function extensionFor(url: string) {
  try {
    const suffix = new URL(url).pathname.match(/\.([A-Za-z0-9]+)$/)?.[1];
    return suffix && suffix.length <= 5 ? suffix.toLowerCase() : 'm4s';
  } catch { return 'm4s'; }
}

function safeBaseName(fileName: string) {
  const base = fileName.replace(/\.[^./\\]+$/, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '');
  return base || 'bilibili-media';
}

export async function runMediaPipeline(api: PipelineApi, input: MediaPipelineInput) {
  if (input.signal?.aborted) throw new Error('BILIBILI_PIPELINE_CANCELLED');
  const stream = selectStream(input.media.streams, input.quality);
  const job = await api.jobs.create('bilibili-media', { bvid: input.media.source.kind === 'video' ? input.media.source.bvid : undefined, quality: input.quality });
  try {
    await api.jobs.update(job.id, { status: 'running', currentStep: 'download', progress: 0.1 });
    if (input.signal?.aborted) throw new Error('BILIBILI_PIPELINE_CANCELLED');
    const sourceFileName = `${safeBaseName(input.fileName)}.source.${extensionFor(stream.url)}`;
    let downloadedPath: string | undefined;
    const maxRetries = Math.max(0, Math.min(3, input.maxRetries ?? 2));
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        downloadedPath = await api.downloads.direct({ url: stream.url, grantId: input.grantId, fileName: sourceFileName });
        break;
      } catch (error) {
        if (input.signal?.aborted) throw new Error('BILIBILI_PIPELINE_CANCELLED');
        if (attempt >= maxRetries) throw error;
      }
    }
    if (!downloadedPath) throw new Error('BILIBILI_DOWNLOAD_FAILED');
    let outputPath = downloadedPath;
    if (input.transcode) {
      await api.jobs.update(job.id, { status: 'running', currentStep: 'transcode', progress: 0.55 });
      outputPath = await (api.media?.transcode ?? (() => { throw new Error('BILIBILI_MEDIA_API_UNAVAILABLE'); }))({ inputGrantId: input.grantId, inputPath: downloadedPath, outputGrantId: input.transcode.outputGrantId, outputPath: input.transcode.outputPath, options: input.transcode.options });
    }
    if (input.tags) {
      await api.jobs.update(job.id, { status: 'running', currentStep: 'tag', progress: 0.75 });
      outputPath = await (api.media?.writeTags ?? (() => { throw new Error('BILIBILI_MEDIA_API_UNAVAILABLE'); }))(input.grantId, outputPath, input.tags);
    }
    const preview = input.preview ? await (api.media?.preview ?? (() => { throw new Error('BILIBILI_MEDIA_API_UNAVAILABLE'); }))(stream.url, stream.mimeType) : undefined;
    await api.jobs.update(job.id, { status: 'completed', currentStep: 'done', progress: 1, output: { outputPath, preview } });
    return { jobId: job.id, outputPath, preview, stream };
  } catch (error) {
    const cancelled = error instanceof Error && error.message === 'BILIBILI_PIPELINE_CANCELLED';
    await api.jobs.update(job.id, { status: cancelled ? 'cancelled' : 'failed', error: { code: error instanceof Error ? error.message : 'BILIBILI_PIPELINE_FAILED' } });
    throw error;
  }
}
