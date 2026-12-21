import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMPASS_VISIBLE_HALF_ARC_DEG,
  SUPPLY_DROP_MARKER_CSS,
  TEAM_DEFINITIONS,
  WAYPOINT_MARKER_CSS,
  areTeammates,
  formatCardinalHeading,
  getMarkerColorForRemotePlayer,
  getTeamColorCss,
  getTeamColorHex,
  getVisibleCompassOffsetDeg,
  sanitizeTeamId,
} from './teams';
import {
  INFECTED_ARCHETYPES,
  pickArchetypeForCoord,
  stepInfectedAI,
  type InfectedArchetypeId,
  type InfectedEntity,
} from './infected';
import { createInitialCharacter } from './character';
import { HalfVoxelWorld, VOXEL_SIZE } from './voxelWorld';
import { BLOCK_IDS, MELEE_WEAPONS } from './catalog';
import { createInitialClimate } from './worldGen';
import {
  createStarterInventory,
  equipGearFromInventorySlot,
  makeGearInventoryItem,
} from './inventory';
import { createInitialEquippedGear } from './gearRegistry';
import { resolveLiveMeleeAttack } from './meleeBridge';

test('teams: sanitize, colors, matching, and marker constants', () => {
  assert.equal(sanitizeTeamId('red'), 'red');
  assert.equal(sanitizeTeamId('  BLUE '), 'blue');
  assert.equal(sanitizeTeamId('none'), null);
  assert.equal(sanitizeTeamId('unassigned'), null);
  assert.equal(sanitizeTeamId('invalid_team'), null);
  assert.equal(sanitizeTeamId(null), null);

  assert.equal(TEAM_DEFINITIONS.length, 6);
  for (const t of TEAM_DEFINITIONS) {
    assert.equal(getTeamColorHex(t.id), t.hex);
    assert.equal(getTeamColorCss(t.id), t.css);
  }
  assert.equal(getTeamColorHex(null), null);
  assert.equal(areTeammates('green', 'green'), true);
  assert.equal(areTeammates('green', 'blue'), false);
  assert.equal(areTeammates(null, null), false);

  assert.equal(getMarkerColorForRemotePlayer('red', 0x112233), getTeamColorCss('red'));
  assert.equal(getMarkerColorForRemotePlayer(null, 0x112233), '#112233');
  assert.equal(WAYPOINT_MARKER_CSS, '#facc15');
  assert.equal(SUPPLY_DROP_MARKER_CSS, '#38bdf8');
});

test('infected variants: new archetypes exist, spawn, and speeds sit around player pace', () => {
  const playerWalkMs = 4.15;
  const newArchetypes: InfectedArchetypeId[] = [
    'feral_runner',
    'logger_brute',
    'hazmat_bio',
    'ash_walker',
    'riot_officer',
  ];
  for (const id of newArchetypes) {
    assert.ok(INFECTED_ARCHETYPES[id], `missing archetype ${id}`);
  }

  let fasterCount = 0;
  let totalCount = 0;
  for (const [id, spec] of Object.entries(INFECTED_ARCHETYPES)) {
    totalCount++;
    assert.ok(spec.chaseSpeedMs > 2.0 && spec.chaseSpeedMs < 5.5, `${id} speed out of range: ${spec.chaseSpeedMs}`);
    if (spec.chaseSpeedMs > playerWalkMs) {
      fasterCount++;
      assert.ok(
        id === 'fresh_sprinter' || id === 'feral_runner',
        `unexpected faster-than-walk archetype: ${id} (${spec.chaseSpeedMs})`,
      );
    }
  }
  assert.ok(fasterCount <= 2 && fasterCount < totalCount / 4, 'fast zombies should be rare');

  // Verify distribution actually picks fast zombies rarely and includes new variants
  const seen = new Set<string>();
  let fastSpawns = 0;
  const N = 1500;
  for (let i = 0; i < N; i++) {
    const a = pickArchetypeForCoord(i * 19 - 300, i * 13 + 77, (i + 0.5) / N);
    seen.add(a);
    if (a === 'fresh_sprinter' || a === 'feral_runner') fastSpawns++;
  }
  assert.ok(seen.has('logger_brute'));
  assert.ok(seen.has('hazmat_bio'));
  assert.ok(seen.has('ash_walker'));
  assert.ok(seen.has('riot_officer'));
  assert.ok(fastSpawns / N < 0.08, `fast spawns should be rare, got ${(fastSpawns / N).toFixed(3)}`);
});

test('infected AI: detects player indoors under roof and beats on closed doors', () => {
  const world = new HalfVoxelWorld();
  // Flat ground plane at vy = 10 (y = 5.0..5.5)
  for (let vx = -10; vx <= 14; vx++) {
    for (let vz = -8; vz <= 8; vz++) {
      world.setBlock(vx, 10, vz, BLOCK_IDS.HIGH_PLAINS_LOAM, false);
    }
  }
  // Place a closed pine door between zombie and player at vx = 4, vy = 11..14, vz = 0
  world.setBlock(4, 11, 0, BLOCK_IDS.PINE_DOOR_PANEL, false);
  world.setBlock(4, 12, 0, BLOCK_IDS.PINE_DOOR_PANEL, false);
  world.setBlock(4, 13, 0, BLOCK_IDS.PINE_DOOR_PANEL, false);
  world.setBlock(4, 14, 0, BLOCK_IDS.PINE_DOOR_PANEL, false);

  const player = createInitialCharacter(1.0, 5.5, 0.25);
  player.underRoof = true;

  const climate = createInitialClimate('clear');
  const inf: InfectedEntity = {
    id: 101,
    archetype: 'shambler',
    outfitId: 'red_flannel',
    x: 3.1, // right outside door at x = 2.0..2.5
    y: 5.5,
    z: 0.25,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.PI / 2,
    hp: 120,
    maxHp: 120,
    baseMaxHp: 120,
    alive: true,
    koTimer: 0,
    hitFlashTimer: 0,
    staggerTimer: 0,
    state: 'idle',
    targetX: 3.1,
    targetZ: 0.25,
    alertTimer: 0,
    attackWindupTimer: 0,
    attackCooldown: 0,
    breachCooldown: 0,
    stridePhase: 0,
    homeX: 3.1,
    homeZ: 0.25,
    wanderTimer: 5,
    groundPitch: 0,
    steerBias: 1,
    steerHoldTimer: 0,
    looted: false,
  };

  let detected = false;
  let beatCount = 0;
  for (let i = 0; i < 45; i++) {
    const res = stepInfectedAI([inf], player, world, climate, [], [], 0.1, true, 1.0);
    if (inf.state === 'chase') detected = true;
    if (res.doorBeatenList && res.doorBeatenList.length > 0) {
      beatCount += res.doorBeatenList.length;
      for (const ev of res.doorBeatenList) {
        assert.equal(ev.isMetal, false);
        assert.equal(ev.vx, 4);
      }
    }
  }
  assert.equal(detected, true, 'zombie should detect player hiding under a roof nearby');
  assert.ok(beatCount > 0, 'non-breacher chasing zombie should beat on closed pine door');
  assert.equal(world.getBlock(4, 11, 0), BLOCK_IDS.PINE_DOOR_PANEL, 'door takes multiple beats before breaking');
  assert.equal(VOXEL_SIZE, 0.5);
});

test('compass: strictly hides off-direction bearings and formats headings', () => {
  assert.equal(getVisibleCompassOffsetDeg(0, 0), 0);
  assert.equal(getVisibleCompassOffsetDeg(350, 10), -20);
  assert.equal(getVisibleCompassOffsetDeg(10, 350), 20);
  assert.equal(getVisibleCompassOffsetDeg(180, 0), null, 'target directly behind must be hidden');
  assert.equal(getVisibleCompassOffsetDeg(90, 0), null, 'target outside 74° arc must be hidden');
  assert.equal(getVisibleCompassOffsetDeg(COMPASS_VISIBLE_HALF_ARC_DEG, 0), COMPASS_VISIBLE_HALF_ARC_DEG);
  assert.equal(getVisibleCompassOffsetDeg(COMPASS_VISIBLE_HALF_ARC_DEG + 1, 0), null);
  assert.equal(formatCardinalHeading(0), 'N 000°');
  assert.equal(formatCardinalHeading(315), 'NW 315°');
  assert.equal(formatCardinalHeading(360), 'N 000°');
});

test('inventory: equipping outfit swaps cleanly and preserves stacked gear', () => {
  const inv = createStarterInventory(6);
  const equipped = createInitialEquippedGear();
  const shirtA = makeGearInventoryItem('red_flannel');
  const shirtB = makeGearInventoryItem('forest_flannel');
  assert.ok(shirtA && shirtB);

  inv.slots[0] = shirtA;
  const r1 = equipGearFromInventorySlot(inv, equipped, 0);
  assert.equal(r1.ok, true);
  assert.equal(equipped.jacket?.gearId, 'red_flannel');
  assert.equal(inv.slots[0]?.gearId, 'torn_flight_shirt', 'starter torn_flight_shirt must swap back into slot 0');

  // Swap worn outfit with a single replacement in slot 0
  inv.slots[0] = shirtB;
  const r2 = equipGearFromInventorySlot(inv, equipped, 0);
  assert.equal(r2.ok, true);
  assert.equal(equipped.jacket?.gearId, 'forest_flannel');
  assert.equal(inv.slots[0]?.gearId, 'red_flannel', 'previous worn outfit must swap back into slot');

  // Stacked gear: equipping 1 from quantity=2 must decrement stack and place displaced outfit in an open slot
  const stackA = makeGearInventoryItem('red_flannel');
  assert.ok(stackA);
  stackA.quantity = 2;
  inv.slots[0] = stackA;
  const r3 = equipGearFromInventorySlot(inv, equipped, 0);
  assert.equal(r3.ok, true);
  assert.equal(equipped.jacket?.gearId, 'red_flannel');
  assert.equal(inv.slots[0]?.quantity, 1, 'remaining stack item must not be wiped');
  assert.ok(inv.slots.some((s) => s?.gearId === 'forest_flannel'), 'displaced worn outfit must stay in inventory');

  // Full backpack + stacked gear must refuse swap without losing anything
  const filler = makeGearInventoryItem('cargo_pants');
  assert.ok(filler);
  for (let i = 1; i < inv.capacity; i++) {
    inv.slots[i] = { ...filler };
  }
  const stackB = makeGearInventoryItem('forest_flannel');
  assert.ok(stackB);
  stackB.quantity = 2;
  inv.slots[0] = stackB;
  const r4 = equipGearFromInventorySlot(inv, equipped, 0);
  assert.equal(r4.ok, false);
  assert.equal(equipped.jacket?.gearId, 'red_flannel');
  assert.equal(inv.slots[0]?.quantity, 2);
});

test('melee: boosted damage applies across light/heavy and fallback/expansion tools', () => {
  assert.ok(MELEE_WEAPONS.crowbar.lightDamage >= 44);
  assert.ok(MELEE_WEAPONS.fire_axe.heavyDamage >= 140);
  const crowbarLight = resolveLiveMeleeAttack({
    toolId: 'crowbar',
    heavyPowerSwing: false,
    edgeSharpness01: 1,
    durabilityPct: 100,
    targetDistanceM: 1.2,
  });
  const crowbarHeavy = resolveLiveMeleeAttack({
    toolId: 'crowbar',
    heavyPowerSwing: true,
    edgeSharpness01: 1,
    durabilityPct: 100,
    targetDistanceM: 1.2,
  });
  assert.equal(crowbarLight.connected, true);
  assert.equal(crowbarHeavy.connected, true);
  assert.ok(crowbarLight.damage >= 35, `expected boosted crowbar light dmg, got ${crowbarLight.damage}`);
  assert.ok(crowbarHeavy.damage > crowbarLight.damage * 1.6);

  const knifeLight = resolveLiveMeleeAttack({
    toolId: 'stone_knife',
    heavyPowerSwing: false,
    edgeSharpness01: 1,
    durabilityPct: 100,
    targetDistanceM: 1.0,
  });
  assert.equal(knifeLight.connected, true);
  assert.equal(knifeLight.usedExpansionStats, false);
  assert.equal(knifeLight.damage, MELEE_WEAPONS.stone_knife.lightDamage);
});

