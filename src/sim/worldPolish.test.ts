import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldCactusBridgeHorizontal,
  computeWaterSplashIntensity,
  computeWaterSplashGain,
  testSegmentAgainstAnimalHitbox,
  computePreyFleeTarget,
  isRaiderNeutralBySeed,
  generateVaultDungeonLayout,
  generateProceduralCampLayout,
  buildDynamicSurvivorLine,
  computeTwoWheelLeanRoll,
} from './worldPolish';
import { ANIMAL_SPECS } from './wildlife';

test('dynamic cactus only bridges horizontally at branch-start elbows, splitting upper vertical arms', () => {
  // Trunk block (has cactus below) next to arm base block (no cactus below, floating) -> BRIDGE!
  assert.equal(shouldCactusBridgeHorizontal(true, false, false, false), true);
  // Arm base block (no cactus below, floating) next to trunk block (has cactus below) -> BRIDGE!
  assert.equal(shouldCactusBridgeHorizontal(false, true, false, false), true);
  // Upper arm block (has cactus below) next to trunk block (has cactus below) -> SPLIT!
  assert.equal(shouldCactusBridgeHorizontal(true, true, false, false), false);
  // Two adjacent ground-planted trunks next to each other -> SPLIT (no thick wall)!
  assert.equal(shouldCactusBridgeHorizontal(false, false, true, true), false);
  // Floating horizontal arm extension (neither has cactus below, neither on ground) -> BRIDGE!
  assert.equal(shouldCactusBridgeHorizontal(false, false, false, false), true);
});

test('water splash intensity and audio gain scale with fall velocity and stay realistically capped', () => {
  const gentle = computeWaterSplashIntensity(1.0, 1.0);
  const jump = computeWaterSplashIntensity(5.5, 1.0);
  const cliff = computeWaterSplashIntensity(30.0, 1.0);
  const hugeCliff = computeWaterSplashIntensity(150.0, 2.0);
  assert.ok(jump > gentle, 'Jumping in should splash harder than stepping in');
  assert.ok(cliff > jump, 'Cliff drop should splash harder than a small jump');
  assert.ok(cliff <= 1.35 && hugeCliff <= 1.35, 'Splash intensity must stay capped');
  assert.ok(computeWaterSplashGain(hugeCliff) <= 0.68, 'Splash audio gain must be capped');
  assert.ok(computeWaterSplashGain(jump) > computeWaterSplashGain(gentle));
});

test('oriented animal hitboxes match rendered voxel anatomy along yaw and reject wide misses', () => {
  const elk = ANIMAL_SPECS.elk;
  // Animal facing +Z (yaw = 0): head extends forward near +Z
  const headHit = testSegmentAgainstAnimalHitbox(
    0.0, elk.bodyHeight * 0.85, 2.5,
    0.0, elk.bodyHeight * 0.85, -0.5,
    0, 0, 0, 0, elk,
  );
  assert.ok(headHit && headHit.zone === 'head', 'Direct front shot into elk head must register as head');

  // Wide miss to the side (+1.1m off center) should miss the narrow elk torso!
  const sideMiss = testSegmentAgainstAnimalHitbox(
    1.1, elk.bodyHeight * 0.6, -2,
    1.1, elk.bodyHeight * 0.6, 2,
    0, 0, 0, 0, elk,
  );
  assert.equal(sideMiss, null, 'Wide lateral shot past narrow elk body must miss');

  // Tiny squirrel stays tight instead of inflated cylinder
  const sq = ANIMAL_SPECS.squirrel;
  const sqMiss = testSegmentAgainstAnimalHitbox(
    0.35, sq.bodyHeight * 0.5, -1,
    0.35, sq.bodyHeight * 0.5, 1,
    0, 0, 0, 0, sq,
  );
  assert.equal(sqMiss, null, 'Shot 0.35m off squirrel centerline must miss');
});

test('prey animals have wider spook awareness, faster flee speed, and zigzag flee targets', () => {
  assert.ok(ANIMAL_SPECS.deer.fleeSpeedMs >= 7.0);
  assert.ok(ANIMAL_SPECS.pronghorn.spookRangeM >= 30);
  const t1 = computePreyFleeTarget(0, 0, -5, 0, 1, 0.2, 30);
  const t2 = computePreyFleeTarget(0, 0, -5, 0, 1, 1.5, 30);
  assert.ok(t1.x > 10 && t2.x > 10, 'Flee target should move generally away from threat');
  assert.notEqual(Math.round(t1.z * 100), Math.round(t2.z * 100), 'Prey should weave/zigzag while fleeing');
});

test('raider neutrality roll produces roughly 10% neutral / 90% hostile', () => {
  let neutral = 0;
  const total = 1000;
  for (let i = 1; i <= total; i++) {
    if (isRaiderNeutralBySeed(i)) neutral++;
  }
  const pct = neutral / total;
  assert.ok(pct >= 0.06 && pct <= 0.14, `Expected ~10% neutral raiders, got ${(pct * 100).toFixed(1)}%`);
});

test('procedural vaults go deeper underground, differ per seed, and register ghoul spawns', () => {
  const v1 = generateVaultDungeonLayout(100, 100, 40, 'surface_hatch');
  const v2 = generateVaultDungeonLayout(260, -180, 42, 'hidden_shed');
  assert.ok(40 - v1.floorY >= 14, 'Vault should descend at least 14 voxels deep underground');
  assert.ok(v1.rooms.length >= 4, 'Vault should generate multi-room dungeon');
  assert.ok(v1.rooms.some((r) => r.kind === 'reactor'), 'Vault must include reactor room');
  assert.ok(v1.rooms.some((r) => r.kind === 'armory'), 'Vault must include armory room');
  assert.ok(v1.ghoulSpawnsVx.length >= 2, 'Vault must spawn underground ghouls');
  assert.notEqual(v1.seed, v2.seed, 'Different vault coordinates must produce unique layouts');
  assert.notEqual(
    JSON.stringify(v1.rooms.map((r) => r.kind)),
    JSON.stringify(v2.rooms.map((r) => r.kind)),
    'Room layouts should differ across vault seeds',
  );
});

test('procedural survivor and raider camps are unique and raiders include heads-on-sticks & barbed wire', () => {
  const s1 = generateProceduralCampLayout(20, 40, 'survivor');
  const s2 = generateProceduralCampLayout(150, -90, 'survivor');
  assert.notEqual(s1.seed, s2.seed);
  assert.ok(s1.tents.length >= 1);

  const r1 = generateProceduralCampLayout(30, 50, 'raider');
  const r2 = generateProceduralCampLayout(-110, 75, 'raider');
  assert.notEqual(r1.seed, r2.seed);
  assert.ok(r1.headStakes.length >= 3, 'Raider camp must place impaled survivor heads on sticks');
  assert.ok(r1.barbedWire.length >= 4, 'Raider camp must place barbed wire barriers');
  assert.ok(r1.tents.some((t) => t.style === 'aframe_torn' || t.style === 'leanto_tarp'));
});

test('dynamic survivor dialogue reacts to context (raiders, wounds, weather, team)', () => {
  const line = buildDynamicSurvivorLine(
    {
      biomeName: 'Pine Basin',
      isNight: true,
      isRaining: true,
      nearbyRaiders: true,
      nearbyZombies: true,
      playerLowHp: true,
      playerArmed: true,
      teamName: 'Blue',
      role: 'Scout',
      isLeader: true,
    },
    42,
  );
  assert.ok(line.length > 20);
});

test('two-wheel lean roll tilts right on right turn (+steer) and left on left turn (-steer)', () => {
  // Forward is +Z with Y up, so positive rotation.z tilts +Y toward -X (right side from behind).
  const mopedRight = computeTwoWheelLeanRoll(1, 8, true, 0);
  const mopedLeft = computeTwoWheelLeanRoll(-1, 8, true, 0);
  const bikeRight = computeTwoWheelLeanRoll(1, 5, false, 0);
  const bikeLeft = computeTwoWheelLeanRoll(-1, 5, false, 0);
  assert.ok(mopedRight > 0.25, `Moped right turn must yield positive leanRoll, got ${mopedRight}`);
  assert.ok(mopedLeft < -0.25, `Moped left turn must yield negative leanRoll, got ${mopedLeft}`);
  assert.ok(bikeRight > 0.15, `Bike right turn must yield positive leanRoll, got ${bikeRight}`);
  assert.ok(bikeLeft < -0.15, `Bike left turn must yield negative leanRoll, got ${bikeLeft}`);
  assert.equal(computeTwoWheelLeanRoll(1, 0, true, 0), 0);
});
