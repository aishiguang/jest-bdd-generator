import type { GherkinDocument, Pickle, Scenario } from '@cucumber/messages';

/** Where a scenario comes from in the feature file. */
export interface IOutline {
  /** The title without the values of the example, i.e. `add <a>` for the scenario `add 1`. */
  title: string;
  /** All the cells of the example, also of the columns that no step has. */
  cells: Record<string, string>;
}

export function getOutline({ feature }: GherkinDocument, pickle: Pickle): IOutline {
  const scenarios = (feature?.children ?? [])
    .flatMap(({ scenario, rule }) => [scenario, ...(rule?.children ?? []).map((child) => child.scenario)])
    .filter((scenario): scenario is Scenario => scenario !== undefined);
  const scenario = scenarios.find(({ id }) => pickle.astNodeIds.includes(id));
  const cells: Record<string, string> = {};
  scenario?.examples.forEach(({ tableHeader, tableBody }) => {
    const row = tableBody.find(({ id }) => pickle.astNodeIds.includes(id));
    row?.cells.forEach(({ value }, i) => {
      cells[tableHeader?.cells[i].value ?? ''] = value;
    });
  });
  return { title: scenario?.name ?? pickle.name, cells };
}
