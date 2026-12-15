import type { ResolvedBilibiliMedia, ResolvedBilibiliStream } from './bilibili_resolver.js';

export interface PipelineApi {
  downloads: { direct(input: { url: string; grantId: string; fileName: string; headers?: Record<string, string> }): Promise<string> };
  media?: {
    transcode(input: { inputGrantId: string; inputPath: string; outputGrantId: string; outputPath: string; options?: { audioCodec?: string; videoCodec?: string; format?: string; additionalInputPaths?: string[] } }): Promise<string>;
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
  videoQuality?: string;
  audioQuality?: string;
  mode?: 'merge' | 'separate';
  grantId: string;
  fileName: string;
  transcode?: { outputGrantId: string; outputPath: string; options?: { audioCodec?: string; videoCodec?: string; format?: string; additionalInputPaths?: string[] } };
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

export function selectStreams(streams: ResolvedBilibiliStream[], videoQuality?: string, audioQuality?: string) {
  const video = selectStream(streams.filter(stream => stream.kind === 'video'), videoQuality);
  const audioCandidates = streams.filter(stream => stream.kind === 'audio');
  if (!audioCandidates.length) throw new Error('BILIBILI_AUDIO_UNAVAILABLE');
  const audio = [...audioCandidates].sort((left, right) => {
    const rank = (value?: string) => value === 'high' ? 3 : value === 'medium' ? 2 : value === 'low' ? 1 : 0;
    const requested = rank(audioQuality);
    const leftRank = rank(left.quality);
    const rightRank = rank(right.quality);
    const leftDistance = leftRank > requested ? 99 : requested - leftRank;
    const rightDistance = rightRank > requested ? 99 : requested - rightRank;
    return leftDistance - rightDistance || (right.bitrate ?? 0) - (left.bitrate ?? 0);
  })[0];
  return { video, audio };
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
  const wantsIndependentStreams = input.mode !== undefined || input.videoQuality !== undefined || input.audioQuality !== undefined;
  const selected = wantsIndependentStreams
    ? selectStreams(input.media.streams, input.videoQuality ?? input.quality, input.audioQuality)
    : { video: selectStream(input.media.streams, input.quality), audio: undefined };
  const stream = selected.video;
  const job = await api.jobs.create('bilibili-media', { bvid: input.media.source.kind === 'video' ? input.media.source.bvid : undefined, aid: input.media.source.kind === 'video' ? input.media.source.aid : undefined, videoQuality: input.videoQuality ?? input.quality, audioQuality: input.audioQuality, mode: input.mode ?? 'legacy' });
  try {
    await api.jobs.update(job.id, { status: 'running', currentStep: 'download', progress: 0.1 });
    if (input.signal?.aborted) throw new Error('BILIBILI_PIPELINE_CANCELLED');
    const download = async (source: ResolvedBilibiliStream, suffix: string) => {
      const sourceFileName = `${safeBaseName(input.fileName)}${suffix}${input.mode === 'merge' ? '.source' : ''}.${extensionFor(source.url)}`;
      const maxRetries = Math.max(0, Math.min(3, input.maxRetries ?? 2));
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        try { return await api.downloads.direct({ url: source.url, grantId: input.grantId, fileName: sourceFileName, headers: { Referer: 'https://www.bilibili.com/', 'User-Agent': navigator.userAgent } }); }
        catch (error) {
          if (input.signal?.aborted) throw new Error('BILIBILI_PIPELINE_CANCELLED');
          const message = error instanceof Error ? error.message : String(error);
          if (/NETWORK_PRIVATE_DENIED|PERMISSION_DENIED|PLUGIN_DOWNLOAD_URL_INVALID|PLUGIN_DOWNLOAD_HTTP_ERROR/.test(message) || attempt >= maxRetries) {
            const host = new URL(source.url).hostname;
            if (/NETWORK_PRIVATE_DENIED/.test(message)) throw new Error(`${message} [media host: ${host}]`);
            throw error;
          }
        }
      }
      throw new Error('BILIBILI_DOWNLOAD_FAILED');
    };
    const downloadedPath = await download(stream, wantsIndependentStreams ? '.video' : '');
    const downloadedAudioPath = wantsIndependentStreams && selected.audio ? await download(selected.audio, '.audio') : undefined;
    let outputPath = downloadedPath;
    let audioOutputPath = downloadedAudioPath;
    const transcode = input.transcode ?? (input.mode === 'merge' && downloadedAudioPath ? {
      outputGrantId: input.grantId,
      outputPath: input.fileName,
      options: { format: 'mp4', videoCodec: 'copy', audioCodec: 'copy' },
    } : undefined);
    if (transcode) {
      await api.jobs.update(job.id, { status: 'running', currentStep: 'transcode', progress: 0.55 });
      outputPath = await (api.media?.transcode ?? (() => { throw new Error('BILIBILI_MEDIA_API_UNAVAILABLE'); }))({ inputGrantId: input.grantId, inputPath: downloadedPath, outputGrantId: transcode.outputGrantId, outputPath: transcode.outputPath, options: { ...transcode.options, additionalInputPaths: downloadedAudioPath ? [downloadedAudioPath] : transcode.options?.additionalInputPaths } });
    }
    if (input.tags) {
      await api.jobs.update(job.id, { status: 'running', currentStep: 'tag', progress: 0.75 });
      outputPath = await (api.media?.writeTags ?? (() => { throw new Error('BILIBILI_MEDIA_API_UNAVAILABLE'); }))(input.grantId, outputPath, input.tags);
    }
    const preview = input.preview ? await (api.media?.preview ?? (() => { throw new Error('BILIBILI_MEDIA_API_UNAVAILABLE'); }))(stream.url, stream.mimeType) : undefined;
    await api.jobs.update(job.id, { status: 'completed', currentStep: 'done', progress: 1, output: { outputPath, audioOutputPath, preview } });
    return { jobId: job.id, outputPath, audioOutputPath, preview, stream, audioStream: selected.audio };
  } catch (error) {
    const cancelled = error instanceof Error && error.message === 'BILIBILI_PIPELINE_CANCELLED';
    await api.jobs.update(job.id, { status: cancelled ? 'cancelled' : 'failed', error: { code: error instanceof Error ? error.message : 'BILIBILI_PIPELINE_FAILED' } });
    throw error;
  }
}
