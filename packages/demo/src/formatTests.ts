import * as estree from 'prettier/plugins/estree';
import * as typescript from 'prettier/plugins/typescript';
import * as prettier from 'prettier/standalone';

/** Formats the tests of the TestGeneration page in the same way as the `jbgen` commands. */
export function formatTests(code: string, options: { parser: 'typescript'; filepath: string }) {
  return prettier.format(code, { ...options, plugins: [estree, typescript] });
}
