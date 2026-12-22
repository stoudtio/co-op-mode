import { serve } from '@hono/node-server'
import { homedir } from 'node:os'
import { realpathSync } from 'node:fs'
import { Library, privateRoot } from './library.ts'
import { Capture } from './capture.ts'
import { createApp } from './app.ts'

process.umask(0o077)
const root = privateRoot(
  process.env.CONTROL_PLANE_DATA || homedir() + '/Movies/co-op-mode',
  realpathSync('../..'),
)
const capture = new Capture(new Library(root))
const test = process.env.STUDIO_TEST === '1'
const port = test ? 14180 : 4180
const password = test ? undefined : process.env.OBS_WEBSOCKET_PASSWORD
serve(
  { hostname: '127.0.0.1', port, fetch: createApp(capture, port, test).fetch },
  () => {
    console.log('Studio Zero · http://127.0.0.1:' + port)
    if (!password) return
    let connecting = false
    setInterval(async () => {
      capture.watchdog()
      if (capture.online) await capture.poll()
      else if (!connecting) {
        connecting = true
        try {
          await capture.connect(password)
        } finally {
          connecting = false
        }
      }
    }, 1000)
  },
)
