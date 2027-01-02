import { describe, test, expect } from '@jest/globals';

describe('cards', () => {
  test.each([
    { state: 'addressed', person: 'Bob' },
    { state: 'sent', person: 'Bob' },
    { state: 'sent', person: 'Eve' }
  ])('states', ({ state, person }) => {
    //@Given a card is <state> to <person>
    expect(state + person).not.toBe('sentBob');
  });

  test.each([{ person: 'Bob' }, { person: 'Eve' }])('address', ({ person }) => {
    //@Given a card is addressed to <person>
    expect(person).toBe('Bob');
  });
});
