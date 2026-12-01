import type { Catalog, DomainSpellGrant, Subdomain } from '../catalog/types';

export const domainGrants = ['cleric-domain', 'druid-bond', 'inquisitor-domain'] as const;
export const subdomainRageId = 'domain-subdomain-rage';
export const subdomainRagePowerPrefix = 'subdomain-rage:';

export function subdomainKey(subdomain: Subdomain, parent: string) {
  return subdomain.parents.length > 1 ? `${subdomain.id}-${parent}` : subdomain.id;
}

type DomainCatalog = Pick<Catalog, 'subdomains' | 'spellGrants'>;

export function domainSpellGrants(catalog: DomainCatalog, key: string): Record<string, DomainSpellGrant[]> {
  for (const subdomain of catalog.subdomains) {
    const parent = subdomain.parents.find(({ domain }) => subdomainKey(subdomain, domain) === key);
    if (!parent) continue;
    return { ...coreDomainSpells(catalog, parent.domain), ...parent.spellOverrides };
  }
  return coreDomainSpells(catalog, key);
}

export function domainPick(id: string) {
  const grant = domainGrants.find((grant) => id.startsWith(`${grant}-`));
  if (!grant || id === 'druid-bond-companion') return;
  return { grant, key: id.slice(grant.length + 1) };
}

export function domainPowerLevels(catalog: Catalog, selected: ReadonlySet<string>, classes: ReadonlyMap<string, number>) {
  const levels = new Map<string, number>();
  const variants = new Map<string, { cleric: number; druid: number; inquisitor: number }>();
  for (const id of selected) {
    const pick = domainPick(id);
    if (!pick || !catalog.choiceOptions.some((option) => option.id === id && option.subdomain)) continue;
    const entry = variants.get(pick.key) ?? { cleric: 0, druid: 0, inquisitor: 0 };
    const owner = pick.grant === 'druid-bond' ? 'druid' : pick.grant === 'cleric-domain' ? 'cleric' : 'inquisitor';
    entry[owner] = classes.get(owner) ?? 0;
    variants.set(pick.key, entry);
  }
  if (!variants.size) return levels;
  const offer = (id: string, level: number) => levels.set(id, Math.max(level, levels.get(id) ?? 0));
  for (const subdomain of catalog.subdomains) {
    for (const parent of subdomain.parents) {
      const variant = variants.get(subdomainKey(subdomain, parent.domain));
      if (!variant) continue;
      const level = Math.max(variant.cleric + variant.inquisitor, variant.druid);
      for (const id of subdomain.powerIds) offer(id, level);
      for (const feature of catalog.features) {
        if (feature.source.kind !== 'option' || parent.replaceFeatureIds.includes(feature.id)) continue;
        if (subdomain.id === 'ice' && feature.id === 'domain-water-icicle') continue;
        if (variant.cleric + variant.inquisitor && feature.source.optionIds.includes(`cleric-domain-${parent.domain}`)) {
          offer(feature.id, variant.cleric + variant.inquisitor);
        }
        if (variant.druid && feature.source.optionIds.includes(`druid-bond-${parent.domain}`)) offer(feature.id, variant.druid);
      }
    }
  }
  const rageLevel = levels.get(subdomainRageId) ?? 0;
  if (rageLevel >= 12) for (const feature of catalog.features) {
    if (feature.source.kind === 'option' && feature.source.optionIds.some((id) => selected.has(subdomainRagePowerPrefix + id))) {
      offer(feature.id, Math.floor(rageLevel / 2));
    }
  }
  return levels;
}

function coreDomainSpells(catalog: DomainCatalog, key: string) {
  return Object.fromEntries(Object.entries(catalog.spellGrants.domains[key] ?? {}).map(([level, spellId]) => [level, [{ spellId }]]));
}
