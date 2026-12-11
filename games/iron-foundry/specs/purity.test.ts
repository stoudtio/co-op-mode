import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The renderer-free rule from #28, enforced as a test rather than a convention.
const gameDir = join(import.meta.dirname, '..', 'src', 'game');
const files = readdirSync(gameDir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));

describe('src/game stays renderer-free', () => {
  it('has game modules to check', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)('%s does not import three or touch the DOM', (file) => {
    const source = readFileSync(join(gameDir, file), 'utf8');
    expect(source).not.toMatch(/from\s+['"]three(\/[^'"]*)?['"]/);
    expect(source).not.toMatch(/\b(window|document|localStorage|navigator|requestAnimationFrame)\b/);
  });
});
