import * as path from 'path';
import * as fs from 'fs';
import type { IMatchedTests } from '../path-rules';

/** The tests files of the features in the current run. Cucumber loads each tests file by itself, so they are shared here. */
let current: { distances: Map<string, Map<string, number>>; others: Set<string> } | undefined;

let testsFiles: string[] = [];

/** A scenario of the feature files, or one of its examples, with the texts of its steps. */
export interface IFeatureScenario {
  name: string;
  /** The title without the values of the example. */
  outlineTitle: string;
  steps: string[];
}

let featureScenarios: IFeatureScenario[] = [];

/** The scenarios of the current run. */
export function getFeatureScenarios(): IFeatureScenario[] {
  return featureScenarios;
}

export function setFeatureScenarios(scenarios: IFeatureScenario[]): void {
  featureScenarios = scenarios;
}

/** The tests files of the current run. */
export function getTestsFiles(): string[] {
  return testsFiles;
}

export function setTestsFiles(files: string[]): void {
  testsFiles = files;
}

/** Node.js loads a file by its real path. */
export function getRealPath(file: string): string {
  const fullPath = path.resolve(file);
  return fs.existsSync(fullPath) ? fs.realpathSync(fullPath) : fullPath;
}

export function setMatchedTests({ testsOfFeatures, others }: IMatchedTests): void {
  const distances = new Map<string, Map<string, number>>();
  testsOfFeatures.forEach((matches, feature) =>
    distances.set(
      getRealPath(feature),
      new Map(matches.map((match) => [getRealPath(match.path), match.distance]))
    )
  );
  current = { distances, others: new Set(others.map(getRealPath)) };
}

/**
 * How well the name of a tests file fits a feature, from 0 to 1. It is 0 when the tests belong to another feature, and
 * the lowest one above it when they belong to no feature.
 */
export function getNameScore(featureFile: string, testsFile: string): number {
  if (!current) {
    return 1;
  }
  const tests = getRealPath(testsFile);
  const distance = current.distances.get(getRealPath(featureFile))?.get(tests);
  if (distance !== undefined) {
    return 1 / (1 + distance);
  }
  return current.others.has(tests) ? Number.EPSILON : 0;
}

/** The tests file and the line of the code of each failed step, by the ID of the test step of Cucumber. */
const codeLocations = new Map<string, { file: string; line: number }>();

/** The code of the failed steps of the current run. */
export function getCodeLocations(): Map<string, { file: string; line: number }> {
  return codeLocations;
}
