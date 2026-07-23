type ErrorHandler = (error: unknown) => void;

const MAX_DRIFT_SECONDS = 0.25;

export class MediaSynchronizer {
  private readonly cleanups: Array<() => void> = [];
  private syncing = false;

  constructor(private readonly video: HTMLMediaElement, private readonly audio: HTMLMediaElement, private readonly onError: ErrorHandler) {
    this.bind(video, audio);
    this.bind(audio, video);
  }

  private bind(source: HTMLMediaElement, target: HTMLMediaElement) {
    const listen = (type: string, handler: () => void) => {
      source.addEventListener(type, handler);
      this.cleanups.push(() => source.removeEventListener(type, handler));
    };
    const mirrorTime = () => {
      if (this.syncing || Math.abs(source.currentTime - target.currentTime) <= MAX_DRIFT_SECONDS) return;
      this.syncing = true;
      target.currentTime = source.currentTime;
      this.syncing = false;
    };
    listen('seeking', mirrorTime);
    listen('timeupdate', mirrorTime);
    listen('play', () => {
      mirrorTime();
      void target.play().catch(error => {
        source.pause();
        this.onError(error);
      });
    });
    listen('pause', () => { if (!this.syncing) target.pause(); });
    listen('ended', () => { if (!this.syncing) target.pause(); });
  }

  dispose() {
    for (const cleanup of this.cleanups.splice(0)) cleanup();
  }
}
