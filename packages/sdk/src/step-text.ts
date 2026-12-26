/**
 * The text of a step without the backslashes that version 0.3 needed before a slash or a brace in a step comment.
 * `N \/ 3` and `N / 3` are the same step.
 */
export function normalizeStepText(text: string): string {
  return text.replace(/\\([/{}])/g, '$1');
}
