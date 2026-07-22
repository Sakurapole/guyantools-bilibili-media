import type { BilibiliUrl } from './bilibili_url';
import { parseBilibiliUrl } from './bilibili_url';

export interface HostPluginApi {
  network: { fetch(input: { url: string; responseType?: 'json' | 'text' | 'bytes' }): Promise<{ status?: number; body: unknown; finalUrl?: string }> };
  logger: { info(message: string, meta?: unknown): Promise<void> };
}

export interface ResolvedBilibiliStream {
  id: string;
  kind: 'audio' | 'video';
  url: string;
  mimeType: string;
  quality?: string;
  bitrate?: number;
  width?: number;
  height?: number;
}

export interface ResolvedBilibiliMedia {
  source: BilibiliUrl;
  title: string;
  uploader?: string;
  thumbnail?: string;
  streams: ResolvedBilibiliStream[];
}

export class BilibiliResolver {
  constructor(private readonly api: HostPluginApi) {}

  async resolve(input: string): Promise<ResolvedBilibiliMedia> {
    const source = parseBilibiliUrl(input);
    const response = await this.api.network.fetch({ url: `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(source.kind === 'video' ? source.bvid : source.code)}`, responseType: 'json' });
    const payload = response.body as { code?: number; message?: string; data?: {
      bvid?: string;
      title?: string;
      pic?: string;
      owner?: { name?: string };
      dash?: { video?: Array<Record<string, unknown>>; audio?: Array<Record<string, unknown>> };
      durl?: Array<Record<string, unknown>>;
    } } | undefined;
    if (!payload || payload.code !== 0 || !payload.data) {
      if (payload?.code === -101 || /登录|login|auth/i.test(payload?.message ?? '')) throw new Error('BILIBILI_AUTH_REQUIRED');
      throw new Error('BILIBILI_API_ERROR');
    }

    const toStream = (raw: Record<string, unknown>, kind: 'audio' | 'video'): ResolvedBilibiliStream | undefined => {
      const url = typeof raw.baseUrl === 'string' ? raw.baseUrl : typeof raw.base_url === 'string' ? raw.base_url : typeof raw.url === 'string' ? raw.url : undefined;
      if (!url) return undefined;
      const id = raw.id === undefined ? `${kind}-${url}` : String(raw.id);
      const mimeType = typeof raw.mimeType === 'string' ? raw.mimeType : typeof raw.mime_type === 'string' ? raw.mime_type : kind === 'audio' ? 'audio/mp4' : 'video/mp4';
      const stream: ResolvedBilibiliStream = { id, kind, url, mimeType };
      if (typeof raw.bandwidth === 'number') stream.bitrate = raw.bandwidth;
      if (typeof raw.width === 'number') stream.width = raw.width;
      if (typeof raw.height === 'number') stream.height = raw.height;
      if (typeof raw.id === 'number' && kind === 'video') stream.quality = `${raw.id}p`;
      if (typeof raw.quality === 'string' || typeof raw.quality === 'number') stream.quality = `${raw.quality}`;
      return stream;
    };

    const streams = [
      ...(payload.data.dash?.video ?? []).map(item => toStream(item, 'video')),
      ...(payload.data.dash?.audio ?? []).map(item => toStream(item, 'audio')),
      ...(payload.data.durl ?? []).map(item => toStream(item, 'video')),
    ].filter((stream): stream is ResolvedBilibiliStream => Boolean(stream));
    if (!streams.length) throw new Error('BILIBILI_STREAMS_UNAVAILABLE');

    const title = payload.data.title ?? 'Untitled';
    await this.api.logger.info('Resolved media metadata', { kind: source.kind });
    return { source, title, uploader: payload.data.owner?.name, thumbnail: payload.data.pic, streams };
  }
}
