export {};

declare global {
  interface Window {
    pluginAPI?: {
      commands: { execute(commandId: string, payload?: unknown): Promise<{ accepted: boolean; result?: unknown }> };
      system: { showNotification(payload: { title: string; body: string }): Promise<void> };
    };
  }
}
