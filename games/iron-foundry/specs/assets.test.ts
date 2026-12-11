import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Every asset that is not code-built must be listed in ASSETS.md (#29),
// including design references that never ship in the game bundle.
const root = join(import.meta.dirname, '..');
const assetExtensions = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg', '.ktx2', '.hdr', '.exr',
  '.glb', '.gltf', '.bin', '.fbx', '.obj',
  '.wav', '.mp3', '.ogg', '.flac', '.m4a', '.webm', '.mp4',
  '.ttf', '.otf', '.woff', '.woff2',
]);

function assetFiles(dir: string): string[] {
  if (!existsSync(join(root, dir))) return [];
  return readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter((f) => assetExtensions.has(extname(f).toLowerCase()))
    .map((f) => relative(root, join(root, dir, f)).split('\\').join('/'));
}

const ledger = readFileSync(join(root, 'ASSETS.md'), 'utf8');
const listed = new Set(
  ledger
    .split('\n')
    .filter((line) => line.startsWith('| `'))
    .map((line) => line.slice(3, line.indexOf('`', 3))),
);

describe('asset ledger', () => {
  it('has the ledger table header', () => {
    expect(ledger).toContain('| Path | What it is | Source | Licence | URL |');
  });

  it('lists every non-code asset under public/, src/ and design/', () => {
    const unlisted = [...assetFiles('public'), ...assetFiles('src'), ...assetFiles('design')].filter((f) => !listed.has(f));
    expect(unlisted, 'add these to ASSETS.md with source and licence').toEqual([]);
  });

  it('lists nothing that no longer exists', () => {
    const missing = [...listed].filter((f) => !existsSync(join(root, f)));
    expect(missing, 'remove these rows from ASSETS.md').toEqual([]);
  });
});
