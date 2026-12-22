/**
 * Frontier Town Reputation & Challenging Shopkeeper Barter System
 *
 * - Reputation (0..100+) is earned by completing town NPC quests (+25) and trading (+4).
 * - Tier thresholds: Stranger (0), Known (25), Trusted (50), Honored (75).
 * - High-power gear, automatic rifles & tactical equipment are locked until Trusted/Honored reputation.
 * - Barter costs are steep at Stranger tier and gradually discount up to 35% at high reputation.
 */

import { getBarterModifiers } from './progression';

export type CoreFactionMerchantKey =
  | 'ironward_compact'
  | 'basin_directorate'
  | 'ashroad_freeholders';

export type PouchCurrencyKey =
  | 'wood'
  | 'lumber'
  | 'stone'
  | 'iron'
  | 'lead'
  | 'brass'
  | 'cloth'
  | 'hemp'
  | 'yarrowHerbs'
  | 'berries'
  | 'rawVenison'
  | 'hide'
  | 'sticks'
  | 'cookedMeat'
  | 'copper'
  | 'silver'
  | 'gold'
  | 'sulfur'
  | 'mushrooms'
  | 'coyotePelt'
  | 'bearPelt'
  | 'bearClaw'
  | 'dollars';

export const CURRENCY_LABELS: Record<PouchCurrencyKey, string> = {
  wood: 'Wood',
  lumber: 'Lumber',
  stone: 'Stone',
  iron: 'Iron',
  lead: 'Lead',
  brass: 'Brass',
  cloth: 'Cloth',
  hemp: 'Hemp',
  yarrowHerbs: 'Yarrow',
  berries: 'Berries',
  rawVenison: 'Venison',
  hide: 'Hide',
  sticks: 'Sticks',
  cookedMeat: 'Cooked Meat',
  copper: 'Copper',
  silver: 'Silver',
  gold: 'Gold',
  sulfur: 'Sulfur',
  mushrooms: 'Mushrooms',
  coyotePelt: 'Coyote Pelt',
  bearPelt: 'Bear Pelt',
  bearClaw: 'Bear Claws',
  dollars: 'Frontier $',
};

export const HIRE_SURVIVOR_FEE = 65;

export function canHireSurvivor(pouchDollars: number | undefined, fee = HIRE_SURVIVOR_FEE): boolean {
  return (pouchDollars ?? 0) >= fee;
}

export interface ShopCostEntry {
  key: PouchCurrencyKey;
  amount: number;
}

export interface ShopOffer {
  id: string;
  npcId: string;
  label: string;
  summary: string;
  minRep: number;
  baseCosts: ShopCostEntry[];
  rewardKind: 'medical' | 'weapon' | 'ammo' | 'gear' | 'resource';
  rewardCode: string;
  rewardQty: number;
  /** Optional medical/ammo/resource subtype */
  medKind?: 'bandage' | 'painkillers' | 'cbd_oil' | 'ki_tablet' | 'antiseptic';
  ammoKind?: 'rifle3006' | 'pistol9mm' | 'shotgun12ga' | 'arrows' | 'carbine300blk';
  resourceKind?: PouchCurrencyKey;
  /** One-time purchase cap? (for unique firearms/gear) */
  unique?: boolean;
}

export interface ResolvedShopOfferView {
  id: string;
  label: string;
  summary: string;
  minRep: number;
  unlocked: boolean;
  canAfford: boolean;
  costs: Array<{ key: PouchCurrencyKey; label: string; required: number; have: number }>;
  rewardSummary: string;
}

export function getReputationTier(rep: number): { label: string; discountPct: number; color: string } {
  if (rep >= 75) return { label: 'Honored', discountPct: 35, color: '#6fd488' };
  if (rep >= 50) return { label: 'Trusted', discountPct: 22, color: '#8cc4e8' };
  if (rep >= 25) return { label: 'Known', discountPct: 10, color: '#e6be6a' };
  return { label: 'Outsider', discountPct: 0, color: '#a0a8b0' };
}

export function getEffectiveCost(
  baseAmount: number,
  rep: number,
  charismaLevel = 0,
  persuasionLevel = 0,
): number {
  const { discountPct: repDisc } = getReputationTier(rep);
  const { discountPct: skillDisc } = getBarterModifiers(charismaLevel, persuasionLevel);
  const totalDisc = Math.min(55, repDisc + skillDisc);
  return Math.max(1, Math.round(baseAmount * (1 - totalDisc / 100)));
}

export const SHOP_OFFERS: readonly ShopOffer[] = [
  // --- Marge: General Store (Supplies, Survival & Pack Upgrades) ---
  {
    id: 'marge_bandage_pack',
    npcId: 'npc_marge',
    label: 'Field Bandages (×2)',
    summary: 'Clean sterile dressings traded for frontier cloth & fiber.',
    minRep: 0,
    baseCosts: [
      { key: 'cloth', amount: 8 },
      { key: 'sticks', amount: 12 },
    ],
    rewardKind: 'medical',
    rewardCode: 'bandage',
    medKind: 'bandage',
    rewardQty: 2,
  },
  {
    id: 'marge_cash_bandages',
    npcId: 'npc_marge',
    label: 'Cash: Field Bandages (×3)',
    summary: 'Buy sterile bandages directly with Frontier Dollars.',
    minRep: 0,
    baseCosts: [{ key: 'dollars', amount: 24 }],
    rewardKind: 'medical',
    rewardCode: 'bandage',
    medKind: 'bandage',
    rewardQty: 3,
  },
  {
    id: 'marge_cash_ammo_9mm',
    npcId: 'npc_marge',
    label: 'Cash: 9mm Box (×20)',
    summary: 'Trade Frontier Dollars for boxed 9mm sidearm rounds.',
    minRep: 0,
    baseCosts: [{ key: 'dollars', amount: 35 }],
    rewardKind: 'ammo',
    rewardCode: 'pistol9mm',
    ammoKind: 'pistol9mm',
    rewardQty: 20,
  },
  {
    id: 'marge_arrows',
    npcId: 'npc_marge',
    label: 'Fletched Hunting Arrows (×10)',
    summary: 'Straightened pine arrows balanced for hunting deer or raiders.',
    minRep: 0,
    baseCosts: [
      { key: 'sticks', amount: 18 },
      { key: 'stone', amount: 12 },
    ],
    rewardKind: 'ammo',
    rewardCode: 'arrows',
    ammoKind: 'arrows',
    rewardQty: 10,
  },
  {
    id: 'marge_rucksack',
    npcId: 'npc_marge',
    label: 'Canvas Hemp Rucksack',
    summary: 'Heavy stitched expedition pack (+storage slots).',
    minRep: 25,
    baseCosts: [
      { key: 'hemp', amount: 14 },
      { key: 'hide', amount: 8 },
      { key: 'cloth', amount: 10 },
    ],
    rewardKind: 'gear',
    rewardCode: 'hemp_rucksack',
    rewardQty: 1,
  },
  {
    id: 'marge_tactical_pack',
    npcId: 'npc_marge',
    label: 'Surplus Trail Pack (Large)',
    summary: 'High-capacity canvas rucksack held back for trusted locals.',
    minRep: 60,
    baseCosts: [
      { key: 'hide', amount: 18 },
      { key: 'silver', amount: 4 },
      { key: 'iron', amount: 12 },
    ],
    rewardKind: 'gear',
    rewardCode: 'alpine_pack',
    rewardQty: 1,
  },
  {
    id: 'marge_trade_coyote_pelt',
    npcId: 'npc_marge',
    label: 'Trade Coyote Pelt → Silver (×2)',
    summary: 'Sell cured Prairie Coyote pelts for frontier silver bullion.',
    minRep: 0,
    baseCosts: [{ key: 'coyotePelt', amount: 1 }],
    rewardKind: 'resource',
    rewardCode: 'silver',
    resourceKind: 'silver',
    rewardQty: 2,
  },
  {
    id: 'marge_trade_bear_pelt',
    npcId: 'npc_marge',
    label: 'Trade Black Bear Pelt → Gold (×2)',
    summary: 'Rare Black Bear hides fetch top coin from the general store.',
    minRep: 0,
    baseCosts: [{ key: 'bearPelt', amount: 1 }],
    rewardKind: 'resource',
    rewardCode: 'gold',
    resourceKind: 'gold',
    rewardQty: 2,
  },
  {
    id: 'marge_coyote_med_trade',
    npcId: 'npc_marge',
    label: 'Coyote Pelt → Field Bandages (×3)',
    summary: 'Swap a Prairie Coyote pelt straight for fresh sterile dressings.',
    minRep: 0,
    baseCosts: [{ key: 'coyotePelt', amount: 1 }],
    rewardKind: 'medical',
    rewardCode: 'bandage',
    medKind: 'bandage',
    rewardQty: 3,
  },

  // --- Carol: Clinic Medic (Meds & Radiation Treatment) ---
  {
    id: 'carol_painkillers',
    npcId: 'npc_carol',
    label: 'Willow Painkillers (×2)',
    summary: 'Eases shock, trauma tremor & broken-limb limp.',
    minRep: 0,
    baseCosts: [
      { key: 'yarrowHerbs', amount: 8 },
      { key: 'mushrooms', amount: 4 },
    ],
    rewardKind: 'medical',
    rewardCode: 'painkillers',
    medKind: 'painkillers',
    rewardQty: 2,
  },
  {
    id: 'carol_cbd',
    npcId: 'npc_carol',
    label: 'CBD Tincture Oil (×2)',
    summary: 'Steadies aim sway and heals chronic exhaustion.',
    minRep: 25,
    baseCosts: [
      { key: 'hemp', amount: 12 },
      { key: 'yarrowHerbs', amount: 6 },
    ],
    rewardKind: 'medical',
    rewardCode: 'cbd_oil',
    medKind: 'cbd_oil',
    rewardQty: 2,
  },
  {
    id: 'carol_ki_tablets',
    npcId: 'npc_carol',
    label: 'Potassium Iodide Tabs (×3)',
    summary: 'Rare pre-collapse anti-radiation tablets for reactor zones.',
    minRep: 50,
    baseCosts: [
      { key: 'hemp', amount: 14 },
      { key: 'silver', amount: 5 },
      { key: 'cookedMeat', amount: 8 },
    ],
    rewardKind: 'medical',
    rewardCode: 'ki_tablet',
    medKind: 'ki_tablet',
    rewardQty: 3,
  },

  // --- Dale: Gunsmith & Outfitter (Ammo & Reputation-Gated Firearms!) ---
  {
    id: 'dale_9mm_box',
    npcId: 'npc_dale',
    label: '9mm FMJ Box (×16)',
    summary: 'Hand-loaded pistol brass. Bring lead, brass & hide.',
    minRep: 0,
    baseCosts: [
      { key: 'brass', amount: 10 },
      { key: 'lead', amount: 10 },
    ],
    rewardKind: 'ammo',
    rewardCode: 'pistol9mm',
    ammoKind: 'pistol9mm',
    rewardQty: 16,
  },
  {
    id: 'dale_12ga_shells',
    npcId: 'npc_dale',
    label: '12ga Buckshot Shells (×8)',
    summary: 'Heavy brass-base buckshot loads for close horde defense.',
    minRep: 15,
    baseCosts: [
      { key: 'brass', amount: 12 },
      { key: 'lead', amount: 14 },
      { key: 'sulfur', amount: 6 },
    ],
    rewardKind: 'ammo',
    rewardCode: 'shotgun12ga',
    ammoKind: 'shotgun12ga',
    rewardQty: 8,
  },
  {
    id: 'dale_3006_box',
    npcId: 'npc_dale',
    label: '.30-06 Rifle Rounds (×12)',
    summary: 'High-velocity hunting cartridges milled from salvage.',
    minRep: 25,
    baseCosts: [
      { key: 'brass', amount: 18 },
      { key: 'lead', amount: 18 },
      { key: 'sulfur', amount: 10 },
    ],
    rewardKind: 'ammo',
    rewardCode: 'rifle3006',
    ammoKind: 'rifle3006',
    rewardQty: 12,
  },
  {
    id: 'dale_pistol_9mm',
    npcId: 'npc_dale',
    label: 'Marshal 9mm Service Pistol',
    summary: 'Reliable semi-auto sidearm. Steep price until trusted.',
    minRep: 25,
    baseCosts: [
      { key: 'iron', amount: 24 },
      { key: 'brass', amount: 16 },
      { key: 'hide', amount: 10 },
    ],
    rewardKind: 'weapon',
    rewardCode: 'wpn_9mm_pistol',
    rewardQty: 1,
    unique: true,
  },
  {
    id: 'dale_mp5',
    npcId: 'npc_dale',
    label: 'Bunker 9mm SMG',
    summary: 'Pre-collapse tactical submachine gun. Trusted standing required.',
    minRep: 50,
    baseCosts: [
      { key: 'iron', amount: 40 },
      { key: 'brass', amount: 28 },
      { key: 'silver', amount: 8 },
    ],
    rewardKind: 'weapon',
    rewardCode: 'wpn_mp5_smg',
    rewardQty: 1,
    unique: true,
  },
  {
    id: 'dale_akm',
    npcId: 'npc_dale',
    label: 'Redrock 7.62mm Rifle',
    summary: 'Heavy military rifle locked away for Honored defenders only.',
    minRep: 75,
    baseCosts: [
      { key: 'iron', amount: 55 },
      { key: 'brass', amount: 36 },
      { key: 'gold', amount: 6 },
      { key: 'silver', amount: 12 },
    ],
    rewardKind: 'weapon',
    rewardCode: 'wpn_akm_762',
    rewardQty: 1,
    unique: true,
  },

  // --- Tessa: Blacksmith & Salvager (Armor & High-Tier Gear) ---
  {
    id: 'tessa_sheriff_vest',
    npcId: 'npc_tessa',
    label: 'Patrol Kevlar Vest',
    summary: 'Reinforced ballistic vest salvaged from deputy lockers.',
    minRep: 50,
    baseCosts: [
      { key: 'iron', amount: 34 },
      { key: 'cloth', amount: 22 },
      { key: 'hide', amount: 16 },
    ],
    rewardKind: 'gear',
    rewardCode: 'sheriff_kevlar',
    rewardQty: 1,
  },
  {
    id: 'tessa_machete',
    npcId: 'npc_tessa',
    label: 'Forged Steel Machete',
    summary: 'Hardened brush blade forged over coal embers.',
    minRep: 15,
    baseCosts: [
      { key: 'iron', amount: 18 },
      { key: 'wood', amount: 10 },
      { key: 'hide', amount: 6 },
    ],
    rewardKind: 'weapon',
    rewardCode: 'wpn_machete',
    rewardQty: 1,
  },
  {
    id: 'dale_bear_claw_ammo',
    npcId: 'npc_dale',
    label: 'Bear Claws → .30-06 Ammo (×10)',
    summary: 'Trade trophy Black Bear claws for heavy hunting rifle cartridges.',
    minRep: 0,
    baseCosts: [{ key: 'bearClaw', amount: 1 }],
    rewardKind: 'ammo',
    rewardCode: 'rifle3006',
    ammoKind: 'rifle3006',
    rewardQty: 10,
  },
  {
    id: 'dale_coyote_pelt_shells',
    npcId: 'npc_dale',
    label: 'Coyote Pelt → 9mm Rounds (×12)',
    summary: 'Swap clean Coyote pelts for hand-loaded sidearm brass.',
    minRep: 0,
    baseCosts: [{ key: 'coyotePelt', amount: 1 }],
    rewardKind: 'ammo',
    rewardCode: 'pistol9mm',
    ammoKind: 'pistol9mm',
    rewardQty: 12,
  },
  {
    id: 'tessa_bear_pelt_vest',
    npcId: 'npc_tessa',
    label: 'Bear Pelt → Patrol Kevlar Vest',
    summary: 'Trade a prized Black Bear pelt and claws for heavy ballistic protection.',
    minRep: 20,
    baseCosts: [
      { key: 'bearPelt', amount: 1 },
      { key: 'bearClaw', amount: 2 },
    ],
    rewardKind: 'gear',
    rewardCode: 'sheriff_kevlar',
    rewardQty: 1,
  },
  {
    id: 'tessa_bear_claw_iron',
    npcId: 'npc_tessa',
    label: 'Bear Claws → Salvaged Iron (×8)',
    summary: 'Sell Black Bear claws to Tessa for salvaged forging iron.',
    minRep: 0,
    baseCosts: [{ key: 'bearClaw', amount: 1 }],
    rewardKind: 'resource',
    rewardCode: 'iron',
    resourceKind: 'iron',
    rewardQty: 8,
  },
];

export function isShopkeeperNpc(npcId: string): boolean {
  return SHOP_OFFERS.some((o) => o.npcId === npcId);
}

/** Faction-specific merchant inventories stocked at settlements & compounds */
export const FACTION_MERCHANT_OFFERS: Record<CoreFactionMerchantKey, readonly ShopOffer[]> = {
  ironward_compact: [
    {
      id: 'iw_civic_rations_meds',
      npcId: 'faction_ironward_compact',
      label: 'Compact Trauma Bundle (×3 Bandage)',
      summary: 'Town infirmary stock kept for reliable locals and road guards.',
      minRep: 0,
      baseCosts: [{ key: 'dollars', amount: 22 }],
      rewardKind: 'medical',
      rewardCode: 'bandage',
      medKind: 'bandage',
      rewardQty: 3,
    },
    {
      id: 'iw_civic_9mm',
      npcId: 'faction_ironward_compact',
      label: 'Watch Issue 9mm Box (×24)',
      summary: 'Clean factory-reloaded patrol ammunition from the town vault.',
      minRep: 15,
      baseCosts: [{ key: 'dollars', amount: 34 }],
      rewardKind: 'ammo',
      rewardCode: 'pistol9mm',
      ammoKind: 'pistol9mm',
      rewardQty: 24,
    },
    {
      id: 'iw_civic_deputy_p17',
      npcId: 'faction_ironward_compact',
      label: 'Deputy P17 9mm Sidearm',
      summary: 'Issued patrol pistol sold only to residents in good standing.',
      minRep: 35,
      baseCosts: [
        { key: 'dollars', amount: 110 },
        { key: 'iron', amount: 12 },
      ],
      rewardKind: 'weapon',
      rewardCode: 'wpn_deputy_p17_9mm_std',
      rewardQty: 1,
      unique: true,
    },
  ],
  basin_directorate: [
    {
      id: 'bd_redoubt_12ga',
      npcId: 'faction_basin_directorate',
      label: 'Checkpoint 12ga Buck (×12)',
      summary: 'Heavy brass shells allocated by the Redoubt quartermaster.',
      minRep: 10,
      baseCosts: [
        { key: 'dollars', amount: 42 },
        { key: 'brass', amount: 8 },
      ],
      rewardKind: 'ammo',
      rewardCode: 'shotgun12ga',
      ammoKind: 'shotgun12ga',
      rewardQty: 12,
    },
    {
      id: 'bd_redoubt_3006',
      npcId: 'faction_basin_directorate',
      label: 'Directorate .308/.30-06 Crate (×18)',
      summary: 'Matched long-gun cartridges reserved for bonded contractors.',
      minRep: 35,
      baseCosts: [
        { key: 'dollars', amount: 68 },
        { key: 'lead', amount: 12 },
      ],
      rewardKind: 'ammo',
      rewardCode: 'rifle3006',
      ammoKind: 'rifle3006',
      rewardQty: 18,
    },
    {
      id: 'bd_redoubt_armor',
      npcId: 'faction_basin_directorate',
      label: 'Redoubt Ballistic Carrier',
      summary: 'Surplus checkpoint armor cleared by the HQ officer.',
      minRep: 55,
      baseCosts: [
        { key: 'dollars', amount: 160 },
        { key: 'iron', amount: 28 },
      ],
      rewardKind: 'gear',
      rewardCode: 'sheriff_kevlar',
      rewardQty: 1,
    },
  ],
  ashroad_freeholders: [
    {
      id: 'af_salvage_pipe_shotgun',
      npcId: 'faction_ashroad_freeholders',
      label: 'Scrap 12ga Pipe Shotgun',
      summary: 'Workshop breech-loader welded from boiler tube and oak stock.',
      minRep: 0,
      baseCosts: [
        { key: 'iron', amount: 14 },
        { key: 'wood', amount: 10 },
        { key: 'dollars', amount: 28 },
      ],
      rewardKind: 'weapon',
      rewardCode: 'wpn_pipe_shotgun',
      rewardQty: 1,
      unique: true,
    },
    {
      id: 'af_salvage_brass_swap',
      npcId: 'faction_ashroad_freeholders',
      label: 'Scavenged Brass Lot (×14)',
      summary: 'Pulled highway casings traded cheap by Ashroad salvagers.',
      minRep: 0,
      baseCosts: [{ key: 'iron', amount: 8 }],
      rewardKind: 'resource',
      rewardCode: 'brass',
      resourceKind: 'brass',
      rewardQty: 14,
    },
    {
      id: 'af_salvage_pipe_smg',
      npcId: 'faction_ashroad_freeholders',
      label: 'Scrap 9mm Pipe SMG',
      summary: 'Open-bolt workshop carbine traded to trusted caravan hands.',
      minRep: 30,
      baseCosts: [
        { key: 'iron', amount: 22 },
        { key: 'brass', amount: 16 },
        { key: 'dollars', amount: 55 },
      ],
      rewardKind: 'weapon',
      rewardCode: 'wpn_pipe_smg',
      rewardQty: 1,
      unique: true,
    },
  ],
};

export function getShopOffersForNpc(
  npcId: string,
  rep: number,
  pouch: Record<string, number | undefined>,
  charismaLevel = 0,
  persuasionLevel = 0,
): ResolvedShopOfferView[] {
  const factionPool = npcId.startsWith('faction_')
    ? (FACTION_MERCHANT_OFFERS[npcId.slice(8) as CoreFactionMerchantKey] ?? [])
    : [];
  const source = factionPool.length > 0 ? factionPool : SHOP_OFFERS.filter((o) => o.npcId === npcId);
  return source.map((offer) => {
    const costs = offer.baseCosts.map((c) => {
      const req = getEffectiveCost(c.amount, rep, charismaLevel, persuasionLevel);
      const have = pouch[c.key] ?? 0;
      return { key: c.key, label: CURRENCY_LABELS[c.key], required: req, have };
    });
    const unlocked = rep >= offer.minRep;
    const canAfford = unlocked && costs.every((c) => c.have >= c.required);
    return {
      id: offer.id,
      label: offer.label,
      summary: offer.summary,
      minRep: offer.minRep,
      unlocked,
      canAfford,
      costs,
      rewardSummary: `${offer.rewardQty > 1 ? `×${offer.rewardQty} ` : ''}${offer.label}`,
    };
  });
}

export function findShopOfferById(offerId: string): ShopOffer | undefined {
  const base = SHOP_OFFERS.find((o) => o.id === offerId);
  if (base) return base;
  for (const list of Object.values(FACTION_MERCHANT_OFFERS)) {
    const hit = list.find((o) => o.id === offerId);
    if (hit) return hit;
  }
  return undefined;
}
