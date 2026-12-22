import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readdirSync, readFileSync } from 'node:fs'
import { episode, type Link } from './model.ts'
import { z } from 'zod'

async function lookup(l: Link) {
  const env = { ...process.env }
  delete env.OBS_WEBSOCKET_PASSWORD
  delete env.STUDIO_SCENE
  delete env.CONTROL_PLANE_DATA
  const { stdout } = await promisify(execFile)(
    'gh',
    [l.kind, 'view', String(l.number), '--repo', l.repo, '--json', 'state'],
    { timeout: 4000, env },
  )
  return z
    .object({ state: z.enum(['OPEN', 'CLOSED', 'MERGED']) })
    .parse(JSON.parse(stdout)).state
}
export async function board(directory: string, read = lookup) {
  const cards = new Map<
    string,
    {
      id: string
      title: string
      status: string
      links: Link[]
      shots: string[]
    }
  >()
  for (const [id, title, number] of [
    ['00', 'Building Studio Zero', 49],
    ['01', 'Meet Axel', 14],
  ] as const)
    cards.set(id, {
      id,
      title,
      status: 'outline',
      links: [{ repo: 'stoudtio/co-op-mode', kind: 'issue', number }],
      shots: [],
    })
  for (const id of readdirSync(directory).filter((x) => /^\d{2}$/.test(x))) {
    try {
      const e = episode.parse(
        JSON.parse(
          readFileSync(directory + '/' + id + '/episode.json', 'utf8'),
        ),
      )
      if (e.id !== id) throw Error()
      cards.set(id, {
        id,
        title: e.title,
        status: e.status,
        links: e.links,
        shots: e.shots.map((s) => s.name),
      })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        cards.set(id, {
          id,
          title: 'Check episode.json',
          status: 'invalid',
          links: [],
          shots: [],
        })
    }
  }
  return Promise.all(
    [...cards.values()].map(async (c) => ({
      ...c,
      links: await Promise.all(
        c.links.map(async (l) => ({
          number: l.number,
          url: `https://github.com/${l.repo}/${l.kind === 'pr' ? 'pull' : 'issues'}/${l.number}`,
          state: await read(l).catch(() => 'offline'),
        })),
      ),
    })),
  )
}
