/* oxlint-disable @typescript-eslint/no-explicit-any */
import type {
  checkbox,
  confirm,
  editor,
  expand,
  input,
  number,
  password,
  rawlist,
  search,
  select,
} from '@inquirer/prompts';
import type { Context, DistributiveMerge, PartialDeep, Prettify } from '@inquirer/type';
import type { Theme } from '@inquirer/core';
import type { Observable } from './utils/observable.ts';

export type Answers<Key extends string = string> = Record<Key, any>;

export type NoInfer<T> = [T][T extends any ? 0 : never];

type UnionToIntersection<U> = (U extends unknown ? (arg: U) => void : never) extends (
  arg: infer I,
) => void
  ? I
  : never;

type EmptyRecord = Record<string, never>;

type DotPathRecord<
  Path extends string,
  Value,
> = Path extends `${infer Head}.${infer Rest}`
  ? Head extends ''
    ? EmptyRecord
    : { [K in Head]: DotPathRecord<Rest, Value> }
  : Path extends ''
    ? EmptyRecord
    : { [K in Path]: Value };

export type NormalizeAnswers<A extends Answers> = string extends keyof A
  ? A
  : Extract<keyof A, string> extends never
    ? EmptyRecord
    : Prettify<
        UnionToIntersection<
          {
            [Key in Extract<keyof A, string>]: DotPathRecord<
              Key,
              [A[Key]] extends [never] ? any : A[Key]
            >;
          }[Extract<keyof A, string>]
        >
      >;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

type WidenAnswerLiterals<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : T extends bigint
        ? bigint
        : T extends symbol
          ? symbol
          : T extends ReadonlyArray<infer U>
            ? ReadonlyArray<WidenAnswerLiterals<U>>
            : T extends Array<infer U>
              ? Array<WidenAnswerLiterals<U>>
              : T extends Record<string, unknown>
                ? {
                    [K in keyof Mutable<T>]: Mutable<T>[K] extends infer V
                      ? V extends undefined
                        ? never
                        : WidenAnswerLiterals<V>
                      : never;
                  }
                : T;

type ChildPaths<Paths, Key> = Paths extends `${Key & string}.${infer Rest}`
  ? Rest
  : never;

// Only dotted questions add fields to a prefilled object. At a leaf, keep
// the prefilled type even when the answer itself is an object.
type MergeAnswerValue<Base, Override, Paths> = [Paths] extends [never]
  ? Override
  : Override extends ReadonlyArray<unknown>
    ? Override
    : Override extends object
      ? MergeAnswerObjects<Base, Override, Paths>
      : Override;

type MergeAnswerObjects<Base, Override, Paths> = Prettify<
  Omit<Base, keyof Override> & {
    [K in keyof Override]: K extends keyof Base
      ? MergeAnswerValue<Base[K], Override[K], ChildPaths<Paths, K>>
      : Override[K];
  }
>;

export type AsyncGetterFunction<T, A extends Answers> = (
  this: {
    async: () => (
      ...args: [error: null | undefined, value: T] | [error: Error, value: undefined]
    ) => void;
  },
  answers: NoInfer<Partial<A>>,
) => void | T | Promise<T>;

type MaybeAsyncValue<T, A extends Answers> = T | AsyncGetterFunction<T, A>;

/**
 * Allows to inject a custom question type into inquirer module.
 *
 * @example
 * ```ts
 * declare module 'inquirer' {
 *   interface QuestionMap {
 *     custom: { message: string };
 *   }
 * }
 * ```
 *
 * Globally defined question types are not correct.
 */
export interface QuestionMap {
  // Dummy key to avoid empty object type
  __dummy: { message: string };
}

type KeyValueOrAsyncGetterFunction<T, k extends string, A extends Answers> =
  T extends Record<string, any> ? MaybeAsyncValue<T[k], A> : never;

export type WhenResult =
  | boolean
  | {
      readonly ask: boolean;
      readonly display?: boolean | undefined;
    };

// inquirer calls `validate` with the answers so far as a second argument:
// prepareQuestion swaps in a wrapper that passes its own answers.
type ValidateWithAnswers<Q, A extends Answers> = Q extends { validate?: infer Validate }
  ? NonNullable<Validate> extends (value: infer Value) => infer Result
    ? Omit<Q, 'validate'> & {
        // Mapping over `Pick` keeps the prompt's `?` and `readonly` modifiers, so a
        // required `validate` stays required; an explicit `undefined` is kept too.
        [K in keyof Pick<Q, 'validate'>]:
          | ((value: Value, answers: NoInfer<Partial<A>>) => Result)
          | Extract<Validate, undefined>;
      }
    : Q
  : Q;

export type Question<A extends Answers = Answers, Type extends string = string> = {
  type?: Type | undefined;
  name: string;
  message: MaybeAsyncValue<string, A>;
  default?: any;
  choices?: any;
  validate?:
    | ((
        value: any,
        answers: NoInfer<Partial<A>>,
      ) => boolean | string | Promise<boolean | string>)
    | undefined;
  filter?: ((answer: any, answers: NoInfer<Partial<A>>) => any) | undefined;
  transformer?: ((value: any, options: { isFinal: boolean }) => string) | undefined;
  askAnswered?: boolean | undefined;
  when?: MaybeAsyncValue<WhenResult, A> | undefined;
  theme?: (PartialDeep<Theme> & Record<string, unknown>) | undefined;
};

type QuestionWithGetters<
  Type extends string,
  Q extends Record<string, any>,
  A extends Answers,
> = DistributiveMerge<
  ValidateWithAnswers<Q, A>,
  {
    type: Type;
    askAnswered?: boolean;
    when?: MaybeAsyncValue<WhenResult, A>;
    filter?(input: any, answers: NoInfer<Partial<A>>): any;
    message: KeyValueOrAsyncGetterFunction<Q, 'message', A>;
    default?: KeyValueOrAsyncGetterFunction<Q, 'default', A>;
    choices?: KeyValueOrAsyncGetterFunction<Q, 'choices', A>;
  }
>;

export type UnnamedDistinctQuestion<A extends Answers = object> =
  | QuestionWithGetters<
      'checkbox',
      Parameters<typeof checkbox>[0] & { default: unknown[] },
      A
    >
  | QuestionWithGetters<'confirm', Parameters<typeof confirm>[0], A>
  | QuestionWithGetters<'editor', Parameters<typeof editor>[0], A>
  | QuestionWithGetters<'expand', Parameters<typeof expand>[0], A>
  | QuestionWithGetters<'input', Parameters<typeof input>[0], A>
  | QuestionWithGetters<'number', Parameters<typeof number>[0], A>
  | QuestionWithGetters<'password', Parameters<typeof password>[0], A>
  | QuestionWithGetters<'rawlist', Parameters<typeof rawlist>[0], A>
  | QuestionWithGetters<'search', Parameters<typeof search>[0], A>
  | QuestionWithGetters<'select', Parameters<typeof select>[0], A>;

export type CustomQuestion<
  A extends Answers,
  Q extends Record<string, Record<string, any>>,
> = {
  [key in Extract<keyof Q, string>]: Readonly<QuestionWithGetters<key, Q[key], A>>;
}[Extract<keyof Q, string>];

export type PromptModuleSpecificQuestion<
  A extends Answers,
  Prompts extends Record<string, Record<string, any>> = never,
> = UnnamedDistinctQuestion<A> | CustomQuestion<A, Prompts>;

export type PromptModuleNamedQuestion<
  A extends Answers,
  Prompts extends Record<string, Record<string, any>> = never,
  Flat extends Answers = A,
> = PromptModuleSpecificQuestion<A, Prompts> & {
  name: Extract<keyof Flat, string>;
};

export type DistinctQuestion<A extends Answers = Answers> = PromptModuleNamedQuestion<A>;

export type PromptSession<
  A extends Answers = Answers,
  Q extends Question<A> = Question<A>,
> = readonly Q[] | Record<string, Omit<Q, 'name'>> | Observable<Q> | Q;

export type QuestionSequence<Q> = Q | readonly Q[] | Observable<Q>;

export type MergedAnswers<
  A extends Answers,
  Prefilled extends Answers,
> = MergeAnswerObjects<NormalizeAnswers<A>, WidenAnswerLiterals<Prefilled>, keyof A>;

export type QuestionDictionary<A extends Answers, Q> = {
  [name in keyof A]: Q;
};

export type DictionaryAnswers<
  A extends Answers,
  Prefilled extends Answers,
> = MergeAnswerObjects<
  NormalizeAnswers<Answers<Extract<keyof A, string>>>,
  WidenAnswerLiterals<Prefilled>,
  keyof A
>;

export type PromptModulePublicQuestion<A extends Answers, Flat extends Answers = A> = {
  type?:
    | 'input'
    | 'confirm'
    | 'editor'
    | 'password'
    | 'number'
    | 'rawlist'
    | 'expand'
    | 'checkbox'
    | 'search'
    | 'select';
  name: Extract<keyof Flat, string>;
  message: MaybeAsyncValue<string, A>;
  default?: unknown;
  choices?: unknown;
  filter?: (input: any, answers: NoInfer<Partial<A>>) => any;
  askAnswered?: boolean;
  when?: MaybeAsyncValue<WhenResult, A>;
  theme?: PartialDeep<Theme> & Record<string, unknown>;
} & Record<string, unknown>;

export type StreamOptions = Prettify<Context & { skipTTYChecks?: boolean }>;
