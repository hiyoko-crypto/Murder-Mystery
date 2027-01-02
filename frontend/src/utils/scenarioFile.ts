// The id inside a scenario's JSON can differ from its file name, which is the id the case list goes by.
const FILE_ID: Record<string, string> = { sc_bletchley_001: 'The_Four_Pillars_of_Murder' }

/** The file name (without .json) of a scenario, given either id. Maps and baked briefings are keyed by it. */
export function scenarioFileId(scenarioId: string): string {
  return FILE_ID[scenarioId] ?? scenarioId
}
