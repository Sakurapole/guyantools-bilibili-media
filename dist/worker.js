import { BilibiliResolver } from './domain/bilibili_resolver.js';
import { runMediaPipeline } from './domain/media_pipeline.js';
export function createBilibiliWorker(api) {
    const resolver = new BilibiliResolver(api);
    return {
        async handle(request) {
            const media = await resolver.resolve(request.url);
            if (request.type === 'resolve')
                return { type: 'resolved', media };
            const { type: _type, url: _url, ...pipelineInput } = request;
            const result = await runMediaPipeline(api, { ...pipelineInput, media });
            return { type: 'completed', result };
        },
    };
}
export function startBilibiliWorker(api) {
    const worker = createBilibiliWorker(api);
    return (request) => worker.handle(request);
}
