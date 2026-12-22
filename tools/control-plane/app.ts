import { Hono } from 'hono'
import { serveStatic } from '@hono/node-server/serve-static'
import { bodyLimit } from 'hono/body-limit'
import { createReadStream, statSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { z } from 'zod'
import { checks, episodeId, id, mark, workshop } from './model.ts'
import { board } from './board.ts'
import type { Capture } from './capture.ts'

const positive = z.int().positive()
const start = z.strictObject({
  episode: episodeId,
  mode: z.enum(['development', 'showtime']),
  checks: z.array(z.literal(true)).length(checks.length),
})
const link = z.strictObject({
  episode: episodeId,
  path: z.string().min(1),
  start: positive,
  duration: positive,
  segmentId: id.optional(),
})
export function status(c: Capture) {
  return {
    sessionId: c.lib.active()?.id ?? null,
    online: c.online,
    active: c.active,
    message: c.message,
    linked: c.linked(),
    budget: c.linked() ? c.budget : undefined,
    pending: c.stopPending,
    starting: c.starting,
    sessions: c.lib.view(),
  }
}
export function createApp(capture: Capture, port: number, offline = false) {
  const app = new Hono()
  app.use('*', async (c, next) => {
    const host = c.req.header('host'),
      origin = c.req.header('origin')
    if (
      !['127.0.0.1:' + port, 'localhost:' + port].includes(host ?? '') ||
      (origin && origin !== 'http://' + host) ||
      c.req.header('sec-fetch-site') === 'cross-site'
    )
      return c.body(null, 403)
    if (
      c.req.method === 'POST' &&
      !/^application\/json(?:;|$)/i.test(c.req.header('content-type') ?? '')
    )
      return c.body(null, 415)
    await next()
    c.header('Cache-Control', 'no-store')
    c.header('Referrer-Policy', 'no-referrer')
    c.header(
      'Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    )
  })
  app.use('/api/*', bodyLimit({ maxSize: 4096 }))
  app.onError((err, c) =>
    c.json(
      {
        error:
          err instanceof z.ZodError
            ? 'Invalid fields'
            : 'Action unconfirmed. Check setup and OBS.',
      },
      400,
    ),
  )
  app.get('/api/board', async (c) =>
    c.json(
      await board(
        '../../episodes',
        offline
          ? async () => {
              throw Error()
            }
          : undefined,
      ),
    ),
  )
  app.get('/api/state', (c) => c.json(status(capture)))
  app.post('/api/heartbeat', async (c) => {
    const info = z.union([
      z.strictObject({ spentUsd: z.number().min(0), limitUsd: z.number().min(0), synthetic: z.boolean() }),
      z.strictObject({}),
    ]).parse(await c.req.json())
    capture.budget = 'spentUsd' in info
      ? { spentUsd: info.spentUsd, limitUsd: info.limitUsd, synthetic: info.synthetic }
      : undefined
    capture.heartbeat = Date.now()
    return c.json({ sessionId: capture.lib.active()?.id ?? null })
  })
  app.post('/api/start', async (c) => {
    const data = start.parse(await c.req.json())
    await capture.start(data.episode, data.mode)
    return c.json(status(capture))
  })
  app.post('/api/stop', async (c) =>
    c.json(
      { confirmed: await capture.stop() },
      capture.active === false ? 200 : 503,
    ),
  )
  app.post('/api/workshop-events', async (c) => {
    const e = workshop.parse(await c.req.json())
    const { offset, drift } = await capture.event(e)
    return c.json({ offset, drift })
  })
  app.post('/api/marker', async (c) => {
    const m = z
      .strictObject({
        sessionId: id,
        kind: mark,
        atMs: z.int().nonnegative().optional(),
      })
      .parse(await c.req.json())
    await capture.marker(m.sessionId, m.kind, m.atMs)
    return c.json({ saved: true })
  })
  app.post('/api/import', async (c) => {
    const d = link.parse(await c.req.json())
    return c.json({
      id: capture.lib.attach(
        d.path,
        d.episode,
        d.start,
        d.duration,
        d.segmentId,
      ).id,
    })
  })
  app.post('/api/handoff', async (c) => {
    const data = z.strictObject({ sessionId: id, solo: z.boolean(), micTrack: z.int().min(0).max(1) }).parse(await c.req.json())
    const take = capture.lib.all().find(s => s.id === data.sessionId)
    if (!take?.end || take.uncertain || take.segments.length !== 1 || !take.segments[0].path)
      throw Error('Check recording continuity first')
    const manifest = {
      sessionId: take.id, episode: Number(take.episode), solo: data.solo,
      media: capture.lib.file(take.segments[0].path), mix: 0, mics: [data.micTrack],
      events: take.events.map(e => ({ sessionId: take.id, eventId: e.eventId, kind: e.kind, atMs: e.offset })),
    }
    const path = capture.lib.root + '/edit-' + take.id + '-' + crypto.randomUUID() + '.json'
    writeFileSync(path, JSON.stringify(manifest), { flag: 'wx', mode: 0o600 })
    return c.json({ path })
  })
  app.get('/api/file/:id', (c) => {
    const s = capture.lib
      .all()
      .find((s) => s.end && s.segments.some((f) => f.id === c.req.param('id')))
    const file = s?.segments.find((f) => f.id === c.req.param('id'))
    if (!file?.path) return c.notFound()
    const path = capture.lib.file(file.path)
    const size = statSync(path).size
    const range = c.req.header('range')
    const match = range?.match(/^bytes=(\d+)-(\d*)$/)
    const from = Number(match?.[1] ?? 0),
      to = Math.min(size - 1, Number(match?.[2] || size - 1))
    if ((range && !match) || from > to) return c.body(null, 416)
    if (match) c.header('Content-Range', `bytes ${from}-${to}/${size}`)
    c.header('Accept-Ranges', 'bytes')
    c.header('Content-Length', String(to - from + 1))
    c.header(
      'Content-Type',
      /mp4$/i.test(path) ? 'video/mp4' : 'video/x-matroska',
    )
    return c.body(
      Readable.toWeb(
        createReadStream(path, { start: from, end: to }),
      ) as ReadableStream,
      match ? 206 : 200,
    )
  })
  app.use('*', serveStatic({ root: './dist' }))
  return app
}
