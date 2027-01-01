/* oxlint-disable @typescript-eslint/no-explicit-any */

type Key = string | number | symbol;

/**
 * Recursively expand intersections and mapped types for better IDE display,
 * while preserving functions, arrays, primitives, and types with a string
 * index signature (e.g. `Record<string, ...>`) as-is.
 *
 * The `& NonNullable<unknown>` intersection is what makes TypeScript resolve
 * the mapped type eagerly; `NonNullable<unknown>` is the `{}` it used to be.
 */
export type Prettify<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends ReadonlyArray<unknown>
    ? T
    : T extends string | number | boolean | symbol | bigint | null | undefined
      ? T
      : T extends object
        ? string extends keyof T
          ? T
          : { [K in keyof T]: Prettify<T[K]> } & NonNullable<unknown>
        : T;

/**
 * A deep partial where every optional key also accepts an explicit `undefined`
 * value. Keys set to `undefined` are how callers opt out of a default when
 * merging themes (`makeTheme` keeps the previous value for those keys).
 */
export type PartialDeep<T> = T extends object
  ? {
      [P in keyof T]?: PartialDeep<T[P]> | undefined;
    }
  : T;

// `F & NonNullable<unknown>` accepts any `F` while keeping the union members
// in autocompletion (`F` alone would absorb them).
export type LiteralUnion<T extends F, F = string> = T | (F & NonNullable<unknown>);
export type KeyUnion<T> = LiteralUnion<Extract<keyof T, string>>;

/**
 * `N` when it is a positive integer literal (`7`), `never` when it is a literal
 * zero, negative or fraction (`0`, `-2`, `2.5`). A non-literal `number` is kept
 * as is: its value is only known at runtime. A union keeps its valid members.
 */
export type PositiveInteger<N extends number> = number extends N
  ? N
  : N extends number
    ? `${N}` extends '0' | `-${string}` | `${string}.${string}` | `${string}e-${string}`
      ? never
      : N
    : never;

export type DistributiveMerge<A, B> = A extends any
  ? Prettify<Omit<A, keyof B> & B>
  : never;

export type UnionToIntersection<T> = (
  T extends any ? (input: T) => void : never
) extends (input: infer Intersection) => void
  ? Intersection
  : never;

/**
 * @hidden
 */
type __Pick<O extends object, K extends keyof O> = {
  [P in K]: O[P];
} & NonNullable<unknown>;

/**
 * @hidden
 */
export type _Pick<O extends object, K extends Key> = __Pick<O, keyof O & K>;

/**
 * Extract out of `O` the fields of key `K`
 * @param O to extract from
 * @param K to chose fields
 * @returns [[Object]]
 */
export type Pick<O extends object, K extends Key> = O extends unknown
  ? _Pick<O, K>
  : never;
