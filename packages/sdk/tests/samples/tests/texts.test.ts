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
});
