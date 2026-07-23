const MAX_DRIFT_SECONDS = 0.25;
export class MediaSynchronizer {
    video;
    audio;
    onError;
    cleanups = [];
    syncing = false;
    constructor(video, audio, onError) {
        this.video = video;
        this.audio = audio;
        this.onError = onError;
        this.bind(video, audio);
        this.bind(audio, video);
    }
    bind(source, target) {
        const listen = (type, handler) => {
            source.addEventListener(type, handler);
            this.cleanups.push(() => source.removeEventListener(type, handler));
        };
        const mirrorTime = () => {
            if (this.syncing || Math.abs(source.currentTime - target.currentTime) <= MAX_DRIFT_SECONDS)
                return;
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
        listen('pause', () => { if (!this.syncing)
            target.pause(); });
        listen('ended', () => { if (!this.syncing)
            target.pause(); });
    }
    dispose() {
        for (const cleanup of this.cleanups.splice(0))
            cleanup();
    }
}
