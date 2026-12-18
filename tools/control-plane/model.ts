import { z } from 'zod'
export type Ms = number
export type EpisodeId = string
const chapter = z.object({
  title: z.string(),
  atWordId: z.int().optional(),
  outMs: z.int().optional(),
})
const checklist = z.object({
  title: z.string(),
  description: z.string(),
  chapters: z.array(chapter),
  credits: z.string(),
  madeForKids: z.boolean(),
  approval: z.object({
    state: z.enum(['held', 'approved']),
    by: z.string().optional(),
    at: z.string().optional(),
  }),
  items: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      state: z.enum(['todo', 'done', 'n/a']),
    }),
  ),
  retention: z.object({
    rawDeletedAt: z.string().optional(),
    transcriptDeletedAt: z.string().optional(),
  }),
})
export const episodeId = z.string().regex(/^\d{2}$/)
export const episode = z.object({
  id: episodeId,
  title: z.string(),
  status: z.enum([
    'planned',
    'recorded',
    'cut',
    'rendered',
    'ready',
    'published',
  ]),
  links: z.array(
    z.object({
      repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
      number: z.int().positive(),
      kind: z.enum(['issue', 'pr']),
      role: z.string().optional(),
    }),
  ),
  shots: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      note: z.string().optional(),
      planned: z.boolean(),
      clipIds: z.array(z.string()),
    }),
  ),
  recordingIds: z.array(z.string()),
  cutPath: z.string(),
  publish: checklist,
})
export type Episode = z.infer<typeof episode>
export type Checklist = z.infer<typeof checklist>
export type CheckState = Checklist['items'][number]['state']
export type Link = Episode['links'][number]
export type Shot = Episode['shots'][number]
export type Chapter = z.infer<typeof chapter>
export interface Recording {
  id: string
  episodeId: EpisodeId
  path: string
  startedAt: string
  endedAt?: string
  format: 'hybrid-mp4' | 'mkv'
  fps: number
  durationMs: Ms
  tracks: { index: number; role: 'mix' | 'mics' | 'game'; channels: number }[]
  obsChapters: { atMs: Ms; name: string }[]
}
export interface KeptRange {
  recordingId: string
  startMs: Ms
  endMs: Ms
}
export interface Clip extends KeptRange {
  id: string
  shotId?: string
}
export interface Word {
  id: number
  text: string
  startMs: Ms
  endMs: Ms
  speaker: 'parent' | 'co-designer' | 'unknown'
  conf?: number
}
export interface Transcript {
  recordingId: string
  engine: {
    name: 'whisper.cpp' | 'parakeet-mlx'
    version: string
    model: string
  }
  words: Word[]
}
export interface Cut {
  episodeId: EpisodeId
  layout: 'screen+cam-corner'
  ranges: KeptRange[]
  chapters: Chapter[]
  version: number
}
export const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)
export const workshop = z.strictObject({
  sessionId: id,
  eventId: id,
  atMs: z.int().nonnegative(),
  kind: z.enum(['build', 'undo', 'redo', 'failed', 'marker', 'stop']),
})
export const mark = z.enum([
  'chapter',
  'highlight',
  'before',
  'after',
  'milestone',
])
export const checks = [
  'Consent for this take',
  'Approved windows only · notifications hidden',
  'Camera composited · private details cleared',
  'T1 mix · T2 split mics · T3 game checked',
  'Hybrid MP4 · encrypted space checked',
] as const
export type Mode = 'development' | 'showtime' | 'import' | 'recovered'
