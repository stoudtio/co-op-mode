import { describe, expect, it } from 'vitest';
import { parseCommand } from '../src/commands.ts';

describe('voice commands', () => {
  it.each([
    ['undo that', 'undo'],
    ['Undo that!', 'undo'],
    ['um, undo that please', 'undo'],
    ['go back', 'undo'],
    ['Okay go back.', 'undo'],
    ['redo', 'redo'],
    ['put it back', 'redo'],
  ])('%s → %s', (said, cmd) => expect(parseCommand(said)).toBe(cmd));

  it.each(['undo that and make it red', 'go back to the start of the level', 'make Axel jump higher', ''])(
    '%s goes to the agent',
    (said) => expect(parseCommand(said)).toBeNull(),
  );
});
