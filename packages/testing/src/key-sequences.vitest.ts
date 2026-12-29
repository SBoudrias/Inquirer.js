import { describe, expect, it } from 'vitest';
import { keypressSequence } from './key-sequences.ts';

describe('keypressSequence()', () => {
  it('returns the byte sequence of a named key', () => {
    expect(keypressSequence('up')).toBe('\u001b[A');
    expect(keypressSequence('enter')).toBe('\r');
    expect(keypressSequence('space')).toBe(' ');
  });

  it('returns null for a name inherited from Object.prototype', () => {
    // The name comes from the test API, so `constructor` and friends must not
    // resolve the Object.prototype member as if it were a key sequence.
    for (const name of [
      'constructor',
      'toString',
      'valueOf',
      'hasOwnProperty',
      '__proto__',
    ]) {
      expect(keypressSequence(name)).toBeNull();
    }
  });

  it('still treats a lone character as its own encoding', () => {
    expect(keypressSequence('a')).toBe('a');
    expect(keypressSequence('é')).toBe('é');
  });
});
