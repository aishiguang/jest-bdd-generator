import { RegisterOptions, register as _register, TranspilerModule, CreateTranspilerOptions } from 'ts-node';
import { JestCucumberExecute } from './index';

// Register this file itself to be the *.ts transpiler
export function register(opts?: RegisterOptions): ReturnType<typeof _register> {
  const _opts = opts ?? {};
  _opts.transpileOnly = true;
  _opts.transpiler = __filename; //'./register';
  // Without it, *.test.tsx files are not registered.
  _opts.compilerOptions = { jsx: 'react', ..._opts.compilerOptions };
  return _register(_opts);
}

// The required function for being a code-transpiler, Node.js calls it.
export const create: TranspilerModule['create'] = (opt: CreateTranspilerOptions) => {
  // A transpiler keeps the steps that it finds, so each file needs a new one.
  return { transpile: (input, options) => new JestCucumberExecute().transpile(input, options) };
};

register();
