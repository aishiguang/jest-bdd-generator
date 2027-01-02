import { describe, test, expect } from '@jest/globals';

describe('tables', () => {
  test.each([{ a: 1 }, { a: 2 }, { a: 30 }])('several tables', ({ a }) => {
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  });
});
