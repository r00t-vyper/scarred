import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TERRITORY_HEX_RADIUS_M,
  createInitialFactionTerritories,
  getFactionHexCounts,
  getFactionSpawnMultiplier,
  getHexCorners,
  getTerritoryAtWorldPos,
  maybeExpandFactionTerritories,
  territoryHexToWorld,
  worldToTerritoryHex,
} from './factionTerritory';
import { createBicycle, createMopedCrateItem, ensureMopedCrateSlots, resolveMopedMountSeat, stepBicycle } from './bicycles';
import { createInitialCharacter } from './character';
import { HalfVoxelWorld } from './voxelWorld';
import { validateClientMessage } from './netProtocol';
import { FACTIONS } from './voxelSystemsV09';

describe('factionTerritory & moped systems', () => {
  it('round-trips worldToTerritoryHex and territoryHexToWorld and emits 6 hex corners', () => {
    for (const [q, r] of [
      [0, 0],
      [2, -1],
      [-3, 4],
      [5, 2],
    ]) {
      const w = territoryHexToWorld(q, r, TERRITORY_HEX_RADIUS_M);
      assert.deepEqual(worldToTerritoryHex(w.x, w.z, TERRITORY_HEX_RADIUS_M), { q, r });
      const corners = getHexCorners(w.x, w.z, TERRITORY_HEX_RADIUS_M);
      assert.equal(corners.length, 6);
    }
  });

  it('seeds all 6 factions with stronghold hexes and expands slowly every other day', () => {
    const state = createInitialFactionTerritories(
      [
        { kind: 'town', x: 0, z: 0 },
        { kind: 'ranch', x: 120, z: 40 },
        { kind: 'campsite', x: -110, z: 50 },
        { kind: 'raider_camp', x: 80, z: -120 },
        { kind: 'checkpoint', x: -90, z: -100 },
        { kind: 'mine', x: 20, z: 145 },
      ],
      4242,
    );

    const initialCounts = getFactionHexCounts(state);
    let initialTotal = 0;
    for (const f of FACTIONS) {
      assert.ok(
        initialCounts[f.id] >= 2 && initialCounts[f.id] <= 5,
        `Expected faction ${f.id} to own 2-5 hexes max on start, got ${initialCounts[f.id]}`,
      );
      initialTotal += initialCounts[f.id];
    }
    const strongholds = Array.from(state.hexes.values()).filter((h) => h.level >= 3);
    for (const sh of strongholds) {
      const wp = territoryHexToWorld(sh.q, sh.r);
      assert.ok(Math.hypot(wp.x, wp.z) >= 150, `Expected stronghold far from spawn, got ${Math.hypot(wp.x, wp.z)}`);
    }

    // Should NOT expand on day 2 (only 1 day passed since day 1)
    const d2 = maybeExpandFactionTerritories(state, 2);
    assert.equal(d2.length, 0);

    // Run across several 2-day intervals -> should slowly expand
    let expandedEvents = 0;
    for (let day = 3; day <= 15; day += 2) {
      expandedEvents += maybeExpandFactionTerritories(state, day).length;
    }
    const laterTotal = Object.values(getFactionHexCounts(state)).reduce((a, b) => a + b, 0);
    assert.ok(expandedEvents > 0, 'Expected at least one expansion event across 14 days');
    assert.ok(laterTotal > initialTotal, 'Expected total claimed hexes to grow');

    // Stronghold gives higher spawn multiplier than unclaimed space
    const stronghold = Array.from(state.hexes.values()).find((h) => h.level >= 3)!;
    const sw = territoryHexToWorld(stronghold.q, stronghold.r);
    assert.ok(getTerritoryAtWorldPos(state, sw.x, sw.z));
    assert.ok(getFactionSpawnMultiplier(state, sw.x, sw.z) >= 2.0);
    assert.equal(getFactionSpawnMultiplier(state, 9999, 9999), 1.0);
  });

  it('moped drains zero stamina and blocks 2nd seat when cargo crate is installed', () => {
    const moped = createBicycle(0, 10, 0, 0, 'moped');
    assert.equal(moped.kind, 'moped');
    assert.equal(ensureMopedCrateSlots(moped).length, 8);
    assert.equal(resolveMopedMountSeat(moped, false), 0);
    assert.equal(resolveMopedMountSeat(moped, true), 1);

    moped.mounted = true;
    assert.equal(resolveMopedMountSeat(moped, false), 1);

    // Strapping cargo crate onto seat 1 prevents passenger from sitting there
    moped.hasCrate = true;
    assert.equal(resolveMopedMountSeat(moped, true), null);
    assert.equal(resolveMopedMountSeat(moped, false), null);

    // Verify moped crate item factory
    const item = createMopedCrateItem('test');
    assert.equal(item.code, 'moped_crate');
    assert.equal(item.maxStack, 1);

    // Verify stepBicycle drains zero stamina on mopeds even when boosting/sprinting
    const world = new HalfVoxelWorld();
    const player = createInitialCharacter(0, 10, 0);
    player.bio.stamina = 80;
    const res = stepBicycle(moped, player, 1, 0, world, 0.2, true, 0);
    assert.equal(res.staminaDrain, 0);
  });

  it('validates bike_sync multiplayer messages strictly', () => {
    const ok = validateClientMessage(
      JSON.stringify({
        type: 'bike_sync',
        id: 2,
        kind: 'moped',
        x: 12.5,
        y: 26,
        z: -8.2,
        yaw: 1.4,
        speed: 6.2,
        leanRoll: 0.15,
        steerInput: 1,
        mounted: true,
        passengerMounted: true,
        hasCrate: false,
      }),
    );
    assert.ok(ok && ok.type === 'bike_sync');
    assert.equal(ok.kind, 'moped');
    assert.equal(ok.passengerMounted, true);

    assert.equal(
      validateClientMessage(JSON.stringify({ type: 'bike_sync', id: 0, kind: 'moped', x: 0, y: 0, z: 0 })),
      null,
    );
    assert.equal(
      validateClientMessage(JSON.stringify({ type: 'bike_sync', id: 2, kind: 'tank', x: 0, y: 0, z: 0 })),
      null,
    );
  });
});
