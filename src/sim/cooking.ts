/**
 * DayZ-Depth × Unturned-Clarity Food, Cookware & Cooking Station Simulation
 *
 * Features:
 * - Physical cookware items: Cast-Iron Skillet, Camping Cooking Pot, Tin-Can Boiler, Trail Canteen
 * - Live station heat model (campfire / wood-fired stove / cooking bench) with fuel timer,
 *   lit/extinguished state, temperature ramp (°C), boil progress, sizzle/steam flags
 * - Food states: raw -> warm -> seared -> cooked -> crispy -> burnt (plus spoilage: fresh -> stale -> spoiled)
 * - Safety & nutrition: raw meat causes food poisoning/salmonella, unboiled water risks parasites,
 *   adding animal fat creates crispy bonus (+calories & warmth), salt preserves freshness longer,
 *   hot meals grant warmth & stamina regeneration buff!
 * - Pure deterministic simulation reusable by client, server (MP sync), and unit tests.
 */

export type CookwareId = 'cooking_pot' | 'frying_pan' | 'tin_can_pot' | 'canteen';

export type FoodDoneness = 'raw' | 'warm' | 'seared' | 'cooked' | 'crispy' | 'burnt';
export type FoodFreshness = 'fresh' | 'stale' | 'spoiled';
export type CookStationKind = 'campfire' | 'stove' | 'cooking';

export interface CookwareDef {
  id: CookwareId;
  name: string;
  shortTag: string;
  weightKg: number;
  maxSlots: number;
  cookSpeedMult: number;
  canBoilWater: boolean;
  canSearWithFat: boolean;
  burnGraceSec: number; // extra time before burnt compared to bare stick
  colorHex: string;
  accentHex: string;
  description: string;
}

export const COOKWARE_REGISTRY: Record<CookwareId, CookwareDef> = {
  cooking_pot: {
    id: 'cooking_pot',
    name: 'Enamel Camping Cooking Pot',
    shortTag: 'POT',
    weightKg: 1.1,
    maxSlots: 4,
    cookSpeedMult: 1.25,
    canBoilWater: true,
    canSearWithFat: true,
    burnGraceSec: 18,
    colorHex: '#354856',
    accentHex: '#c8d2d8',
    description: 'Boils dirty creek water safe, simmers venison stew, and holds 4 food slots.',
  },
  frying_pan: {
    id: 'frying_pan',
    name: 'Cast-Iron Frying Pan',
    shortTag: 'PAN',
    weightKg: 1.65,
    maxSlots: 3,
    cookSpeedMult: 1.48,
    canBoilWater: false,
    canSearWithFat: true,
    burnGraceSec: 12,
    colorHex: '#25272a',
    accentHex: '#595f66',
    description: 'Heavy Frontier skillet — fast searing with fat for crispy high-calorie steaks.',
  },
  tin_can_pot: {
    id: 'tin_can_pot',
    name: 'Salvaged Tin-Can Boiler',
    shortTag: 'TIN',
    weightKg: 0.25,
    maxSlots: 2,
    cookSpeedMult: 0.92,
    canBoilWater: true,
    canSearWithFat: false,
    burnGraceSec: 5,
    colorHex: '#8d969c',
    accentHex: '#d48c46',
    description: 'Improvised wire-bail tin can; boils 1–2 portions of creek water or rations.',
  },
  canteen: {
    id: 'canteen',
    name: 'Insulated Frontier Canteen',
    shortTag: 'CTN',
    weightKg: 0.42,
    maxSlots: 0,
    cookSpeedMult: 1.0,
    canBoilWater: false,
    canSearWithFat: false,
    burnGraceSec: 0,
    colorHex: '#4f634c',
    accentHex: '#a4a99d',
    description: 'Refillable steel field canteen — boil murky water at a fire before drinking.',
  },
};

export interface FoodCookProfile {
  key: string;
  label: string;
  baseCalories: number;
  baseHydration: number;
  baseHp: number;
  cookTimeSec: number; // time to reach 'cooked' at 180°C
  rawPoisonChance: number;
  canBoilInstead?: boolean;
  cookedOutputKey?: string;
  isDrink?: boolean;
  spoilHours: number;
}

export const FOOD_COOK_PROFILES: Record<string, FoodCookProfile> = {
  raw_venison: {
    key: 'raw_venison',
    label: 'Venison Steak',
    baseCalories: 520,
    baseHydration: 8,
    baseHp: 12,
    cookTimeSec: 18,
    rawPoisonChance: 0.72,
    cookedOutputKey: 'cooked_meat',
    spoilHours: 24,
  },
  raw_poultry: {
    key: 'raw_poultry',
    label: 'Wild Fowl Cut',
    baseCalories: 380,
    baseHydration: 6,
    baseHp: 10,
    cookTimeSec: 15,
    rawPoisonChance: 0.85,
    cookedOutputKey: 'cooked_meat',
    spoilHours: 18,
  },
  raw_mushrooms: {
    key: 'raw_mushrooms',
    label: 'Meadow Caps',
    baseCalories: 160,
    baseHydration: 12,
    baseHp: 8,
    cookTimeSec: 10,
    rawPoisonChance: 0.14,
    spoilHours: 36,
  },
  lions_mane: {
    key: 'lions_mane',
    label: "Lion's Mane Mushroom",
    baseCalories: 190,
    baseHydration: 10,
    baseHp: 14,
    cookTimeSec: 9,
    rawPoisonChance: 0,
    spoilHours: 48,
  },
  reishi: {
    key: 'reishi',
    label: 'Reishi Shelf Fungus',
    baseCalories: 95,
    baseHydration: 8,
    baseHp: 22,
    cookTimeSec: 14,
    rawPoisonChance: 0.04,
    spoilHours: 96,
  },
  amanita: {
    key: 'amanita',
    label: 'Amanita Fly Agaric',
    baseCalories: 110,
    baseHydration: 6,
    baseHp: -14,
    cookTimeSec: 12,
    rawPoisonChance: 0.88,
    spoilHours: 48,
  },
  huckleberries: {
    key: 'huckleberries',
    label: 'Huckleberries',
    baseCalories: 140,
    baseHydration: 16,
    baseHp: 6,
    cookTimeSec: 9,
    rawPoisonChance: 0,
    spoilHours: 48,
  },
  ration_can: {
    key: 'ration_can',
    label: 'Canned Chili / Beans',
    baseCalories: 460,
    baseHydration: 18,
    baseHp: 10,
    cookTimeSec: 11,
    rawPoisonChance: 0,
    spoilHours: 9999,
  },
  murky_water: {
    key: 'murky_water',
    label: 'Creek Water',
    baseCalories: 0,
    baseHydration: 38,
    baseHp: 0,
    cookTimeSec: 14,
    rawPoisonChance: 0.62,
    canBoilInstead: true,
    isDrink: true,
    spoilHours: 9999,
  },
  cooked_meat: {
    key: 'cooked_meat',
    label: 'Seared Meat',
    baseCalories: 610,
    baseHydration: 8,
    baseHp: 22,
    cookTimeSec: 14,
    rawPoisonChance: 0,
    spoilHours: 72,
  },
  roast_elk_steak: {
    key: 'roast_elk_steak',
    label: 'Roast Elk Steak',
    baseCalories: 740,
    baseHydration: 10,
    baseHp: 34,
    cookTimeSec: 16,
    rawPoisonChance: 0,
    spoilHours: 96,
  },
  bear_medallion: {
    key: 'bear_medallion',
    label: 'Glazed Bear Medallion',
    baseCalories: 860,
    baseHydration: 8,
    baseHp: 42,
    cookTimeSec: 18,
    rawPoisonChance: 0,
    spoilHours: 96,
  },
  smoked_rabbit: {
    key: 'smoked_rabbit',
    label: 'Smoked Trail Rabbit',
    baseCalories: 490,
    baseHydration: 12,
    baseHp: 26,
    cookTimeSec: 13,
    rawPoisonChance: 0,
    spoilHours: 84,
  },
  venison_stew: {
    key: 'venison_stew',
    label: 'Hearty Venison Stew',
    baseCalories: 680,
    baseHydration: 42,
    baseHp: 38,
    cookTimeSec: 20,
    rawPoisonChance: 0,
    spoilHours: 64,
  },
};

export interface CookingSlotState {
  id: string;
  itemKey: string; // key into FOOD_COOK_PROFILES
  label: string;
  quantity: number;
  doneness: FoodDoneness;
  freshness: FoodFreshness;
  progress: number; // 0..1.5 (0.0=raw, 0.25=warm, 0.52=seared, 0.78=cooked, 1.0=crispy, >=1.28=burnt)
  tempC: number;
  purified: boolean;
  salted: boolean;
  fatAdded: boolean;
  smoked: boolean;
  ageHours: number;
}

export interface CookingStationState {
  stationKey: string; // e.g., `${vx},${vy},${vz}`
  kind: CookStationKind;
  lit: boolean;
  fuelSec: number; // remaining fuel burn seconds
  maxFuelSec: number;
  fireTempC: number; // ambient ~20°C up to ~280°C (campfire ~220°C, stove ~265°C)
  cookwareId: CookwareId | null;
  waterLevel01: number; // 0..1 for boiling/simmering in a pot/tin
  waterBoiled: boolean;
  slots: Array<CookingSlotState | null>;
  sizzling: boolean;
  steaming: boolean;
  burning: boolean;
  smokeLevel01: number;
}

export function createCookingStation(
  stationKey: string,
  kind: CookStationKind,
  lit = true,
  fuelSec = 240,
): CookingStationState {
  const maxFuelSec = kind === 'stove' ? 900 : kind === 'cooking' ? 600 : 480;
  const slotCount = kind === 'stove' ? 6 : 4;
  return {
    stationKey,
    kind,
    lit: lit && fuelSec > 0,
    fuelSec: Math.max(0, Math.min(maxFuelSec, fuelSec)),
    maxFuelSec,
    fireTempC: lit && fuelSec > 0 ? 95 : 22,
    cookwareId: kind === 'cooking' ? 'frying_pan' : null,
    waterLevel01: 0,
    waterBoiled: false,
    slots: Array.from({ length: slotCount }, () => null),
    sizzling: false,
    steaming: false,
    burning: false,
    smokeLevel01: 0,
  };
}

export function donenessFromProgress(progress: number): FoodDoneness {
  if (progress >= 1.28) return 'burnt';
  if (progress >= 0.98) return 'crispy';
  if (progress >= 0.72) return 'cooked';
  if (progress >= 0.45) return 'seared';
  if (progress >= 0.18) return 'warm';
  return 'raw';
}

export const DONENESS_LABELS: Record<FoodDoneness, string> = {
  raw: 'Raw',
  warm: 'Warming',
  seared: 'Seared',
  cooked: 'Cooked',
  crispy: 'Crispy',
  burnt: 'Burnt',
};

export const DONENESS_COLORS: Record<FoodDoneness, string> = {
  raw: '#c95c5c',
  warm: '#d18e58',
  seared: '#d6a64c',
  cooked: '#7eb865',
  crispy: '#e3b84b',
  burnt: '#524944',
};

export function createCookingSlotItem(
  itemKey: string,
  opts?: Partial<CookingSlotState>,
): CookingSlotState {
  const profile = FOOD_COOK_PROFILES[itemKey] ?? FOOD_COOK_PROFILES.raw_venison;
  const isAlreadyCooked = itemKey === 'cooked_meat';
  return {
    id: `ck_${itemKey}_${Math.floor(Math.random() * 1e8)}`,
    itemKey: profile.key,
    label: profile.label,
    quantity: 1,
    doneness: opts?.doneness ?? (isAlreadyCooked ? 'cooked' : 'raw'),
    freshness: opts?.freshness ?? 'fresh',
    progress: opts?.progress ?? (isAlreadyCooked ? 0.76 : 0),
    tempC: opts?.tempC ?? 20,
    purified: opts?.purified ?? false,
    salted: opts?.salted ?? false,
    fatAdded: opts?.fatAdded ?? false,
    smoked: opts?.smoked ?? false,
    ageHours: opts?.ageHours ?? 0,
  };
}

export interface CookingStepEvent {
  newlyCooked: string[];
  newlyCrispy: string[];
  newlyBurnt: string[];
  waterPurified: boolean;
  fireDied: boolean;
}

/**
 * Advances fuel burn, fire temperature, water boiling, and per-slot DayZ-style cooking physics.
 */
export function stepCookingStation(
  station: CookingStationState,
  dt: number,
  ambientTempC = 14,
): CookingStepEvent {
  const events: CookingStepEvent = {
    newlyCooked: [],
    newlyCrispy: [],
    newlyBurnt: [],
    waterPurified: false,
    fireDied: false,
  };
  if (dt <= 0) return events;

  const targetMaxTemp =
    station.kind === 'stove' ? 270 : station.kind === 'cooking' ? 235 : 225;

  if (station.lit && station.fuelSec > 0) {
    station.fuelSec = Math.max(0, station.fuelSec - dt);
    if (station.fuelSec === 0) {
      station.lit = false;
      events.fireDied = true;
    }
  }

  const targetTemp = station.lit ? targetMaxTemp : ambientTempC;
  const tempRate = station.lit ? 0.16 : 0.08;
  station.fireTempC += (targetTemp - station.fireTempC) * (1 - Math.exp(-tempRate * dt));

  const cw = station.cookwareId ? COOKWARE_REGISTRY[station.cookwareId] : null;
  const speedMult = cw ? cw.cookSpeedMult : 0.85;
  const burnGrace = cw ? cw.burnGraceSec : 0;

  let anySizzle = false;
  let anySteam = false;
  let anyBurn = false;

  // Boiling water inside pot/tin can
  if (cw?.canBoilWater && station.waterLevel01 > 0 && station.fireTempC > 110) {
    anySteam = true;
    if (!station.waterBoiled && station.fireTempC >= 155) {
      // Check simple boil accumulation via slot or station flag
      station.waterBoiled = dt >= 10 || station.fireTempC >= 195;
      if (station.waterBoiled) events.waterPurified = true;
    }
  }

  for (let i = 0; i < station.slots.length; i++) {
    const slot = station.slots[i];
    if (!slot) continue;
    const profile = FOOD_COOK_PROFILES[slot.itemKey] ?? FOOD_COOK_PROFILES.raw_venison;

    // Thermal conduction into food
    const prevDoneness = slot.doneness;
    const targetFoodTemp =
      slot.tempC < station.fireTempC
        ? Math.min(station.fireTempC, profile.isDrink ? 102 : 210)
        : ambientTempC;
    slot.tempC += (targetFoodTemp - slot.tempC) * (1 - Math.exp(-0.22 * dt));

    if (station.fireTempC >= 95 && slot.tempC >= 70) {
      const heatFactor = Math.max(0.35, Math.min(1.65, (station.fireTempC - 60) / 140));
      let effectiveCookTime = profile.cookTimeSec / (speedMult * heatFactor);
      // Burning slows down if you're using proper cookware
      if (slot.progress >= 0.78) {
        effectiveCookTime += burnGrace * 0.45;
      }
      const deltaProgress = dt / Math.max(4, effectiveCookTime);
      // Drinks never burn past 1.0, they boil off purified!
      if (profile.isDrink) {
        slot.progress = Math.min(1.0, slot.progress + deltaProgress);
        if (slot.tempC >= 94 || slot.progress >= 0.75) {
          if (!slot.purified) {
            slot.purified = true;
            events.waterPurified = true;
          }
          anySteam = true;
        }
      } else {
        slot.progress = Math.min(1.5, slot.progress + deltaProgress);
        // Fat makes meat sizzle and crisp beautifully
        if (slot.fatAdded && slot.progress >= 0.45 && slot.progress < 1.25) {
          anySizzle = true;
        } else if (slot.progress >= 0.35 && slot.progress < 1.25) {
          anySizzle = true;
        }
        if (slot.progress >= 0.78) {
          slot.purified = true;
        }
        if (station.kind === 'campfire' && slot.progress >= 0.5 && slot.progress < 1.2) {
          slot.smoked = true;
        }
      }
    }

    slot.doneness = profile.isDrink
      ? slot.purified
        ? 'cooked'
        : slot.progress >= 0.2
          ? 'warm'
          : 'raw'
      : donenessFromProgress(slot.progress);

    if (slot.doneness === 'burnt') {
      anyBurn = true;
      if (prevDoneness !== 'burnt') events.newlyBurnt.push(slot.label);
    } else if (slot.doneness === 'crispy' && prevDoneness !== 'crispy') {
      events.newlyCrispy.push(slot.label);
    } else if (slot.doneness === 'cooked' && prevDoneness !== 'cooked' && prevDoneness !== 'crispy') {
      events.newlyCooked.push(slot.label);
    }
  }

  station.sizzling = anySizzle;
  station.steaming = anySteam;
  station.burning = anyBurn;
  station.smokeLevel01 = anyBurn ? 0.95 : station.lit ? (anySizzle ? 0.45 : 0.25) : 0;
  return events;
}

export interface EvaluatedConsumption {
  calories: number;
  hydration: number;
  hp: number;
  warmthDeltaC: number;
  staminaBoostSec: number;
  poisonRisk: number;
  isHotMeal: boolean;
  label: string;
}

/**
 * Evaluates DayZ nutrition, warmth, stamina buff, and sickness risk when consuming cooked/raw food.
 */
export function evaluateFoodConsumption(
  itemKey: string,
  doneness: FoodDoneness,
  freshness: FoodFreshness,
  opts?: { fatAdded?: boolean; salted?: boolean; smoked?: boolean; purified?: boolean; tempC?: number },
): EvaluatedConsumption {
  const profile = FOOD_COOK_PROFILES[itemKey] ?? FOOD_COOK_PROFILES.raw_venison;
  let calMult = 1.0;
  let hydMult = 1.0;
  let hpMult = 1.0;
  let poisonRisk = 0;
  let warmthDeltaC = 0;
  let staminaBoostSec = 0;
  const isHotMeal = (opts?.tempC ?? 22) >= 52;

  if (profile.isDrink) {
    poisonRisk = opts?.purified || doneness === 'cooked' ? 0 : profile.rawPoisonChance;
    if (isHotMeal) {
      warmthDeltaC = 0.55;
      staminaBoostSec = 45;
    }
    return {
      calories: 0,
      hydration: profile.baseHydration,
      hp: opts?.purified ? 4 : 0,
      warmthDeltaC,
      staminaBoostSec,
      poisonRisk,
      isHotMeal,
      label: opts?.purified ? `Purified ${profile.label}` : `Unboiled ${profile.label}`,
    };
  }

  if (doneness === 'raw') {
    calMult = 0.55;
    hpMult = 0.25;
    poisonRisk = profile.rawPoisonChance;
  } else if (doneness === 'warm') {
    calMult = 0.72;
    hpMult = 0.5;
    poisonRisk = profile.rawPoisonChance * 0.55;
    warmthDeltaC = 0.2;
  } else if (doneness === 'seared') {
    calMult = 0.92;
    hpMult = 0.85;
    poisonRisk = profile.rawPoisonChance * 0.16;
    warmthDeltaC = 0.45;
  } else if (doneness === 'cooked') {
    calMult = 1.18;
    hpMult = 1.35;
    poisonRisk = 0;
    warmthDeltaC = 0.7;
    staminaBoostSec = 75;
  } else if (doneness === 'crispy') {
    calMult = 1.32;
    hpMult = 1.5;
    hydMult = 0.82;
    poisonRisk = 0;
    warmthDeltaC = 0.85;
    staminaBoostSec = 105;
  } else if (doneness === 'burnt') {
    calMult = 0.35;
    hydMult = 0.25;
    hpMult = -0.35;
    poisonRisk = 0.28;
  }

  if (opts?.fatAdded && doneness !== 'burnt') {
    calMult += 0.25;
    warmthDeltaC += 0.25;
  }
  if (opts?.smoked && doneness !== 'burnt') {
    staminaBoostSec += 30;
  }
  if (opts?.salted) {
    hydMult *= 0.78; // salt makes you a little thirstier
  }

  if (freshness === 'stale') {
    calMult *= 0.78;
    poisonRisk = Math.min(1, poisonRisk + 0.18);
  } else if (freshness === 'spoiled') {
    calMult *= 0.42;
    hpMult = Math.min(0, hpMult - 0.5);
    poisonRisk = Math.min(1, poisonRisk + 0.72);
  }

  return {
    calories: Math.round(profile.baseCalories * calMult),
    hydration: Math.round(profile.baseHydration * hydMult),
    hp: Math.round(profile.baseHp * hpMult),
    warmthDeltaC,
    staminaBoostSec,
    poisonRisk,
    isHotMeal,
    label: `${DONENESS_LABELS[doneness]} ${profile.label}`,
  };
}

export function sanitizeCookingStationState(raw: unknown): CookingStationState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const stationKey = typeof o.stationKey === 'string' && /^[-0-9,]{3,32}$/.test(o.stationKey) ? o.stationKey : null;
  if (!stationKey) return null;
  const kind: CookStationKind =
    o.kind === 'stove' || o.kind === 'cooking' ? o.kind : 'campfire';
  const maxFuelSec = kind === 'stove' ? 900 : kind === 'cooking' ? 600 : 480;
  const cw =
    typeof o.cookwareId === 'string' && o.cookwareId in COOKWARE_REGISTRY
      ? (o.cookwareId as CookwareId)
      : null;
  const slotCount = kind === 'stove' ? 6 : 4;
  const slots: Array<CookingSlotState | null> = Array.from({ length: slotCount }, () => null);
  if (Array.isArray(o.slots)) {
    for (let i = 0; i < Math.min(slotCount, o.slots.length); i++) {
      const s = o.slots[i];
      if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
      const so = s as Record<string, unknown>;
      const itemKey = typeof so.itemKey === 'string' && so.itemKey in FOOD_COOK_PROFILES ? so.itemKey : null;
      if (!itemKey) continue;
      const progress = typeof so.progress === 'number' && Number.isFinite(so.progress) ? Math.max(0, Math.min(1.5, so.progress)) : 0;
      const fresh: FoodFreshness = so.freshness === 'stale' || so.freshness === 'spoiled' ? so.freshness : 'fresh';
      const prof = FOOD_COOK_PROFILES[itemKey];
      const rawDoneness: FoodDoneness = prof.isDrink && Boolean(so.purified)
        ? 'cooked'
        : donenessFromProgress(progress);
      slots[i] = {
        id: typeof so.id === 'string' ? so.id.slice(0, 32) : `ck_${i}`,
        itemKey,
        label: prof.label,
        quantity: typeof so.quantity === 'number' ? Math.max(1, Math.min(16, Math.round(so.quantity))) : 1,
        doneness: rawDoneness,
        freshness: fresh,
        progress,
        tempC: typeof so.tempC === 'number' && Number.isFinite(so.tempC) ? Math.max(-20, Math.min(260, so.tempC)) : 20,
        purified: Boolean(so.purified),
        salted: Boolean(so.salted),
        fatAdded: Boolean(so.fatAdded),
        smoked: Boolean(so.smoked),
        ageHours: typeof so.ageHours === 'number' && Number.isFinite(so.ageHours) ? Math.max(0, Math.min(9999, so.ageHours)) : 0,
      };
    }
  }
  return {
    stationKey,
    kind,
    lit: Boolean(o.lit),
    fuelSec: typeof o.fuelSec === 'number' && Number.isFinite(o.fuelSec) ? Math.max(0, Math.min(maxFuelSec, o.fuelSec)) : 0,
    maxFuelSec,
    fireTempC: typeof o.fireTempC === 'number' && Number.isFinite(o.fireTempC) ? Math.max(-20, Math.min(300, o.fireTempC)) : 22,
    cookwareId: cw,
    waterLevel01: typeof o.waterLevel01 === 'number' && Number.isFinite(o.waterLevel01) ? Math.max(0, Math.min(1, o.waterLevel01)) : 0,
    waterBoiled: Boolean(o.waterBoiled),
    slots,
    sizzling: Boolean(o.sizzling),
    steaming: Boolean(o.steaming),
    burning: Boolean(o.burning),
    smokeLevel01: typeof o.smokeLevel01 === 'number' && Number.isFinite(o.smokeLevel01) ? Math.max(0, Math.min(1, o.smokeLevel01)) : 0,
  };
}
