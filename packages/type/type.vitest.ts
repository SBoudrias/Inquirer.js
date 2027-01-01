import { test, expectTypeOf } from 'vitest';
import type {
  DistributiveMerge,
  PartialDeep,
  PositiveInteger,
  UnionToIntersection,
} from './src/index.ts';

test('DistributiveMerge', () => {
  expectTypeOf<
    DistributiveMerge<{ a: string; b: string }, { b: number }>
  >().toEqualTypeOf<{
    a: string;
    b: number;
  }>();
});

test('PartialDeep', () => {
  expectTypeOf<PartialDeep<{ a: string }>>().toEqualTypeOf<{
    a?: string | undefined;
  }>();
  expectTypeOf<PartialDeep<{ a: { b: string } }>>().toEqualTypeOf<{
    a?: { b?: string | undefined } | undefined;
  }>();
});

test('PositiveInteger', () => {
  expectTypeOf<PositiveInteger<7>>().toEqualTypeOf<7>();
  expectTypeOf<PositiveInteger<number>>().toEqualTypeOf<number>();
  expectTypeOf<PositiveInteger<0>>().toBeNever();
  expectTypeOf<PositiveInteger<-2>>().toBeNever();
  expectTypeOf<PositiveInteger<2.5>>().toBeNever();
  expectTypeOf<PositiveInteger<1e-7>>().toBeNever();
  expectTypeOf<PositiveInteger<5 | 10>>().toEqualTypeOf<5 | 10>();
  expectTypeOf<PositiveInteger<0 | 5>>().toEqualTypeOf<5>();
});

test('UnionToIntersection', () => {
  expectTypeOf<UnionToIntersection<{ x: string } | { y: number }>>().toEqualTypeOf<
    { x: string } & { y: number }
  >();
});
