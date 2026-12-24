/**
 * Pure, testable metadata & classification helpers for all food, water, medical & consumable items.
 * Shared across first-person viewmodel rigs, consume animations, HUD prompts, and ground loot.
 */

export type ConsumableVisualKey =
  | 'none'
  | 'apple_red'
  | 'apple_green'
  | 'apple_gold'
  | 'apple_spoiled'
  | 'huckleberries'
  | 'ration'
  | 'venison_stew'
  | 'cooked_meat'
  | 'roast_elk_steak'
  | 'bear_medallion'
  | 'smoked_rabbit'
  | 'raw_venison'
  | 'raw_poultry'
  | 'water_bottle'
  | 'murky_water'
  | 'herbal_tea'
  | 'electrolytes'
  | 'psilocybin_mushroom'
  | 'lions_mane_mushroom'
  | 'reishi_mushroom'
  | 'amanita_mushroom'
  | 'bandage'
  | 'splint'
  | 'ki_tablet'
  | 'painkillers'
  | 'cbd_oil'
  | 'rolled_joint'
  | 'charcoal'
  | 'antibiotics'
  | 'antiseptic'
  | 'suture_kit'
  | 'stim_injector'
  | 'dynamite'
  | 'frag_grenade';

export type ConsumableAnimKind =
  | 'none'
  | 'bite'
  | 'drink'
  | 'spoon'
  | 'wrap'
  | 'pill'
  | 'inject'
  | 'puff'
  | 'pour'
  | 'throw';

export interface ConsumableItemLike {
  effectKind?: string | null;
  foodItemKey?: string | null;
  name?: string | null;
  category?: string | null;
}

export const ALL_CONSUMABLE_KEYS: readonly ConsumableVisualKey[] = [
  'apple_red',
  'apple_green',
  'apple_gold',
  'apple_spoiled',
  'huckleberries',
  'ration',
  'venison_stew',
  'cooked_meat',
  'roast_elk_steak',
  'bear_medallion',
  'smoked_rabbit',
  'raw_venison',
  'raw_poultry',
  'water_bottle',
  'murky_water',
  'herbal_tea',
  'electrolytes',
  'psilocybin_mushroom',
  'lions_mane_mushroom',
  'reishi_mushroom',
  'amanita_mushroom',
  'bandage',
  'splint',
  'ki_tablet',
  'painkillers',
  'cbd_oil',
  'rolled_joint',
  'charcoal',
  'antibiotics',
  'antiseptic',
  'suture_kit',
  'stim_injector',
  'dynamite',
  'frag_grenade',
] as const;

const KNOWN_KEY_SET = new Set<string>(ALL_CONSUMABLE_KEYS);

export function resolveConsumableVisualKey(item: ConsumableItemLike | null | undefined): ConsumableVisualKey {
  if (!item) return 'none';
  const ek = (item.effectKind ?? '').toLowerCase().trim();
  const fk = (item.foodItemKey ?? '').toLowerCase().trim();
  if (ek && KNOWN_KEY_SET.has(ek)) return ek as ConsumableVisualKey;
  if (fk && KNOWN_KEY_SET.has(fk)) return fk as ConsumableVisualKey;

  const combined = `${ek} ${fk} ${(item.name ?? '').toLowerCase()}`;
  if (combined.includes('spoiled') && combined.includes('apple')) return 'apple_spoiled';
  if (combined.includes('green') && combined.includes('apple')) return 'apple_green';
  if (combined.includes('gold') && combined.includes('apple')) return 'apple_gold';
  if (combined.includes('apple')) return 'apple_red';
  if (combined.includes('huckle') || combined.includes('berry') || combined.includes('berries')) return 'huckleberries';
  if (combined.includes('psilocybin')) return 'psilocybin_mushroom';
  if (combined.includes('lion') && combined.includes('mane')) return 'lions_mane_mushroom';
  if (combined.includes('reishi')) return 'reishi_mushroom';
  if (combined.includes('amanita')) return 'amanita_mushroom';
  if (combined.includes('murky') || combined.includes('creek_water') || combined.includes('dirty water')) return 'murky_water';
  if (combined.includes('tea') || combined.includes('coffee') || combined.includes('broth')) return 'herbal_tea';
  if (combined.includes('electrolyte') || combined.includes('salt packet')) return 'electrolytes';
  if (combined.includes('water') || combined.includes('canteen') || combined.includes('bottle') || combined.includes('soda') || combined.includes('juice') || combined.includes('milk')) {
    return 'water_bottle';
  }
  if (combined.includes('venison_stew') || combined.includes('stew') || combined.includes('soup')) return 'venison_stew';
  if (combined.includes('ration') || combined.includes('beans') || combined.includes('corn') || combined.includes('can_')) return 'ration';
  if (combined.includes('elk') && combined.includes('steak')) return 'roast_elk_steak';
  if (combined.includes('bear') && combined.includes('medallion')) return 'bear_medallion';
  if (combined.includes('rabbit')) return 'smoked_rabbit';
  if (combined.includes('poultry') || combined.includes('bird')) return 'raw_poultry';
  if (combined.includes('raw') && combined.includes('venison')) return 'raw_venison';
  if (combined.includes('jerky') || combined.includes('cooked') || combined.includes('meat') || combined.includes('steak') || combined.includes('roast')) {
    return 'cooked_meat';
  }
  if (combined.includes('bandage') || combined.includes('gauze') || combined.includes('dressing')) return 'bandage';
  if (combined.includes('splint') || combined.includes('brace')) return 'splint';
  if (combined.includes('suture') || combined.includes('stitch')) return 'suture_kit';
  if (combined.includes('stim') || combined.includes('epinephrine') || combined.includes('injector') || combined.includes('syringe')) return 'stim_injector';
  if (combined.includes('antiseptic') || combined.includes('tincture') && !combined.includes('cbd')) return 'antiseptic';
  if (combined.includes('cbd')) return 'cbd_oil';
  if (combined.includes('joint') || combined.includes('smoke') || combined.includes('hemp roll')) return 'rolled_joint';
  if (combined.includes('charcoal')) return 'charcoal';
  if (combined.includes('antibiotic')) return 'antibiotics';
  if (combined.includes('ki_') || combined.includes('anti-rad') || combined.includes('iodide')) return 'ki_tablet';
  if (combined.includes('dynamite') || combined.includes('tnt')) return 'dynamite';
  if (combined.includes('frag_grenade') || combined.includes('grenade') || combined.includes('m67')) return 'frag_grenade';
  if (combined.includes('painkiller') || combined.includes('pill') || combined.includes('tablet') || combined.includes('analgesic')) return 'painkillers';
  if (item.category === 'food') return 'ration';
  if (item.category === 'medical') return 'bandage';
  return 'none';
}

export function getConsumableAnimKind(key: ConsumableVisualKey): ConsumableAnimKind {
  switch (key) {
    case 'none':
      return 'none';
    case 'water_bottle':
    case 'murky_water':
    case 'herbal_tea':
    case 'electrolytes':
      return 'drink';
    case 'ration':
    case 'venison_stew':
      return 'spoon';
    case 'bandage':
    case 'splint':
    case 'suture_kit':
      return 'wrap';
    case 'ki_tablet':
    case 'painkillers':
    case 'charcoal':
    case 'antibiotics':
    case 'cbd_oil':
      return 'pill';
    case 'stim_injector':
      return 'inject';
    case 'rolled_joint':
      return 'puff';
    case 'antiseptic':
      return 'pour';
    case 'dynamite':
    case 'frag_grenade':
      return 'throw';
    default:
      return 'bite';
  }
}

export function getConsumableActionVerb(key: ConsumableVisualKey): string {
  const anim = getConsumableAnimKind(key);
  switch (anim) {
    case 'drink': return 'DRINKING';
    case 'wrap': return key === 'splint' ? 'SPLINTING' : key === 'suture_kit' ? 'SUTURING' : 'BANDAGING';
    case 'pill': return key === 'cbd_oil' ? 'DOSING' : 'TAKING';
    case 'inject': return 'INJECTING';
    case 'puff': return 'SMOKING';
    case 'pour': return 'APPLYING';
    case 'throw': return key === 'dynamite' ? 'LIGHTING' : 'ARMING';
    case 'spoon': return 'EATING';
    case 'bite': return 'EATING';
    default: return 'USING';
  }
}

export function isEquippableMedicalItem(item: ConsumableItemLike | null | undefined): boolean {
  if (!item) return false;
  const ek = (item.effectKind ?? '').toLowerCase();
  if (!ek || ek === 'empty_can' || ek === 'empty_bottle' || ek === 'apple_spoiled') return false;
  return (
    ek === 'bandage' ||
    ek === 'splint' ||
    ek === 'ki_tablet' ||
    ek === 'painkillers' ||
    ek === 'cbd_oil' ||
    ek === 'rolled_joint' ||
    ek === 'reishi_mushroom' ||
    ek === 'charcoal' ||
    ek === 'antibiotics' ||
    ek === 'antiseptic' ||
    ek === 'electrolytes' ||
    ek === 'suture_kit' ||
    ek === 'stim_injector' ||
    ek === 'dynamite' ||
    ek === 'frag_grenade'
  );
}

export function getConsumableDurationSec(item: ConsumableItemLike | null | undefined): number {
  const key = resolveConsumableVisualKey(item);
  const anim = getConsumableAnimKind(key);
  switch (anim) {
    case 'throw': return key === 'dynamite' ? 0.42 : 0.36;
    case 'inject': return 0.9;
    case 'pill': return 1.15;
    case 'drink': return 1.35;
    case 'pour': return 1.3;
    case 'puff': return 1.65;
    case 'wrap': return key === 'suture_kit' ? 2.2 : key === 'splint' ? 1.95 : 1.5;
    case 'spoon': return 2.1;
    case 'bite': return 1.65;
    default: return 1.5;
  }
}
