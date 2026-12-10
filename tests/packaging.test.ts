import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('plugin Git package', () => {
  it('ships a UI-only entrypoint for a marketplace clone', () => {
    const manifest = JSON.parse(readFileSync(path.join(root, 'guyantools.plugin.json'), 'utf8')) as {
      runtime: string;
      entry: { ui: string; worker?: string };
    };
    const trackedFiles = new Set(
      execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
        .trim()
        .split(/\r?\n/),
    );

    expect(manifest.runtime).toBe('ui');
    expect(manifest.entry.worker).toBeUndefined();
    expect(trackedFiles.has(manifest.entry.ui)).toBe(true);
  });

  it('emits browser-resolvable JavaScript imports for the file:// UI entrypoint', () => {
    const ui = readFileSync(path.join(root, 'dist/ui/main.js'), 'utf8');
    expect(ui).toContain("from '../domain/bilibili_resolver.js'");
    expect(ui).toContain("from '../domain/media_pipeline.js'");
    expect(ui).toContain("from './request.js'");
    expect(ui).not.toMatch(/from ['"]\.\.\/domain\/bilibili_resolver['"]/);
    expect(ui).not.toMatch(/from ['"]qrcode['"]/);
    const qrCode = readFileSync(path.join(root, 'dist/ui/qr_code.js'), 'utf8');
    expect(qrCode).not.toMatch(/from ['"]qrcode['"]/);
  });
});
