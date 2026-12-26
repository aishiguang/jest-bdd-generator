import { describe, test, expect } from '@jest/globals';

describe('letters', () => {
  const addressed = 'somewhere';

  test.each([{ state: addressed }, { state: 'addressed' }, { state: addressed.length }])(
    'identifiers',
    ({ state }) => {
      //@Given a letter is <state>
      expect(state).not.toBe('addressed');

      //@Then a letter is addressed
      expect(addressed).toBeTruthy();
    }
  );
});
