import { describe, expect, it } from 'vitest';
import { buildMediaRequest } from '../src/ui/request';

describe('plugin UI request boundary', () => {
  it('submits URL, independent qualities, output mode, and file grant', () => {
    const request = buildMediaRequest({
      url: 'https://www.bilibili.com/video/BV1ab411c7mD',
      videoQuality: '1080p',
      audioQuality: 'high',
      mode: 'merge',
      grantId: 'grant-1',
      fileName: 'fixture.mp4',
      tags: { title: 'Fixture' },
    });
    expect(request).toEqual({
      type: 'download',
      url: 'https://www.bilibili.com/video/BV1ab411c7mD',
      videoQuality: '1080p',
      audioQuality: 'high',
      mode: 'merge',
      grantId: 'grant-1',
      fileName: 'fixture.mp4',
      tags: { title: 'Fixture' },
    });
    expect(Object.keys(request)).toEqual(['type', 'url', 'videoQuality', 'audioQuality', 'mode', 'grantId', 'fileName', 'tags']);
  });
});
