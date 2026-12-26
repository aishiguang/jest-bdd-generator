#!/usr/bin/env node
// Finds jest-bdd-generator and runs its command. All the features are in jest-bdd-generator.
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const { pathToFileURL } = require('url');

const PACKAGE_NAME = 'jest-bdd-generator';

/** What jest-bdd-generator offers before 1.0, where each command is a `bin` of its own. */
const COMMANDS = {
  report: {
    description: 'Run the tests and generate a Cucumber style HTML report',
    options: ['pathFeatureInput', 'pathTestsInput', 'pathOutput']
  },
  doc: {
    description: 'Generate a Gherkin feature file from the tests',
    options: ['pathTestsInput', 'pathOutput']
  },
  test: {
    description: 'Generate the tests from a Gherkin feature file',
    options: ['pathGherkinInput', 'pathTestsInput', 'pathOutput']
  },
  comments: {
    description: 'Generate the step comments of the tests',
    options: ['pathTestsInput', 'pathOutput']
  }
};

/** The folder and the package.json of the jest-bdd-generator that `file` would load. */
function findPackage(file) {
  // Look in the folders, because `require.resolve` refuses 0.3.1: it does not export its main file.
  for (const nodeModules of createRequire(file).resolve.paths(PACKAGE_NAME)) {
    const folder = path.join(nodeModules, PACKAGE_NAME);
    const packageFile = path.join(folder, 'package.json');
    if (fs.existsSync(packageFile)) {
      return { folder, packageJson: JSON.parse(fs.readFileSync(packageFile, 'utf8')) };
    }
  }
  return undefined;
}

/** Runs a `bin` of jest-bdd-generator in this process, as if it was called directly. */
function runBin({ folder, packageJson }, name, args) {
  const file = path.join(folder, packageJson.bin[name]);
  process.argv = [process.argv[0], file, ...args];
  return import(pathToFileURL(file).href);
}

function getUsage() {
  return [
    'Usage: jbgen <command> [option=value ...]',
    '',
    'Commands:',
    ...Object.keys(COMMANDS).map((name) => `  ${name.padEnd(10)}${COMMANDS[name].description}`),
    '',
    'Run jbgen <command> --help for the options of a command.',
    `jbgen is short for ${PACKAGE_NAME}.`
  ].join('\n');
}

function getCommandUsage(name) {
  return [
    `Usage: jbgen ${name} [option=value ...]`,
    '',
    COMMANDS[name].description,
    '',
    'Options:',
    ...COMMANDS[name].options.map((option) => `  ${option}=./path`),
    '',
    'Paths start with ./ or ../'
  ].join('\n');
}

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

async function main() {
  const args = process.argv.slice(2);
  // The one of the project wins over the one that came with jbgen.
  const found = findPackage(path.join(process.cwd(), 'package.json')) || findPackage(__filename);
  if (!found) {
    return fail(`Cannot find ${PACKAGE_NAME}. Install it with: npm install --save-dev ${PACKAGE_NAME}`);
  }

  const { version, bin = {} } = found.packageJson;
  if (bin.jbgen) {
    return runBin(found, 'jbgen', args);
  }

  const [command, ...options] = args;
  const isHelp = (arg) => arg === '--help' || arg === '-h';
  if (isHelp(command)) {
    return console.log(getUsage());
  }
  if (!Object.keys(COMMANDS).includes(command)) {
    return fail(`${command ? `Unknown command: ${command}` : 'No command specified.'}\n\n${getUsage()}`);
  }
  if (options.some(isHelp)) {
    return console.log(getCommandUsage(command));
  }
  if (!bin[`gen-${command}`]) {
    return fail(`${PACKAGE_NAME} ${version} has no gen-${command} command. Update it to use jbgen ${command}.`);
  }
  return runBin(found, `gen-${command}`, options);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
