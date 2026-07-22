import type { BilibiliWorkerRequest } from '../worker';

export interface MediaRequestForm {
  url: string;
  quality?: string;
  grantId: string;
  fileName: string;
  tags?: Record<string, string | undefined>;
}

export function buildMediaRequest(input: MediaRequestForm): Extract<BilibiliWorkerRequest, { type: 'download' }> {
  return {
    type: 'download',
    url: input.url.trim(),
    quality: input.quality?.trim() || undefined,
    grantId: input.grantId.trim(),
    fileName: input.fileName.trim(),
    tags: input.tags,
  };
}
