import OBSWebSocket from 'obs-websocket-js'
import { realpathSync, statfsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Library } from './library.ts'
import { mark, workshop } from './model.ts'

const plan = z.strictObject({
  scene: z.string().min(1),
  windows: z.record(z.string(), z.int().positive()),
  camera: z.string().min(1),
  mics: z.string().min(1),
  game: z.string().min(1),
  application: z.string().min(1),
})
export function supported(version: string) {
  const m = /^(\d+)\.(\d+)(?:\.\d+)?$/.exec(version)
  return !!m && (+m[1] > 5 || (+m[1] === 5 && +m[2] >= 5))
}
async function timed<T>(p: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error()), 3000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
export class Capture {
  lib: Library
  obs: OBSWebSocket
  online = false
  active: boolean | null = null
  message = 'OBS offline'
  episode = '00'
  heartbeat = 0
  budget?: { spentUsd: number; limitUsd: number; synthetic: boolean }
  armed?: { episode: string; mode: 'development' | 'showtime' }
  starting = false
  stopPending = false
  stopping = false
  polling = false
  generation = 0
  constructor(lib: Library, obs = new OBSWebSocket()) {
    this.lib = lib
    this.obs = obs
    obs.on('ConnectionClosed', () => this.lost())
    const changed = () => {
      if (this.online && (this.starting || this.active)) void this.stop()
    }
    obs.on('CurrentProgramSceneChanged', changed)
    obs.on('SceneItemEnableStateChanged', changed)
    obs.on('InputSettingsChanged', changed)
    obs.on('RecordStateChanged', (e) => {
      if (!this.online) return
      try {
        if (e.outputState === 'OBS_WEBSOCKET_OUTPUT_STARTED')
          this.adopt(Date.now())
        if (e.outputState === 'OBS_WEBSOCKET_OUTPUT_STOPPED')
          this.finish(e.outputPath)
        if (e.outputState === 'OBS_WEBSOCKET_OUTPUT_PAUSED') void this.stop()
      } catch {
        void this.stop()
      }
    })
    obs.on('RecordFileChanged', (e) => {
      if (this.online)
        try {
          lib.split(e.newOutputPath, Date.now())
        } catch {
          void this.stop()
        }
    })
  }
  lost() {
    this.generation++
    if (this.active || this.starting || this.lib.active())
      this.stopPending = true
    this.online = false
    this.active = null
    this.armed = undefined
    this.message = this.stopPending
      ? 'Link lost · stop in OBS now'
      : 'OBS offline'
  }
  async connect(password: string) {
    try {
      await timed(this.obs.connect('ws://127.0.0.1:4455', password))
      const info = await timed(this.obs.call('GetVersion'))
      if (!supported(info.obsWebSocketVersion)) throw Error()
      this.online = true
      await this.poll()
    } catch {
      this.lost()
      void this.obs.disconnect().catch(() => {})
    }
  }
  adopt(start: number) {
    this.generation++
    this.active = true
    const current = this.lib.active()
    if (!current)
      this.lib.begin(
        this.armed?.episode ?? this.episode,
        this.armed?.mode ?? 'recovered',
        start,
      )
    this.armed = undefined
    this.message = 'Recording'
    if (this.stopPending) void this.stop()
  }
  finish(path?: string) {
    this.generation++
    this.lib.close(Date.now(), path)
    this.active = false
    this.message = 'Standby'
    if (!this.starting) this.stopPending = false
  }
  async poll() {
    if (!this.online || this.polling) return
    this.polling = true
    const epoch = this.generation
    try {
      const status = await timed(this.obs.call('GetRecordStatus'))
      if (epoch !== this.generation || !this.online) return
      if (status.outputActive) {
        const prior = this.lib.active()
        const start = Date.now() - Math.round(status.outputDuration)
        if (prior && Math.abs(prior.start - start) > 3000) {
          this.lib.close(Date.now(), undefined, true)
          this.stopPending = true
        }
        if (!this.active || !this.lib.active()) this.adopt(start)
        if (status.outputPaused || this.stopPending) void this.stop()
      } else if (!this.starting) {
        if (this.lib.active()) this.lib.close(Date.now(), undefined, true)
        this.finish()
      }
    } catch {
      this.lost()
      void this.obs.disconnect().catch(() => {})
    } finally {
      this.polling = false
    }
  }
  async preflight() {
    const p = plan.parse(JSON.parse(process.env.STUDIO_SCENE ?? '{}'))
    const { currentProgramSceneName } = await this.obs.call(
      'GetCurrentProgramScene',
    )
    if (currentProgramSceneName !== p.scene || !Object.keys(p.windows).length)
      throw Error()
    const { sceneItems } = await this.obs.call('GetSceneItemList', {
      sceneName: p.scene,
    })
    const expected = new Set([
      ...Object.keys(p.windows),
      p.camera,
      p.mics,
      p.game,
    ])
    if (expected.size !== Object.keys(p.windows).length + 3) throw Error()
    if (Object.values(await this.obs.call('GetSpecialInputs')).some(Boolean))
      throw Error()
    for (const item of sceneItems) {
      if (!item.sceneItemEnabled) continue
      const inputName = String(item.sourceName)
      if (!expected.delete(inputName)) throw Error()
      const { inputKind, inputSettings } = await this.obs.call(
        'GetInputSettings',
        { inputName },
      )
      if (inputName === p.camera) {
        if (
          !/^(macos-avcapture(-fast)?|av_capture_input(_v2)?)$/.test(inputKind)
        )
          throw Error()
      } else if (inputName === p.mics || inputName === p.game) {
        if (inputName === p.mics) {
          if (inputKind !== 'coreaudio_input_capture') throw Error()
        } else if (
          inputKind !== 'sck_audio_capture' ||
          inputSettings.type !== 1 ||
          inputSettings.application !== p.application
        )
          throw Error()
        if ((await this.obs.call('GetInputMute', { inputName })).inputMuted)
          throw Error()
        const { inputAudioTracks: t } = await this.obs.call(
          'GetInputAudioTracks',
          { inputName },
        )
        if (
          t[1] !== true ||
          t[2] !== (inputName === p.mics) ||
          t[3] !== (inputName === p.game)
        )
          throw Error()
      } else if (
        inputKind !== 'screen_capture' ||
        inputSettings.type !== 1 ||
        inputSettings.window !== p.windows[inputName]
      )
        throw Error()
    }
    if (expected.size) throw Error()
    const { recordDirectory } = await this.obs.call('GetRecordDirectory')
    const disk = statfsSync(this.lib.root)
    if (
      realpathSync(recordDirectory) !== this.lib.root ||
      disk.bavail * disk.bsize < 1024 ** 3
    )
      throw Error()
  }
  linked() {
    return Date.now() - this.heartbeat < 5000
  }
  async start(episode: string, mode: 'development' | 'showtime') {
    if (
      !this.online ||
      this.active !== false ||
      this.starting ||
      this.stopPending ||
      this.stopping
    )
      throw Error()
    this.starting = true
    let sent = false
    try {
      await timed(this.preflight())
      if (
        !this.online ||
        this.active !== false ||
        this.stopPending ||
        (mode === 'showtime' && !this.linked())
      )
        throw Error()
      this.episode = episode
      this.armed = { episode, mode }
      sent = true
      await timed(this.obs.call('StartRecord'))
      const status = await timed(this.obs.call('GetRecordStatus'))
      if (!status.outputActive || this.stopPending || !this.online)
        throw Error()
      if (!this.active)
        this.adopt(Date.now() - Math.round(status.outputDuration))
    } catch {
      if (sent) void this.stop()
      throw Error()
    } finally {
      this.starting = false
      this.armed = undefined
    }
  }
  async stop() {
    this.stopPending = true
    this.armed = undefined
    if (this.stopping || !this.online) return false
    this.stopping = true
    try {
      const result = await timed(this.obs.call('StopRecord'))
      const status = await timed(this.obs.call('GetRecordStatus'))
      if (status.outputActive || !this.online) throw Error()
      this.finish(result.outputPath)
      return true
    } catch {
      this.message = 'Stop unconfirmed · check OBS now'
      return false
    } finally {
      this.stopping = false
    }
  }
  watchdog() {
    if (!this.linked() && this.lib.active()?.mode === 'showtime')
      void this.stop()
  }
  async event(e: z.infer<typeof workshop>) {
    const s = this.lib.active()
    if (e.kind === 'stop' && s?.id === e.sessionId) {
      // Persist before OBS can synchronously close the take. Logging must never veto stop.
      try {
        return this.lib.add(e, Date.now())
      } finally {
        if (!(await this.stop())) throw Error()
      }
    }
    if (!s || s.id !== e.sessionId) {
      const prior = this.lib
        .all()
        .find((t) => t.id === e.sessionId)
        ?.events.find((x) => x.eventId === e.eventId)
      if (!prior) throw Error()
    }
    return this.lib.add(e, Date.now())
  }
  async marker(sessionId: string, kind: z.infer<typeof mark>, atMs?: number) {
    const s = this.lib.all().find((x) => x.id === sessionId)
    if (
      !s ||
      (s.mode === 'import' && (atMs === undefined || atMs > s.end! - s.start))
    )
      throw Error()
    const now = Date.now()
    this.lib.add(
      {
        sessionId,
        eventId: randomUUID(),
        kind,
        atMs: s.mode === 'import' ? atMs! : now,
      },
      now,
    )
    if (kind === 'chapter' && s.mode !== 'import')
      await timed(
        this.obs.call('CreateRecordChapter', { chapterName: 'Chapter' }),
      )
  }
}
