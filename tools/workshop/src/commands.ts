// Voice commands the Workshop handles itself. They never reach the model, so "undo that"
// always works instantly and can't be misunderstood.

export type Command = 'undo' | 'redo' | null;

const UNDO = new Set(['undo', 'undo that', 'undo it', 'go back', 'take that back']);
const REDO = new Set(['redo', 'redo that', 'redo it', 'put it back', 'bring it back']);
const FILLER_START = /^(?:(?:ok(?:ay)?|um+|uh+|hey|so|please|workshop|wait)\s+)+/;
const FILLER_END = /(?:\s+(?:please|now|workshop))+$/;

export function normalise(transcript: string): string {
  return transcript
    .toLowerCase()
    .replace(/[^a-z' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(FILLER_START, '')
    .replace(FILLER_END, '')
    .trim();
}

/** Only whole-utterance matches count: "undo that and make it red" goes to the model. */
export function parseCommand(transcript: string): Command {
  const t = normalise(transcript);
  if (UNDO.has(t)) return 'undo';
  if (REDO.has(t)) return 'redo';
  return null;
}
