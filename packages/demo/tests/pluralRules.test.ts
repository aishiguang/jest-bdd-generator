/**
 * @jest-environment jsdom
 */
import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals';
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';

const URL_PLURALS =
  'https://raw.githubusercontent.com/unicode-cldr/cldr-core/master/supplemental/plurals.json';
const plurals = {
  supplemental: {
    version: {},
    'plurals-type-cardinal': {
      en: {
        'pluralRule-count-one': 'i = 1 and v = 0 @integer 1',
        'pluralRule-count-other': ' @integer 0, 2~16'
      },
      ja: { 'pluralRule-count-other': ' @integer 0~15' }
    }
  }
};
const answer = (body: string, status = 200): any => ({
  ok: status < 400,
  status,
  text: async () => body,
  json: async () => JSON.parse(body)
});
const works = async (): Promise<any> => answer(JSON.stringify(plurals));
const failures: { [name: string]: (url: string, init?: any) => Promise<any> } = {
  'blocked network': async () => {
    throw new TypeError('Failed to fetch');
  },
  'missing file': async () => answer('404: Not Found', 404),
  'not JSON': async () => answer('<html></html>'),
  'other JSON': async () => answer('{"message":"moved"}'),
  'no answer': (url, init) =>
    new Promise((resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    })
};

describe('Plural rules demo', () => {
  let download: any;
  let root: HTMLElement;
  // The module is loaded again for each test, because loading it must not download anything.
  const load = (): React.FC => {
    let demo: any;
    jest.isolateModules(() => {
      jest.doMock('react', () => React);
      demo = require('../src/plural');
    });
    return demo.TestOraclePluralRule;
  };
  const open = async (wait = 0): Promise<void> => {
    const Demo = load();
    await act(async () => {
      ReactDOM.render(React.createElement(Demo), root);
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(wait);
    });
  };
  const alert = (): Element | null => root.querySelector('[role="alert"]');

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    download = jest.fn(works);
    (globalThis as any).fetch = download;
    root = document.body.appendChild(document.createElement('div'));
  });
  afterEach(() => {
    ReactDOM.unmountComponentAtNode(root);
    root.remove();
    window.location.hash = '';
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  test('loading the demo without opening it', () => {
    //@Given nothing has been downloaded
    expect(download).not.toHaveBeenCalled();

    //@When the page is rendered without a browser, as the website build does
    const Demo = load();
    (globalThis as any).TextEncoder ??= require('util').TextEncoder;
    const html = require('react-dom/server').renderToString(React.createElement(Demo));

    //@Then nothing is downloaded
    expect(download).not.toHaveBeenCalled();

    //@Then the page says that the plural rules are being downloaded
    expect(html).toContain('Downloading the plural rules');
  });

  test('opening the demo', async () => {
    //@Given the download works
    download.mockImplementation(works);

    //@When the demo opens in the browser
    await open();

    //@Then the latest plurals.json is downloaded once
    expect(download).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[0][0]).toBe(URL_PLURALS);

    //@Then the table shows the languages of the file
    expect(alert()).toBeNull();
    expect(root.textContent).toContain('ja');
  });

  test.each([
    { failure: 'blocked network', reason: 'Failed to fetch' },
    { failure: 'missing file', reason: '404' },
    { failure: 'not JSON', reason: 'not the expected JSON' },
    { failure: 'other JSON', reason: 'not the expected JSON' },
    { failure: 'no answer', reason: 'no answer after 15 seconds' }
  ])('the download fails', async ({ failure, reason }) => {
    //@Given the download fails with <failure>
    download.mockImplementation(failures[failure]);

    //@When the demo opens in the browser
    await open(15000);

    //@Then the visitor is alerted that the plural rules could not be downloaded
    expect(alert()?.textContent).toContain('The plural rules could not be downloaded');

    //@Then the alert gives the reason <reason>
    expect(alert()?.textContent).toContain(reason);

    //@Then the alert links to plurals.json
    expect(alert()?.querySelector('a')?.getAttribute('href')).toBe(URL_PLURALS);
  });

  test('trying again after a failed download', async () => {
    //@Given the download failed
    download.mockImplementation(failures['blocked network']);
    await open();
    expect(alert()).not.toBeNull();

    //@When the visitor clicks "Try again" and the download works
    download.mockImplementation(works);
    await act(async () => {
      alert()!.querySelector('button')!.click();
    });

    //@Then the alert is gone
    expect(alert()).toBeNull();

    //@Then the table shows the languages of the file
    expect(root.textContent).toContain('ja');
  });
});
