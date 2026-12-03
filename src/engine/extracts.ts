/** Classes that mix extracts from a formula book instead of casting spells (APG Alchemist, ACG Investigator). */
export const extractClasses = ['alchemist', 'investigator'] as const;
export type ExtractClass = typeof extractClasses[number];
export const isExtractCaster = (classId: string | undefined): classId is ExtractClass =>
  (extractClasses as readonly string[]).includes(classId ?? '');

/** Extract classes to show a panel for: classes with levels plus any with stored extracts, Alchemist first. */
export function extractClassIds(classHistory: readonly { id: string }[], stored: Readonly<Record<string, unknown>> = {}): string[] {
  const ids = new Set([...classHistory.map(({ id }) => id), ...Object.keys(stored)].filter(isExtractCaster));
  return extractClasses.filter((id) => ids.has(id));
}
