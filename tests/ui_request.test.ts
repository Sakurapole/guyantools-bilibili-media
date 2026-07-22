import { describe, expect, it } from 'vitest';
import { buildMediaRequest } from '../src/ui/request';

describe('plugin UI request boundary', () => {
  it('submits only URL, quality, output grant, filename, and tags', () => {
    const request = buildMediaRequest({
      url: 'https://www.bilibili.com/video/BV1ab411c7mD',
      quality: '1080p',
      grantId: 'grant-1',
      fileName: 'fixture.mp4',
      tags: { title: 'Fixture' },
    });
    expect(request).toEqual({
      type: 'download',
      url: 'https://www.bilibili.com/video/BV1ab411c7mD',
      quality: '1080p',
      grantId: 'grant-1',
      fileName: 'fixture.mp4',
      tags: { title: 'Fixture' },
    });
    expect(Object.keys(request)).toEqual(['type', 'url', 'quality', 'grantId', 'fileName', 'tags']);
  });
});
