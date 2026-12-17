import type { Item } from '../catalog/types';
import { criticalText } from './equipment';

const capital = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}`;
const penalty = (value: number) => value < 0 ? `${value}` : `-${value}`;

/** The base statistics a shop row shows, so a chain shirt and chainmail can be compared: "Light armor · +4 AC · …". */
export function shopSpecs(item: Item, size: 'small' | 'medium'): string {
  if (item.type === 'weapon') {
    const damage = item.damage && `${item.damage[size]}${item.secondDamage ? `/${item.secondDamage[size]}` : ''} ${item.damageType}`;
    return [
      `${capital(item.proficiency)} ${item.category}`,
      damage,
      item.critical ? criticalText(item) : '',
      item.range ? `${item.range} ft` : '',
      item.special.join(', '),
    ].filter(Boolean).join(' · ');
  }
  if (item.type === 'armor' || item.type === 'shield') {
    const speed = item.type === 'armor' && (item.speed === 'half' ? 'Half speed'
      : item.category === 'light' ? '' : 'Speed 20 ft (15 ft)');
    return [
      item.type === 'armor' ? `${capital(item.category)} armor` : 'Shield',
      `+${item.bonus} AC`,
      item.maxDex === undefined ? '' : `Max Dex +${item.maxDex}`,
      item.checkPenalty ? `Check penalty ${penalty(item.checkPenalty)}` : '',
      item.spellFailure ? `Spell failure ${item.spellFailure}%` : '',
      speed,
      item.type === 'shield' && item.attackPenalty ? `${item.attackPenalty} attack` : '',
    ].filter(Boolean).join(' · ');
  }
  return '';
}
