import { describe, expect, it, vi } from 'vitest';
import { MediaSynchronizer } from '../src/ui/media_synchronizer';

class FakeMedia extends EventTarget {
  currentTime = 0;
  paused = true;
  play = vi.fn(async () => { this.paused = false; });
  pause = vi.fn(() => { this.paused = true; });
  emit(type: string) { this.dispatchEvent(new Event(type)); }
}

describe('MediaSynchronizer', () => {
  it('mirrors video seeking and playback into audio', async () => {
    const video = new FakeMedia();
    const audio = new FakeMedia();
    const sync = new MediaSynchronizer(video as unknown as HTMLMediaElement, audio as unknown as HTMLMediaElement, vi.fn());
    video.currentTime = 32;
    video.emit('seeking');
    video.emit('play');
    await Promise.resolve();
    expect(audio.currentTime).toBe(32);
    expect(audio.play).toHaveBeenCalledOnce();
    sync.dispose();
  });

  it('pauses its peer and corrects drift greater than 250ms', () => {
    const video = new FakeMedia();
    const audio = new FakeMedia();
    const sync = new MediaSynchronizer(video as unknown as HTMLMediaElement, audio as unknown as HTMLMediaElement, vi.fn());
    video.currentTime = 10;
    audio.currentTime = 9.5;
    video.emit('timeupdate');
    expect(audio.currentTime).toBe(10);
    video.emit('pause');
    expect(audio.pause).toHaveBeenCalledOnce();
    sync.dispose();
  });
});
