import { describe, test, expect } from '@jest/globals';

describe('numbers', () => {
  test.each([{ a: 1 }, { a: -2 }, { a: 0.5 }, { a: 20 }])('numbers', ({ a }) => {
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  });

  test('the number 1', () => {
    //@Given a number 1
    expect(1).toBe(1);
  });
});
