import { describe, test, expect } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';

const WEBSITE = path.join(__dirname, '../../website');
const DOCS = path.join(WEBSITE, 'docs');

/** The pages by their address, which is the `slug`, or the folder and the `id`. */
function readPages(): Map<string, { id: string; content: string }> {
  const files = (fs.readdirSync(DOCS, { recursive: true }) as string[]).filter((file) =>
    /\.mdx?$/.test(file)
  );
  return new Map(
    files.map((file) => {
      const content = fs.readFileSync(path.join(DOCS, file)).toString();
      const folder = path.dirname(file).split(path.sep).join('/');
      const id = path.posix.join(folder, content.match(/^id: *(\S+)/m)![1]);
      const slug = content.match(/^slug: *(\S+)/m)?.[1];
      return [slug ?? `/${id}`, { id, content }] as const;
    })
  );
}

/** The points of the list under "Updating from 0.3", by the text at their start. */
function readPoints(markdown: string): string[] {
  const [, list] = markdown.split(/^# Updating from 0\.3$/m);
  return list
    .split(/^#+ /m)[0]
    .split('\n')
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).match(/^\*\*.*?\*\*|^[^,]+/)![0]);
}

describe('pages of the website', () => {
  test.each([
    { address: '/' },
    { address: '/introduction/why' },
    { address: '/generateTests' },
    { address: '/generateReports' },
    { address: '/testOracle' },
    { address: '/generateComments' },
    { address: '/generateGherkins' },
    { address: '/demos/fullImplement' },
    { address: '/demos/generateTests' },
    { address: '/demos/generateComments' },
    { address: '/demos/oracleNumber' },
    { address: '/demos/oracleIntl' }
  ])('links from before 1.0', ({ address }) => {
    //@Given a link to <address> from before 1.0
    expect(address).toMatch(/^\//);

    //@When looking for the page with this address
    const pages = readPages();

    //@Then the website still has it
    expect(Array.from(pages.keys())).toContain(address);
  });

  test('pages in the menu', () => {
    //@Given all pages of the website
    const ids = Array.from(readPages().values(), ({ id }) => id);

    //@When reading the menu
    const menu = fs.readFileSync(path.join(WEBSITE, 'sidebars.ts')).toString();

    //@Then it has every page once
    const counts = ids.map((id) => [id, menu.split(`'${id}'`).length - 1]);
    expect(counts).toEqual(ids.map((id) => [id, 1]));
  });

  test.each([
    { address: '/' },
    { address: '/introduction/firstTest' },
    { address: '/introduction/comparison' }
  ])('text in Examples needs quotes', ({ address }) => {
    //@Given the page <address>, where a reader sees Examples for the first time
    const content = readPages().get(address)?.content;

    //@When looking for a warning about quotes
    const warning = content?.match(/^:::warning .*needs quotes$.*?^:::$/ms)?.[0];

    //@Then the page has one, with a link to the rule
    expect(warning).toContain('(../exampleCells.md)');
  });

  test('notes about updating', () => {
    //@Given the notes about updating from 0.3 in the README of the package
    const readme = readPoints(fs.readFileSync(path.join(__dirname, '../README.md')).toString());
    expect(readme.length).toBeGreaterThan(5);

    //@When comparing them with the page about updating
    const page = readPoints(readPages().get('/updating')?.content ?? '# Updating from 0.3');

    //@Then both have the same points
    expect(page).toEqual(readme);
  });
});
