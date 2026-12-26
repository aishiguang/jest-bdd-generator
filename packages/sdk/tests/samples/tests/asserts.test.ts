import { describe, test, expect } from '@jest/globals';

describe('asserts', () => {
  test('written by jbgen doc', async () => {
    expect(1).toBe(1);
    await expect(Promise.resolve(1)).resolves.toBe(2);
  });
});
