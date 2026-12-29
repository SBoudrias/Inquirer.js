import { describe, expect, it } from 'vitest';
import { makeTheme } from './make-theme.ts';
import { defaultTheme } from './theme.ts';

// A theme read from a JSON file arrives with an own `__proto__` key: JSON.parse
// defines it as a data property instead of going through the accessor.
function parsedTheme(json: string): Record<string, unknown> {
  const value = JSON.parse(json) as unknown;
  if (typeof value !== 'object' || value === null) {
    throw new TypeError('expected a JSON object');
  }
  return { ...value };
}

describe('makeTheme()', () => {
  it('keeps an own __proto__ key from setting the theme prototype', () => {
    // Assigning that key would reach the Object.prototype setter and set the
    // merged theme's prototype, so keys the default theme does not define
    // would resolve to the payload.
    const theme = makeTheme(parsedTheme('{"__proto__":{"disabledError":"PWNED"}}'));

    expect(Object.getPrototypeOf(theme)).toBe(Object.prototype);
    expect('disabledError' in theme).toBe(false);
    expect(theme.prefix).toEqual(defaultTheme.prefix);
    // The key is copied the way object spread would: as an own data property.
    expect(Object.hasOwn(theme, '__proto__')).toBe(true);
  });

  it('defines an own __proto__ key without touching Object.prototype', () => {
    const theme = makeTheme(parsedTheme('{"__proto__":{"polluted":true}}'));

    expect(Object.hasOwn(theme, '__proto__')).toBe(true);
    expect('polluted' in {}).toBe(false);
  });
});
