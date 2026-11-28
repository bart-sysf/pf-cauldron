import type { Catalog, Service } from '../catalog/types';
import type { Inventory } from './character';
import { payExpense, priceRangeProblem, type Ids, type Outcome } from './inventory';
import { componentNeeds } from './spell-components';
import { minCasterLevel } from './spell-items';

export interface ServicePayment {
  serviceId: string;
  units: number;
  price?: number;
  spell?: { spellId: string; casterLevel: number };
}

export function spellcastingQuote(catalog: Catalog, spellId: string, casterLevel?: number) {
  const spell = catalog.spells.find(({ id }) => id === spellId);
  if (!spell) return undefined;
  const lists = Object.entries(spell.levels);
  const level = Math.min(...lists.map(([, level]) => level));
  const basis = lists.flatMap(([classId, spellLevel]) => {
    if (spellLevel !== level) return [];
    const minCl = minCasterLevel(catalog, classId, level);
    return minCl === undefined ? [] : [{ classId, minCl }];
  }).sort((a, b) => a.minCl - b.minCl)[0];
  if (!basis) return undefined;
  const { classId, minCl } = basis;
  const cl = casterLevel ?? minCl;
  if (!Number.isInteger(cl) || cl < minCl || cl > 20) return undefined;

  let cp = Math.floor((level === 0 ? 0.5 : level) * cl * 1000);
  for (const need of componentNeeds(catalog, spellId, classId).needs) {
    if (need.kind === 'divine-focus') continue;
    const item = catalog.items.find(({ id }) => id === need.itemIds[0]);
    const cost = (item?.price ?? 0) * need.quantity;
    cp += need.kind === 'focus' ? Math.floor(cost / 10) : cost;
  }
  return { level, minCl, casterLevel: cl, cp, classId };
}

function serviceUnit(per: Service['per'], units: number): string {
  const unit = per ?? 'time';
  return units === 1 ? unit : `${unit}s`;
}

export function payService(inventory: Inventory, catalog: Catalog, payment: ServicePayment, ids: Ids): Outcome {
  const service = catalog.services.find(({ id }) => id === payment.serviceId);
  if (!service) return { ok: false, message: 'That service is not in the catalog.' };
  const { units } = payment;
  if (!Number.isSafeInteger(units) || units < 1) return { ok: false, message: 'Enter a quantity of at least 1.' };

  let unit = service.price;
  let label = `Paid for ${service.name}`;
  if (service.spellcasting) {
    const selection = payment.spell;
    const spell = selection && catalog.spells.find(({ id }) => id === selection.spellId);
    const basis = spell && spellcastingQuote(catalog, spell.id);
    if (!spell || !basis || !selection) return { ok: false, message: 'Choose a spell.' };
    const quote = spellcastingQuote(catalog, spell.id, selection.casterLevel);
    if (!quote) return { ok: false, message: `Choose a caster level from ${basis.minCl} to 20.` };
    unit = quote.cp;
    const name = spell.name.charAt(0) + spell.name.slice(1).toLowerCase();
    label += `: ${name} (CL ${quote.casterLevel})`;
  } else if (service.priceRange) {
    unit = payment.price ?? service.priceRange.min;
    const problem = priceRangeProblem(unit, service.priceRange);
    if (problem) return { ok: false, message: problem };
  }

  if (units > 1 || service.per) label += ` × ${units} ${serviceUnit(service.per, units)}`;
  return payExpense(inventory, unit * units, { id: ids.id, at: ids.at, kind: 'service', label });
}
