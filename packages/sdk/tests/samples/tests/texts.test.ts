import { describe, test, expect } from '@jest/globals';

describe('texts', () => {
  test('special characters', () => {
    //@Given a (round) bracket, a [square] one and a {curly} one
    const one = 1;
    //@When 50% of $5 is N \/ 3 + 2 * x^2?
    const two = 2;
    //@And a path C:\temp or a/b
    expect(one).toBe(1);
    //@* a <tag> without examples
    expect(two).toBe(2);
    //@But "quotes" and 'quotes' stay
    expect(one).toBe(two);
  });

  test.each([
    { text: "it's", count: 4 },
    { text: 'a \\ b', count: 5 },
    { text: 'a\nb', count: 3 },
    { text: '"a \\| b"', count: 0 }
  ])('single quotes and backslashes', ({ text, count }) => {
    //@Given a text <text>
    expect(typeof text).toBe('string');
    //@Then it has <count> characters
    // The last example fails.
    expect(text).toHaveLength(count);
  });
});
