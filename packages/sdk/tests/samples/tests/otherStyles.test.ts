import { describe, test, expect } from '@jest/globals';

describe('otherStyles', () => {
  test.each([
    { user: 1, age: 1 },
    { user: 1, age: 20 }
  ])('column that is not in a step', ({ user, age }) => {
    //@Given a user <user>
    expect(user * age).toBeLessThan(9);
  });

  const rows = [{ a: 1 }, { a: 2 }];
  test.each(rows)('variable', ({ a }) => {
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  });

  test.each([{ a: 1 }, { a: 2 }] as const)('as const', ({ a }) => {
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  });

  test.each([[1], [2]])('arrays', (a) => {
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  });

  test.each`
    a
    ${1}
    ${2}
  `('template', ({ a }) => {
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  });

  const otherRows = [{ a: 1 }, { a: 20 }];
  test.each(otherRows)('variable with a failure', ({ a }) => {
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  });

  test.each([{ a: 1 }, { a: 2 }])('title with $a', ({ a }) => {
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  });

  test.each([{ a: 1 }])('number with an exponent', ({ a }) => {
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  });

  test('step in a loop', () => {
    //@Given a thing
    for (const one of [1]) {
      //@Then it is in a loop
      expect(one).toBe(1);
    }
  });

  test('step in an else block', () => {
    //@Given a thing
    const one = 1;
    if (one > 1) {
      throw new Error();
    } else {
      //@Then it is in an else block
      expect(one).toBe(1);
    }
  });

  test('step in a try block', () => {
    try {
      //@Given a thing in a try block
      expect(1).toBe(1);
    } finally {
      // Nothing to clean up.
    }
  });

  test('step with a table', () => {
    //@Given a thing with a table
    expect(1).toBe(1);
  });

  test('step with a text block', () => {
    //@Given a thing with a text block
    expect(1).toBe(1);
  });
});
