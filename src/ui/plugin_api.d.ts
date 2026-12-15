export {};

declare global {
    interface Window {
    pluginAPI?: {
      commands: { execute(commandId: string, payload?: unknown): Promise<{ accepted: boolean; result?: unknown }> };
      system: { showNotification(payload: { title: string; body: string }): Promise<void> };
      network: { fetch(input: { url: string; headers?: Record<string, string>; followRedirects?: boolean; responseType?: 'json' | 'text' | 'bytes' }): Promise<{ status: number; headers: Record<string, string>; body: unknown; finalUrl: string }> };
      files: {
        pickDirectoryGrant(): Promise<{ id: string; rootPath: string } | null>;
      };
      downloads: { direct(input: { url: string; grantId: string; fileName: string; headers?: Record<string, string> }): Promise<string> };
      jobs: {
        create(kind: string, input: unknown, parentJobId?: string): Promise<{ id: string }>;
        update(id: string, input: unknown): Promise<unknown>;
      };
      media: {
        preview(url: string, mimeType?: string, headers?: Record<string, string>, credential?: { secretKey: string; allowedOrigins: string[] }): Promise<{ id: string; url: string; mimeType?: string; expiresAt: string }>;
        transcode(input: { inputGrantId: string; inputPath: string; outputGrantId: string; outputPath: string; options?: { audioCodec?: string; videoCodec?: string; format?: string; additionalInputPaths?: string[] } }): Promise<string>;
        writeTags(grantId: string, targetPath: string, tags: Record<string, string | undefined>): Promise<string>;
      };
      logger: { info(message: string, meta?: unknown): Promise<void> };
      secrets: { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; delete(key: string): Promise<void> };
    };
  }
}
