import { describe, test, it, expect } from '@jest/globals';

describe('styles', () => {
  it.each([{ a: 1 }, { a: 2 }])('it', ({ a }) => {
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  });

  test.each<{ a: number }>([{ a: 1 }, { a: 2 }])('type', ({ a }) => {
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  });

  test.concurrent.each([{ a: 1 }, { a: 2 }])('concurrent', async ({ a }) => {
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  });

  it('function', async function () {
    //@Given a (round) thing
    expect(1).toBe(1);
  });

  describe('inner', () => {
    test('nested', () => {
      //@Given a [square] thing
      expect(1).toBe(1);
    });
  });

  test('in an if block', () => {
    //@Given a thing
    const thing = 1;
    if (thing) {
      //@Then it is checked
      expect(thing).toBe(1);
    }
  });

  test.skip('skipped', () => {
    //@Given a thing
    expect(1).toBe(1);
  });
});
