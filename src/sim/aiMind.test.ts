import test from 'node:test';
import assert from 'node:assert/strict';
import {
  selectHumanTacticalMode,
  getHumanTacticalPosture,
  createAiMind,
  selectAiTactic,
} from './aiMind';

test('selectHumanTacticalMode switches intelligently between wander, stealth, defend, and aggro', () => {
  // Calm with no threat -> wander
  assert.equal(
    selectHumanTacticalMode({
      hpRatio: 1,
      hasThreat: false,
      canSeeThreat: false,
      alertLevel: 0,
      threatMemorySec: 0,
      distToThreatM: 50,
      preferredRangeM: 16,
      aggression: 0.7,
      hasRangedWeapon: true,
      alliesNearby: 1,
      enemiesNearby: 0,
      nearDefendAnchor: false,
    }),
    'wander',
  );

  // Suspicious gunshot with no visual -> stealth crouch-creep
  assert.equal(
    selectHumanTacticalMode({
      hpRatio: 1,
      hasThreat: false,
      canSeeThreat: false,
      alertLevel: 0.55,
      threatMemorySec: 6,
      distToThreatM: 22,
      preferredRangeM: 16,
      aggression: 0.75,
      hasRangedWeapon: true,
      alliesNearby: 1,
      enemiesNearby: 1,
      nearDefendAnchor: false,
      hasSoundSuspicion: true,
    }),
    'stealth',
  );

  // Guard near camp/town with threat -> defend
  assert.equal(
    selectHumanTacticalMode({
      hpRatio: 0.9,
      hasThreat: true,
      canSeeThreat: true,
      alertLevel: 0.9,
      threatMemorySec: 10,
      distToThreatM: 18,
      preferredRangeM: 15,
      aggression: 0.6,
      hasRangedWeapon: true,
      alliesNearby: 2,
      enemiesNearby: 1,
      nearDefendAnchor: true,
      isGuardRole: true,
    }),
    'defend',
  );

  // Healthy raider with sightline & advantage -> aggro
  assert.equal(
    selectHumanTacticalMode({
      hpRatio: 0.95,
      hasThreat: true,
      canSeeThreat: true,
      alertLevel: 1,
      threatMemorySec: 12,
      distToThreatM: 14,
      preferredRangeM: 16,
      aggression: 0.9,
      hasRangedWeapon: true,
      alliesNearby: 2,
      enemiesNearby: 1,
      nearDefendAnchor: false,
    }),
    'aggro',
  );

  // Wounded far from anchor -> stealth hide/disengage
  assert.equal(
    selectHumanTacticalMode({
      hpRatio: 0.25,
      hasThreat: true,
      canSeeThreat: true,
      alertLevel: 1,
      threatMemorySec: 12,
      distToThreatM: 12,
      preferredRangeM: 16,
      aggression: 0.7,
      hasRangedWeapon: true,
      alliesNearby: 0,
      enemiesNearby: 2,
      nearDefendAnchor: false,
    }),
    'stealth',
  );

  // Outnumbered away from anchor -> stealth flank
  assert.equal(
    selectHumanTacticalMode({
      hpRatio: 0.85,
      hasThreat: true,
      canSeeThreat: true,
      alertLevel: 1,
      threatMemorySec: 10,
      distToThreatM: 15,
      preferredRangeM: 16,
      aggression: 0.65,
      hasRangedWeapon: true,
      alliesNearby: 0,
      enemiesNearby: 3,
      nearDefendAnchor: false,
    }),
    'stealth',
  );
});

test('getHumanTacticalPosture differentiates crouch, speed, flanking, and burst multipliers', () => {
  const stealth = getHumanTacticalPosture('stealth', false);
  const aggro = getHumanTacticalPosture('aggro', false);
  const defend = getHumanTacticalPosture('defend', true);
  const wander = getHumanTacticalPosture('wander', false);
  assert.equal(stealth.crouch, true);
  assert.equal(defend.crouch, true);
  assert.equal(aggro.crouch, false);
  assert.ok(aggro.speedMult > wander.speedMult);
  assert.ok(aggro.fireBurstMult > stealth.fireBurstMult);
  assert.equal(defend.shouldFlank, false);
  assert.equal(stealth.shouldFlank, true);

  const mind = createAiMind('hostile_raider');
  assert.equal(selectAiTactic(mind, 0.9, 15, true, true), 'engage_ranged');
});
