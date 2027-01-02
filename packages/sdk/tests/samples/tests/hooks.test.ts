import { describe, test, expect, beforeEach } from '@jest/globals';

describe('hooks', () => {
  beforeEach(() => {
    throw new Error('no connection');
  });

  test('failing hook', () => {
    //@When it works
    expect(1).toBe(1);
  });
});
