import type { BilibiliUrl } from './bilibili_url';
import { parseBilibiliUrl } from './bilibili_url';

export interface HostPluginApi {
  network: { fetch(input: { url: string; responseType?: 'json' | 'text' | 'bytes' }): Promise<{ body: unknown }> };
  logger: { info(message: string, meta?: unknown): Promise<void> };
}

export interface ResolvedBilibiliMedia {
  source: BilibiliUrl;
  title: string;
  streams: Array<{ id: string; url: string; mimeType: string; quality?: string }>;
}

export class BilibiliResolver {
  constructor(private readonly api: HostPluginApi) {}

  async resolve(input: string): Promise<ResolvedBilibiliMedia> {
    const source = parseBilibiliUrl(input);
    const body = await this.api.network.fetch({ url: `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(source.kind === 'video' ? source.bvid : source.code)}`, responseType: 'json' });
    const payload = body.body as { data?: { title?: string; pages?: Array<{ page: number; part: string }> } };
    const title = payload.data?.title ?? 'Untitled';
    await this.api.logger.info('Resolved media metadata', { kind: source.kind });
    return { source, title, streams: [] };
  }
}
