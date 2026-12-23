// One finished game build as a single compressed file, named by its own hash. The MacBook
// checks the hash, so a damaged or mixed-up transfer can't run (Builds.swift reads this).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isUtf8 } from 'node:buffer';
import { deflateRawSync } from 'node:zlib';

export interface Bundle { id: string; data: Buffer }
const LIMIT = 16 << 20;

export function pack(dir: string): Bundle {
  const names = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(dir.length + 1)).sort();
  if (!names.includes('index.html')) throw new Error('Not a game build');
  const files = Object.fromEntries(names.map((name) => {
    const bytes = readFileSync(join(dir, name));
    return [name, isUtf8(bytes) ? { text: bytes.toString() } : { base64: bytes.toString('base64') }];
  }));
  const data = deflateRawSync(JSON.stringify(files));
  if (data.length > LIMIT) throw new Error('The game build is too big to send');
  return { id: createHash('sha256').update(data).digest('hex'), data };
}
