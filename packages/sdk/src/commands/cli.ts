import * as path from 'path';

/** Each command module runs when it is loaded and reads its own options from `process.argv`. */
const COMMANDS: Record<string, { description: string; execute: () => Promise<unknown> }> = {
  report: {
    description: 'Run the tests and generate a Cucumber style HTML report',
    execute: () => import('./gen-report')
  },
  doc: {
    description: 'Generate a Gherkin feature file from the tests',
    execute: () => import('./gen-doc')
  },
  test: {
    description: 'Generate the tests from a Gherkin feature file',
    execute: () => import('./gen-test')
  },
  comments: {
    description: 'Generate the step comments of the tests',
    execute: () => import('./gen-comments')
  }
};

function getUsage(): string {
  // The name of the `bin` entry, so that this file doesn't depend on how the command is called.
  const cliName = path.basename(process.argv[1], '.js');
  return [
    `Usage: ${cliName} <command> [option=value ...]`,
    '',
    'Commands:',
    ...Object.keys(COMMANDS).map((name) => `  ${name.padEnd(10)}${COMMANDS[name].description}`)
  ].join('\n');
}

const commandName: string | undefined = process.argv[2];

if (commandName && Object.keys(COMMANDS).includes(commandName)) {
  void COMMANDS[commandName].execute();
} else if (commandName === '--help' || commandName === '-h') {
  console.log(getUsage());
} else {
  console.error(commandName ? `Unknown command: ${commandName}\n` : 'No command specified.\n');
  console.error(getUsage());
  process.exitCode = 1;
}
