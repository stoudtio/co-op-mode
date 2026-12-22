import { render } from 'preact'
import { useState, useEffect } from 'preact/hooks'
import type { status } from './app.ts'
import type { board } from './board.ts'
import { checks } from './model.ts'
import './style.css'

type State = ReturnType<typeof status>
type Card = Awaited<ReturnType<typeof board>>[number]
type Take = State['sessions'][number]
function clock(ms: number) {
  return new Date(Math.max(0, ms)).toISOString().slice(11, 19)
}
async function api(path: string, data?: unknown) {
  const response = await fetch(
    '/api/' + path,
    data
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }
      : {},
  )
  if (!response.ok) throw Error()
  return response.json()
}

function Library({
  take,
  run,
}: {
  take: Take
  run: (path: string, data: unknown) => Promise<boolean>
}) {
  const [point, setPoint] = useState<{ file: string; at: number }>()
  const [handoff, setHandoff] = useState('')
  const [seconds, setSeconds] = useState(0)
  const segment = take.segments.find((f) => f.id === point?.file)
  return (
    <article>
      <div class="row">
        <strong>{new Date(take.start).toLocaleString()}</strong>
        <code>
          {take.mode} / {clock((take.end ?? Date.now()) - take.start)}
        </code>
      </div>
      {take.uncertain && (
        <p role="alert">Recovered timing · verify against footage</p>
      )}
      <div class="tags">
        {take.segments.map((f, i) => (
          <button
            disabled={!f.linked || !take.end}
            onClick={() => setPoint({ file: f.id, at: 0 })}
          >
            Clip {i + 1} · {clock(f.from)}
            {!f.linked ? ' / unlinked' : ''}
          </button>
        ))}
      </div>
      {take.events.map((e) => (
        <button class="moment" onClick={() => setPoint(e)}>
          <code>{clock(e.offset)}</code>
          <b>{e.kind}</b>
          <span>
            {e.drift ? 'Check clock · ' : ''}Clip{' '}
            {take.segments.findIndex((x) => x.id === e.file) + 1} +{' '}
            {clock(e.at)} ↗
          </span>
        </button>
      ))}
      {take.end && !take.uncertain && take.segments.length === 1 && take.segments[0].linked && (
        <details>
          <summary>Prepare for Studio Editor</summary>
          <form onSubmit={async e => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            try {
              const result = await api('handoff', { sessionId: take.id, solo: data.has('solo'), micTrack: Number(data.get('track')) })
              setHandoff(result.path)
            } catch { setHandoff('Check the media file and timeline first.') }
          }}>
            <label>Microphone track<select name="track" defaultValue="1">
              <option value="1">T2 · isolated microphones</option>
              <option value="0">T1 · mix only</option>
            </select></label>
            <label><input type="checkbox" name="solo" defaultChecked={take.episode === '00'}/> Solo</label>
            <button>Save private manifest</button>
            {handoff && <label>Paste into Editor · Import session<input readOnly value={handoff} onFocus={e => e.currentTarget.select()}/></label>}
          </form>
        </details>
      )}
      {take.mode === 'import' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run('marker', {
              sessionId: take.id,
              kind: 'highlight',
              atMs: Math.round(seconds * 1000),
            })
          }}
        >
          <input
            aria-label="Seconds into clip"
            type="number"
            min="0"
            step="0.001"
            max={(take.end! - take.start) / 1000}
            value={seconds}
            onInput={(e) => setSeconds(e.currentTarget.valueAsNumber)}
          />
          <button>Highlight at seconds</button>
        </form>
      )}
      {point &&
        segment &&
        take.end &&
        (segment.linked ? (
          <video
            key={point.file + point.at}
            controls
            src={'/api/file/' + point.file + '#t=' + point.at / 1000}
          />
        ) : (
          <p>Attach this clip below to review.</p>
        ))}
      {take.end &&
        take.segments
          .filter((f) => !f.linked)
          .map((f) => (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void run('import', {
                  segmentId: f.id,
                  path: new FormData(e.currentTarget).get('path'),
                  episode: take.episode,
                  start: take.start,
                  duration: 1,
                })
              }}
            >
              <input
                required
                name="path"
                placeholder={'File at ' + clock(f.from)}
                aria-label="Missing file"
              />
              <button>Attach</button>
            </form>
          ))}
    </article>
  )
}

function Studio() {
  const [cards, setCards] = useState<Card[]>([])
  const [state, setState] = useState<State>()
  const [episode, setEpisode] = useState('00')
  const [mode, setMode] = useState('development')
  const [approved, setApproved] = useState<boolean[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now())
  const active = state?.sessions.find((s) => !s.end)
  useEffect(() => {
    if (active) setEpisode(active.episode)
  }, [active?.id])
  const card = cards.find((x) => x.id === episode)
  const takes = state?.sessions.filter((s) => s.episode === episode) ?? []
  async function refresh() {
    try {
      setState(await api('state'))
      setNow(Date.now())
    } catch {
      setState(undefined)
      setApproved([])
    }
  }
  useEffect(() => {
    void api('board')
      .then(setCards)
      .catch(() => setError('Episode board unavailable'))
    void refresh()
    const timer = setInterval(refresh, 1000)
    return () => clearInterval(timer)
  }, [])
  useEffect(
    () => setApproved([]),
    [episode, mode, state?.online, state?.active, state?.linked],
  )
  async function run(path: string, data: unknown) {
    setError('')
    try {
      await api(path, data)
      await refresh()
      return true
    } catch {
      setError(
        path === 'import'
          ? 'Check file, library location and duplicates.'
          : path === 'marker'
            ? 'Marker not confirmed. Check the log before retrying.'
            : 'Action unconfirmed. Check the preflight and OBS directly.',
      )
      return false
    }
  }
  const ready =
    state?.online &&
    state.active === false &&
    !busy &&
    !state.pending &&
    !state.starting &&
    checks.every((_, i) => approved[i]) &&
    (mode !== 'showtime' || state.linked)
  return (
    <>
      <header>
        <div class="brand">
          <i /> Studio Zero
        </div>
        <small>CO-OP MODE</small>
        <a href="http://127.0.0.1:4181" target="_blank" rel="noreferrer">
          Open editor ↗
        </a>
      </header>
      <main>
        <aside>
          <small>Episode board</small>
          {cards.map((c) => (
            <button
              class={episode === c.id ? 'selected' : ''}
              disabled={!!active}
              onClick={() => setEpisode(c.id)}
            >
              <code>
                EP {c.id} · {c.status}
              </code>
              <strong>{c.title}</strong>
            </button>
          ))}
          {card?.links.map((l) => (
            <a href={l.url} target="_blank" rel="noreferrer">
              GitHub #{l.number} · {l.state} ↗
            </a>
          ))}
          <p>Planning stays on GitHub. Footage stays on this Mac.</p>
        </aside>
        <section>
          <small>Episode {episode} / Capture desk</small>
          <h1>{card?.title ?? 'Studio Zero'}</h1>
          <div class={'deck ' + (state?.active ? 'live' : '')}>
            <div class="row">
              <strong>
                <i />
                {state?.message ?? 'Host unreachable · check OBS'}
              </strong>
              <code>
                {active
                  ? 'EP ' + active.episode + ' · ' + active.mode
                  : 'OBS / LOCAL'}
              </code>
            </div>
            <div class="time">{clock(active ? now - active.start : 0)}</div>
            <div class="row">
              <span>
                {state?.linked ? 'Console heartbeat' : 'Console offline'}
              </span>
              <span>Audio · check OBS meters</span>
              <span>{state?.budget
                ? state.budget.synthetic
                  ? 'Practice · no charges'
                  : state.budget.limitUsd
                    ? '$' + state.budget.spentUsd.toFixed(2) + ' of $' + state.budget.limitUsd + ' today'
                    : 'ChatGPT plan · no charge'
                : 'Spend · unavailable'}</span>
            </div>
            <div class="controls">
              <button
                class="primary"
                disabled={!ready}
                onClick={async () => {
                  setBusy(true)
                  setApproved([])
                  await run('start', {
                    mode,
                    episode,
                    checks: checks.map(() => true),
                  })
                  setBusy(false)
                }}
              >
                ● Start recording
              </button>
              <button class="stop" onClick={() => void run('stop', {})}>
                ■ Stop recording
              </button>
            </div>
          </div>
          {(state?.pending || !state) && (
            <p role="alert">
              Capture state unconfirmed. Check OBS and stop there immediately if
              needed.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <div class="tags">
            {['highlight', 'chapter', 'before', 'after', 'milestone'].map(
              (kind) => (
                <button
                  disabled={!active || !state?.active}
                  onClick={() =>
                    void run('marker', { sessionId: active?.id, kind })
                  }
                >
                  ＋ {kind}
                </button>
              ),
            )}
          </div>
          <details open={!active}>
            <summary>Preflight</summary>
            <select
              aria-label="Capture mode"
              disabled={!!active}
              value={mode}
              onChange={(e) => setMode(e.currentTarget.value)}
            >
              <option value="development">Development · solo</option>
              <option value="showtime">Showtime · console required</option>
            </select>
            {checks.map((text, i) => (
              <label>
                <input
                  type="checkbox"
                  checked={!!approved[i]}
                  disabled={!!active}
                  onChange={(e) => {
                    const next = approved.slice()
                    next[i] = e.currentTarget.checked
                    setApproved(next)
                  }}
                />
                {text}
              </label>
            ))}
            <p>Play and Create stay off air. Pausing AI leaves recording on.</p>
          </details>
        </section>
        <section class="log">
          <div class="row">
            <h2>Capture log</h2>
            <code>{takes.length} takes</code>
          </div>
          <details>
            <summary>Import plain OBS footage</summary>
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                const form = e.currentTarget,
                  d = new FormData(form)
                if (
                  await run('import', {
                    episode,
                    path: d.get('path'),
                    start: new Date(String(d.get('start'))).getTime(),
                    duration: Math.round(Number(d.get('seconds')) * 1000),
                  })
                )
                  form.reset()
              }}
            >
              <label>
                File inside library
                <input name="path" required placeholder="take-01.mp4" />
              </label>
              <label>
                Local start
                <input type="datetime-local" step="1" name="start" required />
              </label>
              <label>
                Duration in seconds
                <input
                  name="seconds"
                  type="number"
                  min=".001"
                  step=".001"
                  required
                />
              </label>
              <button>Import by reference</button>
            </form>
          </details>
          {!takes.length && (
            <div class="empty">
              <div class="reel">◉ ◉</div>
              <strong>No takes yet</strong>
              <p>
                Import a recording or start a take to see clips and markers
                here.
              </p>
            </div>
          )}
          {takes.map((s) => (
            <Library key={s.id} take={s} run={run} />
          ))}
          <small>Segment cues</small>
          {(card?.shots.length
            ? card.shots
            : episode === '00'
              ? [
                  'Show the starting point',
                  'Build and narrate',
                  'Compare the result',
                ]
              : ['Check the run-of-show']
          ).map((x, i) => (
            <p>
              0{i + 1}　{x}
            </p>
          ))}
        </section>
      </main>
    </>
  )
}
render(<Studio />, document.getElementById('app')!)
