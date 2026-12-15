import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
const root = mkdtempSync(tmpdir() + '/zero-e2e-')
process.env.STUDIO_TEST = '1'
process.env.CONTROL_PLANE_DATA = root
writeFileSync(root + '/fixture.mp4', 'synthetic bytes')
process.on('exit', () => rmSync(root, { recursive: true }))
process.on('SIGTERM', () => process.exit())
await import('./server.ts')
