import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, realpathSync, statSync } from 'node:fs'
import { resolve, relative, isAbsolute, sep, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { episodeId, id, workshop, mark, type Mode } from './model.ts'

const ms = z.int().nonnegative()
const segment = z.object({
  id,
  from: ms,
  to: ms.optional(),
  path: z.string().optional(),
})
const event = workshop.extend({
  kind: z.union([workshop.shape.kind, mark]),
  offset: ms,
  drift: z.boolean(),
})
const session = z.object({
  id,
  episode: episodeId,
  mode: z.enum(['development', 'showtime', 'import', 'recovered']),
  start: ms,
  end: ms.optional(),
  uncertain: z.boolean(),
  segments: z.array(segment).min(1),
  events: z.array(event),
})
export type Session = z.infer<typeof session>
function inside(root: string, path: string) {
  const r = relative(root, path)
  return r !== '' && r !== '..' && !r.startsWith('..' + sep) && !isAbsolute(r)
}
export function privateRoot(path: string, repo: string) {
  let parent = resolve(path)
  const suffix: string[] = []
  while (true) {
    try {
      parent = realpathSync(parent)
      break
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
      suffix.unshift(relative(dirname(parent), parent))
      parent = dirname(parent)
    }
  }
  const root = resolve(parent, ...suffix)
  if (root === repo || inside(repo, root) || inside(root, repo))
    throw Error('Choose a separate private directory')
  for (let dir = parent; dir !== dirname(dir); dir = dirname(dir)) {
    if (existsSync(resolve(dir, '.git')))
      throw Error('Choose a directory outside Git')
  }
  mkdirSync(root, { recursive: true, mode: 0o700 })
  if (realpathSync(root) !== root) throw Error('Unexpected library location')
  return root
}
export class Library {
  db: DatabaseSync
  root: string
  constructor(root: string) {
    this.root = root
    this.db = new DatabaseSync(root + '/studio.sqlite')
    this.db
      .exec(`CREATE TABLE IF NOT EXISTS takes(id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS active ON takes((1)) WHERE json_extract(data, '$.end') IS NULL`)
  }
  all() {
    return this.db
      .prepare('SELECT data FROM takes ORDER BY rowid DESC')
      .all()
      .map((r) => session.parse(JSON.parse(String(r.data))))
  }
  active() {
    const row = this.db
      .prepare(
        "SELECT data FROM takes WHERE json_extract(data, '$.end') IS NULL",
      )
      .get()
    return row ? session.parse(JSON.parse(String(row.data))) : undefined
  }
  save(s: Session) {
    const data = JSON.stringify(session.parse(s))
    this.db
      .prepare(
        'INSERT INTO takes VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',
      )
      .run(s.id, data)
    return s
  }
  begin(
    episode: string,
    mode: Mode,
    start: number,
    duration?: number,
    path?: string,
  ) {
    const s: Session = {
      id: randomUUID(),
      episode,
      mode,
      start,
      uncertain: mode === 'recovered',
      events: [],
      segments: [{ id: randomUUID(), from: 0, path, to: duration }],
    }
    if (duration !== undefined) s.end = start + duration
    return this.save(s)
  }
  file(input: string) {
    const path = realpathSync(resolve(this.root, input))
    if (
      !inside(this.root, path) ||
      !/[.](mp4|mkv)$/i.test(path) ||
      !statSync(path).isFile()
    )
      throw Error()
    return path
  }
  attach(
    input: string,
    episode: string,
    start: number,
    duration: number,
    segmentId?: string,
  ) {
    const path = this.file(input)
    const list = this.all()
    if (list.some((s) => s.segments.some((f) => f.path === path))) throw Error()
    if (!segmentId) return this.begin(episode, 'import', start, duration, path)
    const s = list.find(
      (x) =>
        x.end !== undefined &&
        x.segments.some((f) => f.id === segmentId && !f.path),
    )
    if (!s) throw Error()
    s.segments.find((f) => f.id === segmentId)!.path = path
    return this.save(s)
  }
  split(path: string, now: number) {
    const s = this.active()
    if (!s || s.segments.some((f) => f.path === path)) return
    const last = s.segments.at(-1)!
    const from = Math.max(last.from, now - s.start)
    last.to = from
    s.segments.push({ id: randomUUID(), path, from })
    this.save(s)
  }
  close(now: number, path?: string, uncertain = false) {
    const s = this.active()
    if (!s) return
    const last = s.segments.at(-1)!
    last.to = Math.max(last.from, now - s.start)
    if (path) last.path = path
    s.end = s.start + last.to
    s.uncertain ||= uncertain
    return this.save(s)
  }
  add(e: Omit<z.infer<typeof event>, 'offset' | 'drift'>, now: number) {
    const s = this.all().find((x) => x.id === e.sessionId)
    if (!s) throw Error()
    const previous = s.events.find((x) => x.eventId === e.eventId)
    if (previous) {
      if (previous.kind !== e.kind || previous.atMs !== e.atMs) throw Error()
      return previous
    }
    if (s.end !== undefined && s.mode !== 'import') throw Error()
    const elapsed = Math.max(0, (s.end ?? now) - s.start)
    const requested = e.atMs >= 1e12 ? e.atMs - s.start : e.atMs
    const drift = requested < 0 || requested > elapsed + 1000
    const entry = {
      ...e,
      drift,
      offset: drift ? elapsed : Math.min(elapsed, requested),
    }
    s.events.push(entry)
    this.save(s)
    return entry
  }
  view() {
    return this.all().map(({ segments, events, ...s }) => ({
      ...s,
      segments: segments.map(({ path, ...f }) => ({ ...f, linked: !!path })),
      events: events
        .map(({ offset, kind, drift }) => {
          const f = segments.findLast((x) => x.from <= offset)!
          return { offset, kind, drift, file: f.id, at: offset - f.from }
        })
        .sort((a, b) => a.offset - b.offset),
    }))
  }
}
