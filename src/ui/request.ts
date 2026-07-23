import type { BilibiliWorkerRequest } from '../worker.js';

export interface MediaRequestForm {
  url: string;
  videoQuality?: string;
  audioQuality?: string;
  mode?: 'merge' | 'separate';
  grantId: string;
  fileName: string;
  tags?: Record<string, string | undefined>;
}

export function buildMediaRequest(input: MediaRequestForm): Extract<BilibiliWorkerRequest, { type: 'download' }> {
  return {
    type: 'download',
    url: input.url.trim(),
    videoQuality: input.videoQuality?.trim() || undefined,
    audioQuality: input.audioQuality?.trim() || undefined,
    mode: input.mode ?? 'merge',
    grantId: input.grantId.trim(),
    fileName: input.fileName.trim(),
    tags: input.tags,
  };
}
