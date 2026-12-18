import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export function blocked(path: string) {
  return (
    /\.(mp4|m4v|mov|mkv|flv|avi|webm|wav|mp3|m4a|aac|opus|ogg|flac|srt|vtt|jsonl|ndjson|sqlite.*|db|aiff?|caf|mxf|tsv|ass|wma|wmv)$/i.test(
      path,
    ) ||
    /(^|\/)(recordings?|captures?|renders|media|footage|private|studio-library|\.env(\..*)?)(\/|$)/i.test(
      path,
    ) ||
    /transcript|event[-_.]?logs?|events?\.(json|csv|log|txt)|session[s]?\.json|library\.json/i.test(
      path,
    )
  )
}
export function violations(cwd: string) {
  return execFileSync('git', ['ls-files', '-z', '--full-name', ':/'], {
    cwd,
    encoding: 'utf8',
  })
    .split('\0')
    .filter(blocked)
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const count = violations(process.cwd()).length
  if (count) throw Error(`Remove ${count} private file(s) from the Git index`)
}
