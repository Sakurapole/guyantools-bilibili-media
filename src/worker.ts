import { BilibiliResolver, type HostPluginApi, type ResolvedBilibiliMedia } from './domain/bilibili_resolver.js';
import { runMediaPipeline, type MediaPipelineInput, type PipelineApi } from './domain/media_pipeline.js';

export type BilibiliWorkerRequest =
  | { type: 'resolve'; url: string }
  | (Omit<MediaPipelineInput, 'media'> & { type: 'download'; url: string });

export type BilibiliWorkerResponse =
  | { type: 'resolved'; media: ResolvedBilibiliMedia }
  | { type: 'completed'; result: Awaited<ReturnType<typeof runMediaPipeline>> };

export type BilibiliWorkerApi = HostPluginApi & PipelineApi;

export function createBilibiliWorker(api: BilibiliWorkerApi) {
  const resolver = new BilibiliResolver(api);
  return {
    async handle(request: BilibiliWorkerRequest): Promise<BilibiliWorkerResponse> {
      const media = await resolver.resolve(request.url);
      if (request.type === 'resolve') return { type: 'resolved', media };
      const { type: _type, url: _url, ...pipelineInput } = request;
      const result = await runMediaPipeline(api, { ...pipelineInput, media });
      return { type: 'completed', result };
    },
  };
}

export function startBilibiliWorker(api: BilibiliWorkerApi) {
  const worker = createBilibiliWorker(api);
  return (request: BilibiliWorkerRequest) => worker.handle(request);
}
