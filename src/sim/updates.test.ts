import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBlankEmblem16x16,
  createCustomTeam,
  createDefaultTeamEmblem,
  sanitizeCustomTeam,
  canClaimTerritoryWithFlag,
  getPingColorCss,
  formatTerrariaDeathMessage,
} from './teams';
import {
  conquerConnectedFactionHexes,
  hexKey,
  type FactionTerritoryState,
} from './factionTerritory';
import {
  findStackableTopUpSlotIndex,
  getBackpackStorageInfo,
  makeTerritoryFlagItem,
  packBackpackOnUnequip,
  resolveHeldItemAction,
  unpackBackpackOnEquip,
  type InventorySlotItem,
} from './inventory';
import { spookWildlifeByNoise, type WildlifeEntity } from './wildlife';
import { DOCTOR_TREATMENTS, SCAR_DIALOGUE_LINES } from './npcs';
import { validateClientMessage } from './netProtocol';

test('animal gunshot AI flees immediately when shot at and alerts when shot is nearby', () => {
  const directDeer: WildlifeEntity = {
    id: 1,
    species: 'mule_deer',
    x: 0,
    y: 0,
    z: 20,
    yaw: 0,
    vx: 0,
    vz: 0,
    hp: 60,
    maxHp: 60,
    alive: true,
    harvested: false,
    state: 'graze',
    stateTimer: 5,
    stridePhase: 0,
    hitFlashTimer: 0,
    fallTimer: 0,
    targetX: 0,
    targetZ: 20,
  };
  const sideDeer: WildlifeEntity = {
    ...directDeer,
    id: 2,
    x: 18,
    z: 5,
    targetX: 18,
    targetZ: 5,
  };

  spookWildlifeByNoise([directDeer, sideDeer], [], 0, 0, 35, {
    shotDirX: 0,
    shotDirZ: 1,
    directCorridorM: 2.8,
    alertDurationSec: 1.15,
  });

  assert.equal(directDeer.state, 'flee', 'Animal along gunshot ray should flee immediately');
  assert.equal(sideDeer.state, 'alert', 'Animal near gunshot (not aimed at) should alert & look first');
  assert.ok(sideDeer.stateTimer > 0.9 && sideDeer.stateTimer <= 1.2);
  assert.ok(Number.isFinite(sideDeer.alertLookYaw));
});

test('16x16 custom team emblem creation, sanitization, and MP validation', () => {
  const team = createCustomTeam({
    name: 'Rust Raiders',
    leaderId: 'p1',
    leaderName: 'Tex',
    primaryHex: 0xc85c28,
    secondaryHex: 0xf4ead5,
    emblemPixels: createDefaultTeamEmblem('#c85c28', '#f4ead5'),
  });
  assert.equal(team.emblemPixels.length, 256);
  const sanitized = sanitizeCustomTeam(team);
  assert.ok(sanitized);
  assert.equal(sanitized.name, 'Rust Raiders');
  const blank = createBlankEmblem16x16('');
  assert.equal(blank.length, 256);

  const parsed = validateClientMessage(JSON.stringify({ type: 'team_create', team }));
  assert.ok(parsed && parsed.type === 'team_create');
  assert.equal(parsed.team.emblemPixels.length, 256);
});

test('territory flag claim rules enforce clear area or 90%+ passive town NPCs', () => {
  assert.equal(
    canClaimTerritoryWithFlag({ hostilesNearby: 0, inTown: false, totalTownNpcsAlive: 0, passiveTownNpcs: 0 }).allowed,
    true,
  );
  assert.equal(
    canClaimTerritoryWithFlag({ hostilesNearby: 2, inTown: false, totalTownNpcsAlive: 0, passiveTownNpcs: 0 }).allowed,
    false,
  );
  assert.equal(
    canClaimTerritoryWithFlag({ hostilesNearby: 3, inTown: true, totalTownNpcsAlive: 10, passiveTownNpcs: 9 }).allowed,
    true,
  );
  assert.equal(
    canClaimTerritoryWithFlag({ hostilesNearby: 3, inTown: true, totalTownNpcsAlive: 10, passiveTownNpcs: 8 }).allowed,
    false,
  );
});

test('conquerConnectedFactionHexes claims entire connected faction cluster', () => {
  const state: FactionTerritoryState = {
    seed: 1,
    lastExpansionDay: 1,
    hexes: new Map([
      [hexKey(0, 0), { q: 0, r: 0, factionId: 'cinder_pact', level: 3, contested: false, claimedDay: 1 }],
      [hexKey(1, 0), { q: 1, r: 0, factionId: 'cinder_pact', level: 2, contested: false, claimedDay: 1 }],
      [hexKey(2, 0), { q: 2, r: 0, factionId: 'cinder_pact', level: 1, contested: false, claimedDay: 1 }],
      [hexKey(5, 5), { q: 5, r: 5, factionId: 'cinder_pact', level: 2, contested: false, claimedDay: 1 }],
    ]),
  };
  const res = conquerConnectedFactionHexes(state, 0, 0, {
    teamId: 'ct_test',
    teamName: 'Test Crew',
    primaryHex: 0xc85c28,
  }, 2);
  assert.equal(res.conqueredCount, 3);
  assert.equal(res.previousFactionId, 'cinder_pact');
  assert.equal(state.hexes.get(hexKey(5, 5))?.teamClaim, undefined);
});

test('backpack unequip persists items inside containedItems and reports EMPTY / x/y / FULL', () => {
  const itemA: InventorySlotItem = {
    id: 'a', code: 'wood', name: 'Wood', category: 'material', quantity: 4, maxStack: 64,
    iconColor: '#886644', iconGlyph: 'WD', summary: 'Wood',
  };
  const bag: InventorySlotItem = {
    id: 'bag1', code: 'bag_hike', name: 'Hike Pack', category: 'equipable', quantity: 1, maxStack: 1,
    iconColor: '#556644', iconGlyph: 'BAG', summary: 'Pack', equipKind: 'backpack', backpackBonusSlots: 2,
  };
  assert.equal(getBackpackStorageInfo(bag).label, 'EMPTY');

  const inv: Array<InventorySlotItem | null> = [itemA, null, itemA, itemA];
  const packed = packBackpackOnUnequip(inv, 2, bag);
  assert.equal(packed.packedCount, 2);
  assert.equal(getBackpackStorageInfo(packed.updatedBackpack).label, 'FULL');

  const partial = { ...packed.updatedBackpack, containedItems: [itemA] };
  assert.equal(getBackpackStorageInfo(partial).label, '1/2');

  const unpacked = unpackBackpackOnEquip([null, null], packed.updatedBackpack, 4);
  assert.equal(unpacked.unpackedCount, 2);
});

test('auto-pickup stackable, held item usability, ping colors, death messages, and doctor catalog', () => {
  const stackItem: InventorySlotItem = {
    id: 's1', code: 'ammo_9mm', name: '9mm', category: 'ammo', ammoKey: 'pistol9mm',
    quantity: 10, maxStack: 60, iconColor: '#aaa', iconGlyph: '9MM', summary: 'Ammo',
  };
  assert.equal(findStackableTopUpSlotIndex([null, stackItem], { ammoKey: 'pistol9mm' }), 1);
  assert.equal(findStackableTopUpSlotIndex([null, { ...stackItem, quantity: 60 }], { ammoKey: 'pistol9mm' }), -1);

  const flag = makeTerritoryFlagItem(1);
  assert.equal(resolveHeldItemAction(flag).kind, 'flag');
  assert.equal(getPingColorCss(45), '#4ade80');
  assert.equal(getPingColorCss(110), '#facc15');
  assert.equal(getPingColorCss(220), '#f87171');
  assert.equal(formatTerrariaDeathMessage('Alex', 'horde'), 'Alex was eaten by the horde.');
  assert.equal(formatTerrariaDeathMessage('Alex', 'illness'), 'Alex fell to their illness.');
  assert.equal(formatTerrariaDeathMessage('Alex', 'fall'), 'Alex fell too high.');
  assert.ok(SCAR_DIALOGUE_LINES.length >= 5);
  assert.ok(DOCTOR_TREATMENTS.length >= 3);
});
