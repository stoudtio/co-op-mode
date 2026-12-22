import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  mkdtempSync,
  writeFileSync,
  rmSync,
  mkdirSync,
  symlinkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import type OBSWebSocket from 'obs-websocket-js'
import { Library, privateRoot } from './library.ts'
import { Capture, supported } from './capture.ts'
import { createApp } from './app.ts'
import { checks } from './model.ts'
import { board } from './board.ts'
import { violations } from './privacy.ts'

const roots: string[] = []
function temp() {
  const path = realpathSync(mkdtempSync(tmpdir() + '/zero-'))
  roots.push(path)
  return path
}
const dbs: Library[] = []
afterEach(() => {
  for (const lib of dbs.splice(0)) if (lib.db.isOpen) lib.db.close()
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true })
  vi.unstubAllEnvs()
})
class Fake extends EventEmitter {
  active = false
  screenType = 1
  directory = temp()
  requests: string[] = []
  async connect() {}
  async disconnect() {}
  async call(method: string, p?: { inputName: string }) {
    this.requests.push(method)
    switch (method) {
      case 'GetVersion':
        return { obsWebSocketVersion: '5.5.1' }
      case 'GetCurrentProgramScene':
        return { currentProgramSceneName: 'Approved' }
      case 'GetSceneItemList':
        return {
          sceneItems: ['Game', 'Camera', 'Pair', 'Game sound'].map(
            (sourceName) => ({ sceneItemEnabled: true, sourceName }),
          ),
        }
      case 'GetSpecialInputs':
        return {}
      case 'GetInputAudioTracks':
        return {
          inputAudioTracks: {
            1: true,
            2: p?.inputName === 'Pair',
            3: p?.inputName === 'Game sound',
          },
        }
      case 'GetInputSettings':
        if (p?.inputName === 'Game sound')
          return {
            inputKind: 'sck_audio_capture',
            inputSettings: { type: 1, application: 'fixture.game' },
          }
        if (p?.inputName === 'Game')
          return {
            inputKind: 'screen_capture',
            inputSettings: { type: this.screenType, window: 42 },
          }
        return {
          inputKind:
            p?.inputName === 'Camera'
              ? 'av_capture_input'
              : 'coreaudio_input_capture',
        }
      case 'GetInputMute':
        return { inputMuted: false }
      case 'GetRecordDirectory':
        return { recordDirectory: this.directory }
      case 'GetRecordStatus':
        return { outputActive: this.active, outputDuration: 0 }
      case 'StartRecord':
        this.active = true
        this.emit('RecordStateChanged', {
          outputState: 'OBS_WEBSOCKET_OUTPUT_STARTED',
        })
        break
      case 'StopRecord':
        this.active = false
        this.emit('RecordStateChanged', {
          outputState: 'OBS_WEBSOCKET_OUTPUT_STOPPED',
          outputPath: 'final.mp4',
        })
        return { outputPath: 'final.mp4' }
    }
  }
}
async function setup() {
  vi.stubEnv(
    'STUDIO_SCENE',
    JSON.stringify({
      scene: 'Approved',
      windows: { Game: 42 },
      camera: 'Camera',
      mics: 'Pair',
      game: 'Game sound',
      application: 'fixture.game',
    }),
  )
  const obs = new Fake()
  const lib = new Library(obs.directory)
  dbs.push(lib)
  const capture = new Capture(lib, obs as unknown as OBSWebSocket)
  await capture.connect('fixture')
  const app = createApp(capture, 4180)
  function request(path: string, data?: unknown, headers = {}) {
    return app.request('/api/' + path, {
      method: data ? 'POST' : 'GET',
      headers: {
        host: '127.0.0.1:4180',
        'content-type': 'application/json',
        ...headers,
      },
      body: data ? JSON.stringify(data) : undefined,
    })
  }
  return { obs, lib, capture, request }
}
const start = {
  episode: '00',
  mode: 'development',
  checks: checks.map(() => true),
}
describe('capture', () => {
  it('requires version, consent, explicit windows and Showtime heartbeat', async () => {
    expect(['5.4.9', '5.5.0', '5.10.1', 'x'].map(supported)).toEqual([
      false,
      true,
      true,
      false,
    ])
    const { obs, request } = await setup()
    for (const mode of ['play', 'create', 'showtime'])
      expect((await request('start', { ...start, mode })).ok).toBe(false)
    expect((await request('start', { ...start, checks: [] })).ok).toBe(false)
    obs.screenType = 0
    expect((await request('start', start)).ok).toBe(false)
    expect(obs.requests).not.toContain('StartRecord')
  })
  it('confirms state, dedupes, maps split offsets and stops during build', async () => {
    const { request, obs, lib, capture } = await setup()
    const { sessionId, active } = await (await request('start', start)).json()
    expect(active).toBe(true)
    const take = lib.active()!
    expect(take.id).toBe(sessionId)
    take.start -= 5000
    lib.save(take)
    const event = { sessionId, eventId: 'build1', kind: 'build', atMs: 1000 }
    for (let i = 0; i < 2; i++)
      expect((await request('workshop-events', event)).ok).toBe(true)
    expect(
      (await request('workshop-events', { ...event, secret: 'fixture' }))
        .status,
    ).toBe(400)
    obs.emit('RecordFileChanged', { newOutputPath: 'final.mp4' })
    obs.emit('RecordFileChanged', { newOutputPath: 'final.mp4' })
    await capture.marker(sessionId, 'chapter')
    expect(obs.requests).toContain('CreateRecordChapter')
    const late = await request('workshop-events', {
      ...event,
      eventId: 'two',
      atMs: 999999,
      kind: 'undo',
    })
    expect((await late.json()).drift).toBe(true)
    expect(
      (
        await request('workshop-events', {
          ...event,
          eventId: 'three',
          kind: 'stop',
        })
      ).ok,
    ).toBe(true)
    expect(obs.active).toBe(false)
    lib.db.close()
    const again = new Library(obs.directory)
    dbs.push(again)
    const [s] = again.view()
    expect(s.segments).toHaveLength(2)
    expect(s.events).toHaveLength(4)
    expect(s.events[0].file).toBe(s.segments[0].id)
    expect(s.events.find((x) => x.kind === 'chapter')?.file).toBe(
      s.segments[1].id,
    )
    expect(JSON.stringify(s)).not.toContain('final.mp4')
  })
  it('adopts existing OBS output, reconnects and stops on loss', async () => {
    const { capture, obs, lib } = await setup()
    obs.active = true
    await capture.poll()
    expect(lib.active()?.mode).toBe('recovered')
    obs.emit('ConnectionClosed')
    expect(capture.active).toBeNull()
    await capture.connect('fixture')
    expect(obs.requests).toContain('StopRecord')
    expect(lib.all()).toHaveLength(1)
  })
  it('stops if source settings change or event storage fails', async () => {
    const { capture, obs, lib, request } = await setup()
    await request('start', start)
    obs.emit('InputSettingsChanged')
    expect(obs.active).toBe(false)
    await vi.waitFor(() => expect(capture.stopping).toBe(false))
    await request('start', start)
    const sessionId = lib.active()!.id
    vi.spyOn(lib, 'add').mockImplementation(() => {
      throw Error()
    })
    await expect(
      capture.event({ sessionId, kind: 'stop', eventId: 'stop', atMs: 0 }),
    ).rejects.toThrow()
    expect(obs.active).toBe(false)
  })
  it('stops Showtime on stale heartbeat', async () => {
    const { request, capture, obs } = await setup()
    await request('heartbeat', {})
    expect((await request('start', { ...start, mode: 'showtime' })).ok).toBe(
      true,
    )
    capture.heartbeat -= 6000
    capture.watchdog()
    expect(obs.active).toBe(false)
  })
  it('rejects foreign requests, symlink escapes and duplicate imports', async () => {
    const { request, obs, lib } = await setup()
    expect((await request('state', undefined, { host: 'wrong' })).status).toBe(
      403,
    )
    expect(
      (await request('stop', {}, { origin: 'https://elsewhere.invalid' }))
        .status,
    ).toBe(403)
    const data = {
      episode: '00',
      start: 100,
      duration: 1000,
      path: 'fixture.mp4',
    }
    const other = temp() + '/outside.mp4'
    writeFileSync(other, 'fixture')
    symlinkSync(other, obs.directory + '/alias.mp4')
    expect((await request('import', { ...data, path: 'alias.mp4' })).ok).toBe(
      false,
    )
    writeFileSync(obs.directory + '/' + data.path, 'fixture')
    expect((await request('import', data)).ok).toBe(true)
    expect((await request('import', data)).ok).toBe(false)
    const res = await request(
      'file/' + lib.view()[0].segments[0].id,
      undefined,
      { range: 'bytes=1-3' },
    )
    expect(res.status).toBe(206)
    expect(await res.text()).toBe('ixt')
  })
})
it('protects private paths and checks the actual Git index including forced files', () => {
  const root = temp()
  expect(() => privateRoot(root + '/data', root)).toThrow()
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root })
  git('init', '-q')
  for (const name of [
    'art.png',
    'session.MOV',
    'workshop-events.json',
    'transcript.txt',
  ])
    writeFileSync(root + '/' + name, '')
  git('add', '-f', '.')
  expect(violations(root)).toEqual([
    'session.MOV',
    'transcript.txt',
    'workshop-events.json',
  ])
})
it('loads a real manifest shape and keeps links offline', async () => {
  const root = temp()
  mkdirSync(root + '/02')
  writeFileSync(
    root + '/02/episode.json',
    JSON.stringify({
      id: '02',
      title: 'Fixture',
      status: 'planned',
      links: [{ kind: 'pr', repo: 'org/project', number: 1 }],
      shots: [],
      recordingIds: [],
      cutPath: 'cut.json',
      publish: {
        title: '',
        description: '',
        chapters: [],
        credits: '',
        madeForKids: true,
        approval: { state: 'held' },
        items: [],
        retention: {},
      },
    }),
  )
  const cards = await board(root, async () => {
    throw Error()
  })
  expect(cards.at(-1)?.links[0]).toEqual({
    number: 1,
    url: 'https://github.com/org/project/pull/1',
    state: 'offline',
  })
})

it('matches the real First Spark heartbeat, timeline and stop protocol', async () => {
  const { request, obs, capture, lib } = await setup()
  const client = new URL('../first-spark/studio.mjs', import.meta.url).href
  const { connectStudio } = await import(client)
  const studio = connectStudio((url: string, init: RequestInit) =>
    request(new URL(url).pathname.slice(5), init.body ? JSON.parse(String(init.body)) : undefined),
  )
  await studio.heartbeat({ spentUsd: 1.25, limitUsd: 5, synthetic: false })
  expect(capture.budget).toEqual({ spentUsd: 1.25, limitUsd: 5, synthetic: false })
  expect((await request('start', { ...start, mode: 'showtime' })).ok).toBe(true)
  expect(await studio.recording()).toBe(true)
  await studio.post({ kind: 'build', eventId: 'test-build' })
  await studio.post({ kind: 'stop', eventId: 'test-stop' })
  expect(await studio.recording()).toBe(false)
  expect(obs.active).toBe(false)
  expect(lib.all()[0].events.map(e => e.kind)).toEqual(['build', 'stop'])
  capture.heartbeat -= 6000
  expect((await (await request('state')).json()).budget).toBeUndefined()
})

it('exports only closed continuous media with recording-relative event times', async () => {
  const { request, lib, obs } = await setup()
  writeFileSync(obs.directory + '/fixture.mp4', 'test bytes')
  const startTime = Date.now() - 15000
  const take = lib.attach('fixture.mp4','00',startTime,15000)
  lib.add({ sessionId:take.id,eventId:'demo',atMs:startTime+2000,kind:'build' },Date.now())
  const data = { sessionId:take.id, solo:true, micTrack:1 }
  const result = await (await request('handoff',data)).json()
  const { readFileSync } = await import('node:fs')
  const manifest = JSON.parse(readFileSync(result.path,'utf8'))
  expect(manifest.events[0].atMs).toBe(2000)
  expect(manifest.mics).toEqual([1])
  expect(manifest.episode).toBe(0)
  take.uncertain=true
  lib.save(take)
  expect((await request('handoff',data)).ok).toBe(false)
})
