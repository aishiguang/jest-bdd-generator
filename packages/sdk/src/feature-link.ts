/**
 * The end of a test title that points to its scenario, i.e. ` (docs/features/math.feature:3)`. When a test fails in the
 * output of Jest, it shows which scenario to read, also without `jbgen report`. The web UI reads this file too, so it
 * uses no module of Node.js.
 */
// A folder of the path can have brackets of its own, such as `docs/features/v2 (beta)/math.feature`.
const FEATURE_LINK = / \((?:[^()]|\([^()]*\))*\.feature:\d+\)$/;

/** The title of a new test: the name of the scenario, and the feature file and line when they are known. */
export function addFeatureLink(name: string, featurePath: string | undefined, line: number): string {
  return featurePath ? `${name} (${featurePath}:${line})` : name;
}

/** Whether a title ends with the feature file and the line of its scenario. */
export function hasFeatureLink(title: string): boolean {
  return FEATURE_LINK.test(title);
}

/** The name of the scenario in a test title. Titles of earlier versions have no feature file, and stay as they are. */
export function removeFeatureLink(title: string): string {
  return title.replace(FEATURE_LINK, '');
}
