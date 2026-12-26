import { describe, test, expect } from '@jest/globals';

describe('values', () => {
  test.each([
    { value: true, text: 'true' },
    { value: null, text: 'null' },
    { value: -1.5, text: '-1.5' },
    { value: "it's", text: "it's" },
    { value: 'say "hi"', text: 'hi' },
    { value: { n: 1 }, text: '[object Object]' },
    { value: [1, 2], text: '1,2' },
    { value: 'a', text: 'a' },
    { value: 'a | b', text: 'a | b' },
    { value: undefined, text: 'undefined' }
  ])('values', ({ value, text }) => {
    //@Given a value <value>
    const actual = String(value);

    //@Then its text is <text>
    expect(actual).toBe(text);
  });
});
