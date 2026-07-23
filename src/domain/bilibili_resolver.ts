import type { BilibiliUrl } from './bilibili_url.js';
import { parseBilibiliUrl } from './bilibili_url.js';
import { SESSION_SECRET_KEY } from './bilibili_auth.js';

export interface HostPluginApi {
  network: { fetch(input: { url: string; headers?: Record<string, string>; followRedirects?: boolean; responseType?: 'json' | 'text' | 'bytes'; credential?: { secretKey: string; allowedOrigins: string[] } }): Promise<{ status?: number; body: unknown; finalUrl?: string }> };
  logger: { info(message: string, meta?: unknown): Promise<void> };
  secrets?: { get(key: string): Promise<string | null>; delete(key: string): Promise<void> };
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

  private async credential() {
    const session = await this.api.secrets?.get(SESSION_SECRET_KEY);
    return session ? { secretKey: SESSION_SECRET_KEY, allowedOrigins: ['https://api.bilibili.com'] } : undefined;
  }

  async resolve(input: string): Promise<ResolvedBilibiliMedia> {
    let source = parseBilibiliUrl(input);
    if (source.kind === 'short') {
      const redirect = await this.api.network.fetch({ url: `https://b23.tv/${encodeURIComponent(source.code)}`, followRedirects: true, responseType: 'text' });
      if (!redirect.finalUrl || redirect.finalUrl.includes('b23.tv')) throw new Error('BILIBILI_SHORT_URL_UNSUPPORTED');
      source = parseBilibiliUrl(redirect.finalUrl);
    }
    if (source.kind !== 'video') throw new Error('BILIBILI_URL_INVALID');
    const identity = source.bvid ? `bvid=${encodeURIComponent(source.bvid)}` : `aid=${encodeURIComponent(source.aid ?? '')}`;
    const headers = { Referer: 'https://www.bilibili.com/' };
    const credential = await this.credential();
    const response = await this.api.network.fetch({ url: `https://api.bilibili.com/x/web-interface/view?${identity}`, headers, responseType: 'json', credential });
    const payload = response.body as { code?: number; message?: string; data?: {
      bvid?: string;
      aid?: number;
      title?: string;
      pic?: string;
      owner?: { name?: string };
      pages?: Array<{ page?: number; cid?: number; part?: string }>;
      dash?: { video?: Array<Record<string, unknown>>; audio?: Array<Record<string, unknown>> };
      durl?: Array<Record<string, unknown>>;
    } } | undefined;
    if (!payload || payload.code !== 0 || !payload.data) {
      if (payload?.code === -101 || /登录|login|auth/i.test(payload?.message ?? '')) {
        if (credential) await this.api.secrets?.delete(SESSION_SECRET_KEY);
        throw new Error('BILIBILI_AUTH_REQUIRED');
      }
      throw new Error('BILIBILI_API_ERROR');
    }

    const qualityLabel = (id: unknown, kind: 'audio' | 'video') => {
      if (typeof id !== 'number') return undefined;
      if (kind === 'audio') return id >= 30280 ? 'high' : id >= 30232 ? 'medium' : 'low';
      const labels: Record<number, string> = { 6: '240p', 16: '360p', 32: '480p', 64: '720p', 80: '1080p', 112: '1080p+', 116: '1080p60', 120: '4K', 125: 'HDR', 126: 'Dolby', 127: '8K' };
      return labels[id] ?? `${id}p`;
    };

    const toStream = (raw: Record<string, unknown>, kind: 'audio' | 'video'): ResolvedBilibiliStream | undefined => {
      const url = typeof raw.baseUrl === 'string' ? raw.baseUrl : typeof raw.base_url === 'string' ? raw.base_url : typeof raw.url === 'string' ? raw.url : undefined;
      if (!url) return undefined;
      const id = raw.id === undefined ? `${kind}-${url}` : String(raw.id);
      const mimeType = typeof raw.mimeType === 'string' ? raw.mimeType : typeof raw.mime_type === 'string' ? raw.mime_type : kind === 'audio' ? 'audio/mp4' : 'video/mp4';
      const stream: ResolvedBilibiliStream = { id, kind, url, mimeType };
      if (typeof raw.bandwidth === 'number') stream.bitrate = raw.bandwidth;
      if (typeof raw.width === 'number') stream.width = raw.width;
      if (typeof raw.height === 'number') stream.height = raw.height;
      stream.quality = qualityLabel(raw.id, kind);
      if (typeof raw.quality === 'string' || typeof raw.quality === 'number') stream.quality = `${raw.quality}`;
      return stream;
    };

    const collectStreams = (data: { dash?: { video?: Array<Record<string, unknown>>; audio?: Array<Record<string, unknown>> }; durl?: Array<Record<string, unknown>> } | undefined) => [
      ...(data?.dash?.video ?? []).map(item => toStream(item, 'video')),
      ...(data?.dash?.audio ?? []).map(item => toStream(item, 'audio')),
      ...(data?.durl ?? []).map(item => toStream(item, 'video')),
    ].filter((stream): stream is ResolvedBilibiliStream => Boolean(stream));

    let streams = collectStreams(payload.data);
    const page = payload.data.pages?.find(item => item.page === (source.page ?? 1)) ?? payload.data.pages?.[0];
    if (page?.cid) {
      const playUrl = await this.api.network.fetch({
        url: `https://api.bilibili.com/x/player/playurl?${identity}&cid=${page.cid}&qn=127&fnval=4048&fourk=1`,
        headers,
        responseType: 'json',
        credential,
      });
      const playPayload = playUrl.body as { code?: number; data?: { dash?: { video?: Array<Record<string, unknown>>; audio?: Array<Record<string, unknown>> }; durl?: Array<Record<string, unknown>> } } | undefined;
      const playerStreams = collectStreams(playPayload?.data);
      if (playerStreams.length) streams = playerStreams;
    }
    if (!streams.length) throw new Error('BILIBILI_STREAMS_UNAVAILABLE');

    const title = payload.data.title ?? 'Untitled';
    await this.api.logger.info('Resolved media metadata', { kind: source.kind, streamCount: streams.length });
    return { source, title, uploader: payload.data.owner?.name, thumbnail: payload.data.pic, streams };
  }
}
