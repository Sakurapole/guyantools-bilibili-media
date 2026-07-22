export function buildMediaRequest(input) {
    return {
        type: 'download',
        url: input.url.trim(),
        quality: input.quality?.trim() || undefined,
        grantId: input.grantId.trim(),
        fileName: input.fileName.trim(),
        tags: input.tags,
    };
}
