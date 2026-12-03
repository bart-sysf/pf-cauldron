import type { FeatureView } from './features';

export interface ClassFeatureSource { classId: string; effects: string }
export interface ClassOrderEntry { id: string; name: string; level: number }

const IUD_SUMMARY = "You can't be flanked unless the attacker has at least four more Rogue or Ninja levels than your levels in classes that grant uncanny dodge.";
const uncannyDodge = ['barbarian-uncanny-dodge', 'rogue-uncanny-dodge', 'ninja-uncanny-dodge'];
const improvedUncannyDodge = ['barbarian-improved-uncanny-dodge', 'rogue-improved-uncanny-dodge', 'ninja-improved-uncanny-dodge'];
const insertedId = 'multiclass-improved-uncanny-dodge';

const plain = (view: FeatureView) => view.uses === undefined && view.dc === undefined && !view.state && !view.values.length && !view.adjustments.length;

/**
 * Applies the Core multiclass rules to the sorted feature list. The same feature from two classes shows once, and
 * uncanny dodge from two classes becomes improved uncanny dodge. Display only: stats and effects stay as they are.
 */
export function mergeClassFeatures(
  views: FeatureView[], sources: ReadonlyMap<string, ClassFeatureSource>, classBreakdown: readonly ClassOrderEntry[],
): FeatureView[] {
  const order = new Map(classBreakdown.map(({ id }, index) => [id, index]));
  const nameOf = (classId: string) => classBreakdown.find(({ id }) => id === classId)?.name ?? classId;
  const classNames = (classIds: Iterable<string>) => [...new Set(classIds)]
    .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)).map(nameOf).join(', ');
  const present = new Set(views.map(({ id }) => id));
  const udClasses = uncannyDodge.filter((id) => present.has(id)).map((id) => sources.get(id)!.classId);
  const needsInsert = udClasses.length >= 2 && !improvedUncannyDodge.some((id) => present.has(id));

  const kept = new Map<string, { view: FeatureView; classIds: string[] }>();
  const merged: { view: FeatureView; classIds: string[] }[] = [];
  for (const view of views) {
    const source = sources.get(view.id);
    const key = `${view.name.toLowerCase()}\n${source?.effects}`;
    const first = source && plain(view) ? kept.get(key) : undefined;
    if (first && !first.classIds.includes(source!.classId)) {
      first.classIds.push(source!.classId);
      continue;
    }
    const item = { view, classIds: source ? [source.classId] : [] };
    if (source && plain(view)) kept.set(key, item);
    merged.push(item);
  }

  const result = merged.map(({ view, classIds }) => classIds.length > 1
    ? { ...view, values: [...view.values, { label: 'Classes', text: classNames(classIds) }] } : view);
  if (needsInsert) {
    const at = result.findIndex(({ id }) => uncannyDodge.includes(id));
    result.splice(at + 1, 0, {
      id: insertedId, name: 'Improved uncanny dodge', group: result[at].group, type: 'Ex', adjustments: [],
      values: [{ label: 'Classes', text: classNames(udClasses) }], summary: IUD_SUMMARY,
    });
  }
  const udLevels = udClasses.reduce((sum, classId) => sum + (classBreakdown.find(({ id }) => id === classId)?.level ?? 0), 0);
  return result.map((view) => {
    if (view.id !== insertedId && !improvedUncannyDodge.includes(view.id)) return view;
    const own = classBreakdown.find(({ id }) => id === sources.get(view.id)?.classId)?.level ?? 0;
    return {
      ...view, summary: IUD_SUMMARY,
      values: [...view.values, { label: 'Flanked by', text: `Rogue or Ninja level ${4 + (udClasses.length ? udLevels : own)} or higher` }],
    };
  });
}
