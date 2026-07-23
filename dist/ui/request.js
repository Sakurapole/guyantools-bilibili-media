export function buildMediaRequest(input) {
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
