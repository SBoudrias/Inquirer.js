export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Canonical serialization used to compare two JSON values modulo ordering:
 * object keys are sorted, array elements are sorted, and keys with an
 * `undefined` value are treated as absent (matching how `JSON.stringify`
 * drops them). The generated files are then formatted by oxfmt, which
 * normalizes array order; ordering is therefore not setup drift.
 */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).toSorted().join(',')}]`;
  }
  if (isJsonObject(value)) {
    return `{${Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`)
      .toSorted()
      .join(',')}}`;
  }
  if (value === undefined) return 'undefined';
  return JSON.stringify(value);
}

function formatPath(propertyPath: string[]): string {
  let result = '';
  for (const key of propertyPath) {
    if (!/^[\w$]+$/.test(key)) {
      result += `[${JSON.stringify(key)}]`;
    } else {
      result += result === '' ? key : `.${key}`;
    }
  }
  return result === '' ? '<root>' : result;
}

/**
 * List the property paths where `current` and `updated` differ, ignoring
 * object key order and array element order.
 */
export function diffJsonPaths(
  current: unknown,
  updated: unknown,
  propertyPath: string[] = [],
): string[] {
  if (canonicalJson(current) === canonicalJson(updated)) return [];

  if (isJsonObject(current) && isJsonObject(updated)) {
    const paths: string[] = [];
    for (const key of new Set([...Object.keys(current), ...Object.keys(updated)])) {
      paths.push(...diffJsonPaths(current[key], updated[key], [...propertyPath, key]));
    }
    return paths;
  }

  return [formatPath(propertyPath)];
}
