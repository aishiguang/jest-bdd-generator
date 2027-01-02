import { describe, test, expect } from '@jest/globals';

describe('steps', () => {
  test('first step fails', () => {
    //@Given a background
    const one = 1;
    //@When it fails
    expect(one).toBe(2);
    //@Then the rest is skipped
    expect(one).toBe(1);
  });

  test('last step fails', () => {
    //@Given a background
    const one = 1;
    //@When it works
    expect(one).toBe(1);
    //@Then it fails
    expect(one).toBe(2);
  });

  test('repeated steps', () => {
    //@Given a background
    const one = 1;
    //@When it works
    expect(one).toBe(1);
    //@When it works
    expect(one).toBe(2);
    //@Then it fails
    expect(one).toBe(3);
  });

  test('no code after the last step', () => {
    //@Given a background
    expect(1).toBe(1);
    //@Then it works
  });

  test('unfinished', () => {
    //@Given a background
    expect(1).toBe(1);
    //@When it works
    expect(1).toBe(1);
    //@Then nobody knows
    return 'pending' as unknown as void;
  });

  test('unfinished without any code', () => {
    //@Given a background
    //@When it works
  });

  test('in a rule', () => {
    //@Given a background
    expect(1).toBe(1);
    //@When it works
    expect(1).toBe(1);
  });
});
