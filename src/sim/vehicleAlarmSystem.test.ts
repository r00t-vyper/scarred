import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createExplosionEscalation,
  createVehicleAlarmEntry,
  evaluateTownDefenseStep,
  getVehicleHitHalfExtents,
  getVehicleMaxHp,
  isVehiclePropKind,
  pickDefendableTownPoi,
  pickOffFovSpawnPoint,
} from './vehicleAlarmSystem';
import {
  NOISE_RADIUS_BLOCKS,
  SCRIP_PRICE_TABLE,
  clampFactionRep,
  clampScripWallet,
  computeDecayedTeamStanding,
  computeEffectiveNoiseRadius,
  createWitnessState,
  getFactionStandingState,
  isInsideWitnessCone,
  packHexTerritoryWord,
  resolveDriftedPrice,
  stepWitnessPipeline,
  unpackHexTerritoryWord,
  worldBlockToHexCoord,
} from './voxelSystemsV09';
import { getVehicleBoxParts, raycastVehicleParts } from './vehicleGeometry';

test('isVehiclePropKind and moving_truck extents/colliders include all 4 vehicle models', () => {
  for (const kind of ['broken_pickup', 'broken_sedan', 'broken_ambulance', 'moving_truck']) {
    assert.equal(isVehiclePropKind(kind), true);
    const parts = getVehicleBoxParts(kind);
    assert.ok(parts && parts.length > 0);
    const ext = getVehicleHitHalfExtents(kind);
    assert.ok(ext.hx > 1.8 && ext.hy > 1.2 && ext.hz > 0.8 && ext.hx > ext.hz);
    assert.ok(getVehicleMaxHp(kind) >= 120);
  }
  assert.equal(isVehiclePropKind('crashed_plane'), false);
  assert.equal(getVehicleMaxHp('moving_truck'), 185);
});

test('raycastVehicleParts accurately hits pickup cab and misses empty air above bed', () => {
  // Pickup at origin facing +X (yaw = 0): ray shooting through empty air over the open truck bed (-1.5m, y=1.55m) must miss
  const overBed = raycastVehicleParts('broken_pickup', 0, 0, 0, 0, -1.5, 1.55, 5, 0, 0, -1, 10);
  assert.equal(overBed, null, 'shot over open pickup bed must not hit vehicle');

  // Ray aimed directly through the cab (x=0.1, y=1.45) must hit accurately
  const cabHit = raycastVehicleParts('broken_pickup', 0, 0, 0, 0, 0.1, 1.45, 5, 0, 0, -1, 10);
  assert.ok(cabHit && cabHit.dist > 3.5 && cabHit.dist < 4.5, 'shot at pickup cab must hit');
});

test('pickDefendableTownPoi strictly ignores undiscovered towns', () => {
  const hiddenOnly = pickDefendableTownPoi(
    [{ id: 't_hidden', name: 'Hidden', kind: 'town', x: 10, z: 10, discovered: false }],
    0,
    0,
  );
  assert.equal(hiddenOnly, null);

  const mixed = pickDefendableTownPoi(
    [
      { id: 't_close_hidden', name: 'Ghost', kind: 'town', x: 5, z: 5, discovered: false },
      { id: 't_far_found', name: 'Redrock', kind: 'town', x: 80, z: 0, discovered: true },
    ],
    0,
    0,
  );
  assert.equal(mixed?.id, 't_far_found');
});

test('pickOffFovSpawnPoint always spawns zombies/raiders outside the player forward FOV cone', () => {
  const playerX = 10;
  const playerZ = 20;
  const playerYaw = 0.6; // arbitrary look direction
  const fwdX = -Math.sin(playerYaw);
  const fwdZ = -Math.cos(playerYaw);
  const halfFov = (65 * Math.PI) / 180;

  let seed = 42;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 40; i++) {
    const pt = pickOffFovSpawnPoint(playerX, playerZ, playerYaw, 18, 12, 26, 46, rand, halfFov);
    const dx = pt.x - playerX;
    const dz = pt.z - playerZ;
    const len = Math.hypot(dx, dz);
    assert.ok(len >= 20, `Spawn too close: ${len}`);
    const dot = (dx * fwdX + dz * fwdZ) / len;
    assert.ok(dot < Math.cos(halfFov) + 1e-6, `Spawn appeared inside FOV cone: dot=${dot}`);
  }
});

test('car alarm and explosion escalations spawn zombies and delayed raider scouts', () => {
  const alarm = createVehicleAlarmEntry(5, 2, 8);
  assert.ok(alarm.remaining >= 16);
  assert.ok(alarm.maxSpawnZombies >= 6);
  assert.equal(alarm.raiderScoutQueued, false);

  const esc = createExplosionEscalation(7, 50, -30, () => 0.5, 'Pine Ridge');
  assert.ok(esc.immediateZombieCount >= 5);
  assert.equal(esc.pendingWaves.length, 2);
  const raiderWave = esc.pendingWaves.find((w) => w.kind === 'raider_scout');
  assert.ok(raiderWave);
  assert.equal(raiderWave.reason, 'explosion');
  assert.ok(raiderWave.delaySec >= 9);
  assert.ok(raiderWave.count >= 2);
  assert.equal(raiderWave.nearTownName, 'Pine Ridge');
});

test('town defense event starts on threats, escalates to mixed, and rewards reputation on victory', () => {
  const town = { id: 'town_1', name: 'Redrock', x: 100, z: 100, radiusM: 48 };
  const s1 = evaluateTownDefenseStep(null, town, 3, 0, 6, 6, 0.016);
  assert.equal(s1.result.justStarted, true);
  assert.equal(s1.state?.threatKind, 'zombies');
  assert.equal(s1.state?.townName, 'Redrock');

  // Raiders arrive during zombie attack -> escalates to mixed threat with higher reward
  const s2 = evaluateTownDefenseStep(s1.state, town, 2, 2, 5, 6, 0.5);
  assert.equal(s2.state?.threatKind, 'mixed');
  assert.ok((s2.state?.repReward ?? 0) >= 75);

  // Player kills threats
  s2.state!.killsByPlayer = 4;
  // Threats drop to 0, calm timer accumulates to completion
  const s3 = evaluateTownDefenseStep(s2.state, town, 0, 0, 5, 6, 1.0);
  assert.equal(s3.result.justWon, false);
  const s4 = evaluateTownDefenseStep(s3.state, town, 0, 0, 5, 6, 1.5);
  assert.equal(s4.result.justWon, true);
  assert.ok(s4.result.repDelta > 75);
  assert.ok(s4.result.scripDelta > 120);

  // If all townspeople die -> failure & negative rep
  const sf0 = evaluateTownDefenseStep(null, town, 0, 3, 2, 4, 0.016);
  const sf1 = evaluateTownDefenseStep(sf0.state, town, 0, 3, 0, 4, 0.5);
  assert.equal(sf1.result.justFailed, true);
  assert.ok(sf1.result.repDelta < 0);
});

test('v0.9 noise occlusion, witness pipeline, scrip economy, faction rep, team gate, and hex packing', () => {
  assert.equal(computeEffectiveNoiseRadius('gunshot', 0), NOISE_RADIUS_BLOCKS.gunshot);
  assert.equal(computeEffectiveNoiseRadius('gunshot', 1), 22.5);
  assert.equal(computeEffectiveNoiseRadius('gunshot', 2), 11.25);

  // Witness cone & 0.8s confirm -> 5s alarm clock -> kill silences
  assert.equal(isInsideWitnessCone(0, 0, 0, 0, -20, false, 0), true);
  assert.equal(isInsideWitnessCone(0, 0, 0, 0, -20, true, 0), false); // crouch halves detection range to 12m
  assert.equal(isInsideWitnessCone(0, 0, 0, 0, -10, false, 1), false); // wall blocks LOS
  let w = createWitnessState();
  w = stepWitnessPipeline(w, 0.1, true, false, true);
  assert.equal(w.phase, 'alert');
  w = stepWitnessPipeline(w, 0.85, true, false, true);
  assert.equal(w.phase, 'confirmed');
  w = stepWitnessPipeline(w, 2.0, false, false, false);
  assert.equal(w.phase, 'silenced');

  // Scrip economy wallet & anti-money-printer drift bounds
  assert.equal(clampScripWallet(-10), 0);
  assert.equal(clampScripWallet(999999), 99_999);
  assert.equal(SCRIP_PRICE_TABLE.pistol.buy, 260);
  assert.equal(SCRIP_PRICE_TABLE.pistol.sell, 104);
  assert.equal(resolveDriftedPrice('fuel_liter', 'sell', 0), null);
  assert.ok(resolveDriftedPrice('pistol', 'sell', 1)! < resolveDriftedPrice('pistol', 'buy', -1)!);

  // Faction reputation scale & decayed team join gate mean
  assert.equal(getFactionStandingState(750), 'Allied');
  assert.equal(getFactionStandingState(300), 'Friendly');
  assert.equal(getFactionStandingState(0), 'Neutral');
  assert.equal(getFactionStandingState(-300), 'Hostile');
  assert.equal(getFactionStandingState(-800), 'Hunted');
  assert.equal(clampFactionRep(2000), 1000);
  assert.equal(clampFactionRep(-2000), -1000);

  // A brand-new -800 applicant (t=0, w=1.0) joining older +400 members pulls team rep down noticeably
  const teamRep = computeDecayedTeamStanding([
    { memberId: 'a', memberName: 'A', rep: 400, weeksSinceJoin: 4 },
    { memberId: 'b', memberName: 'B', rep: 400, weeksSinceJoin: 4 },
    { memberId: 'c', memberName: 'C', rep: 400, weeksSinceJoin: 4 },
    { memberId: 'd', memberName: 'D', rep: 400, weeksSinceJoin: 4 },
    { memberId: 'e', memberName: 'E', rep: -800, weeksSinceJoin: 0 },
  ]);
  assert.ok(teamRep < 100 && teamRep > -500, `Expected decayed mean drag, got ${teamRep}`);

  // Hex territory 64-bit word roundtrip
  const cell = { ownerId: 5, level: 9, claimStrength: 213, biomeMatch: true, contested: true };
  const word = packHexTerritoryWord(cell);
  assert.deepEqual(unpackHexTerritoryWord(word), cell);
  const hex = worldBlockToHexCoord(14, 7);
  assert.ok(Number.isInteger(hex.q) && Number.isInteger(hex.r));
});
