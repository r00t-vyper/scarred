/**
 * Hardened Authoritative Express + WebSocket Multiplayer Server
 *
 * Internet-safe security posture:
 * - CSWSH Origin check (`verifyClient`), per-IP socket limits, unjoined cap, duplicate hello block
 * - Per-message-type rate limits, strict UTF-8 byte & schema validation (shared `src/sim/netProtocol.ts`)
 * - Server-authoritative playMode (no creative escalation), HP/alive/respawn, bedrock protection,
 *   distance/alive/cooldown checks on combat, voxels, doors, containers, and loot pickups
 * - Admin guard on `POST /api/mp/host` (MP_ADMIN_TOKEN or loopback-only when unset)
 * - Syncs voxel deltas, structural collapses, wood breaches, doors, block facings, atomic container
 *   locks & loot, cooking stations, world drops, explosions, weather, day/time, sleep consensus,
 *   attachments, and multi-player AI with accurate victim attribution & removedPlayerIds tracking.
 */

import crypto from 'node:crypto';
import http, { type IncomingMessage, type Server as HttpServer } from 'node:http';
import os from 'node:os';
import express, { type Express, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { derivePasswordProof, generateSaltHex, verifyPasswordProof } from '../src/sim/roomCode';
import { BLOCK_IDS } from '../src/sim/catalog';
import { createInitialCharacter, type CharacterState } from '../src/sim/character';
import { stepCookingStation, type CookingStationState } from '../src/sim/cooking';
import { VOXEL_SIZE } from '../src/sim/voxelWorld';
import { isBedSupportedByBlock, MP_PARACHUTE_DROP_HEIGHT, type BedRespawnPoint } from '../src/sim/respawn';
import { areSameJoinedTeam } from '../src/sim/buildHistory';
import {
  maintainInfiniteInfected,
  resetInfectedAiCaches,
  spawnWyomingInfected,
  stepInfectedAI,
  type InfectedEntity,
} from '../src/sim/infected';
import type { InventorySlotItem } from '../src/sim/inventory';
import {
  ContainerLockManager,
  MP_HEARTBEAT_TIMEOUT_MS,
  MP_INTEREST_RADIUS_AI,
  MP_INTEREST_RADIUS_PLAYERS,
  MP_MAX_MESSAGE_BYTES,
  MP_MAX_PLAYERS_DEFAULT,
  MP_PROTOCOL_VERSION,
  MP_TICK_HZ,
  PLAYER_OUTFIT_COLORS,
  clampFinite,
  computeSleepConsensus,
  quantizePlayerState,
  round2,
  round3,
  sanitizeOutfitHex,
  sanitizePlayerName,
  validateClientMessage,
  type NetAiSnapshot,
  type NetBlockFacing,
  type NetDoorState,
  type NetPlayerState,
  type NetVoxelDelta,
  type NetWorldConfig,
  type NetWorldDrop,
  type ServerNetMessage,
} from '../src/sim/netProtocol';
import { resetRaiderAiCaches, spawnRaidersAtCamps, stepRaidersAI, type RaiderEntity } from '../src/sim/raiders';
import {
  resetNpcAiCaches,
  spawnFrontierTownNpcs,
  spawnTravelingTraderSurvivor,
  spawnWanderingSurvivorGroup,
  stepTownNpcsCombat,
  type FrontierNpc,
} from '../src/sim/npcs';
import { solveStructuralCollapse } from '../src/sim/structuralPhysics';
import {
  formatTerrariaDeathMessage,
  sanitizeCustomTeam,
  sanitizeTeamId,
  type CustomTeamDef,
} from '../src/sim/teams';
import { spawnWyomingWildlife, stepWildlifeAndBirds, type SkyBirdEntity, type WildlifeEntity } from '../src/sim/wildlife';
import type { LootDifficultyMode } from '../src/sim/uiTypes';
import {
  applyTimeOfDayPreset,
  applyWeatherPreset,
  generateWyomingWorld,
  resolveStartingBiome,
  resolveStartingTime,
  resolveStartingWeather,
  stepClimate,
  type BiomeId,
  type ClimateState,
  type GeneratedWyomingWorld,
  type WeatherPreset,
} from '../src/sim/worldGen';

interface ServerClient {
  id: string;
  ip: string;
  ws: WebSocket;
  joined: boolean;
  joinedAtMs: number;
  connectedAtMs: number;
  authInFlight: boolean;
  lastHelloAttemptMs: number;
  lastInputTimeMs: number;
  lastPingSentMs: number;
  isOwner: boolean;
  lastHeartbeatMs: number;
  msgWindowStartMs: number;
  msgCountInWindow: number;
  lastActionMs: Record<string, number>;
  recentShots: Array<{ atMs: number; x: number; y: number; z: number }>;
  state: NetPlayerState;
  simChar: CharacterState;
  activeLockedContainerId: string | null;
  respawnBed: BedRespawnPoint | null;
  visiblePlayerIds: Set<string>;
  _scratchVisibleIds?: Set<string>;
  authSalt: string;
  failedAuthAttempts: number;
}

const VALID_BIOMES: ReadonlySet<BiomeId> = new Set([
  'conifer_forest', 'sage_plains', 'river_meadow', 'red_badlands', 'alpine_ridge', 'frontier_town',
  'scorched_timber_burn', 'alkali_salt_flats', 'peat_bog_mire', 'alpine_talus_ridge',
  'ashfall_exclusion_zone', 'flooded_quarry_flats',
]);

const VALID_WEATHER: ReadonlySet<WeatherPreset> = new Set([
  'clear', 'dawn', 'noon', 'fog', 'chinook', 'squall', 'blizzard', 'night', 'full_moon',
]);

const VALID_LOOT_DIFF: ReadonlySet<LootDifficultyMode> = new Set([
  'scarce', 'balanced', 'plentiful', 'hardcore',
]);

const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
);
const MP_ADMIN_TOKEN = process.env.MP_ADMIN_TOKEN || '';
const MAX_CONNS_PER_IP = Math.max(2, Number(process.env.MP_MAX_PER_IP || 6));
const AUTH_TIMEOUT_MS = 10_000;
const MAX_VOXEL_DELTAS = 8000;
const MAX_BLOCK_FACINGS = 4000;
const MAX_DOORS = 2000;
const MAX_COOKING_STATIONS = 500;
const MAX_WORLD_DROPS = 300;
const MAX_PICKED_LOOT = 10000;
const MAX_BIKE_STATES = 128;
const MAX_CONTAINER_SLOTS = 64;

function timingSafeTokenEqual(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const hA = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const hB = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(hA, hB);
}

function setMapCapped<K, V>(map: Map<K, V>, key: K, val: V, max: number): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= max) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, val);
}

function addSetFifo(set: Set<string>, id: string, max: number): void {
  if (set.has(id)) return;
  if (set.size >= max) {
    const oldest = set.values().next().value;
    if (oldest !== undefined) set.delete(oldest);
  }
  set.add(id);
}

function hasWorldLos(
  world: GeneratedWyomingWorld['world'],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.75) return true;
  return !world.raycast(ax, ay, az, dx / len, dy / len, dz / len, Math.max(0.25, len - 0.5), false);
}

function isLoopbackIp(ip: string): boolean {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function getClientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  if ((process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true') && typeof fwd === 'string') {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function isOriginAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser CLI/native WS clients
  const lower = origin.toLowerCase();
  if (lower === 'app://scarred') return true; // Bundled Electron standalone origin
  if (ALLOWED_ORIGINS.has(lower)) return true;
  try {
    const parsed = new URL(origin);
    const reqHost = (req.headers.host || '').toLowerCase();
    if (parsed.host.toLowerCase() === reqHost) return true;
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return true;
  } catch {
    return false;
  }
  return false;
}

function getLanJoinAddresses(port: number): string[] {
  const out: string[] = [`localhost:${port}`];
  try {
    const nets = os.networkInterfaces();
    for (const ifList of Object.values(nets)) {
      if (!ifList) continue;
      for (const info of ifList) {
        if (info.family === 'IPv4' && !info.internal && info.address) {
          out.push(`${info.address}:${port}`);
        }
      }
    }
  } catch {
    // ignore network interface read errors
  }
  return Array.from(new Set(out));
}

function sendJson(ws: WebSocket, msg: ServerNetMessage): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(msg));
  } catch (err) {
    console.warn('[MP sendJson]', err instanceof Error ? err.message : err);
  }
}

export interface ScarredMpServerHandle {
  wss: WebSocketServer;
  getStatus: (includeLanIps?: boolean) => {
    available: true;
    port: number;
    wsPath: string;
    wsUrl: string;
    lanAddress: string;
    joinAddress: string;
    playerCount: number;
    maxPlayers: number;
    seed: number;
    worldName: string;
    weatherPreset: WeatherPreset;
    startingBiome: BiomeId;
    lootDifficulty: LootDifficultyMode;
    playMode: 'survival' | 'creative';
    requiresPassword: boolean;
    uptimeSec: number;
    joinAddresses: string[];
  };
  configureWorld: (opts: Partial<NetWorldConfig> & { password?: string }) => void;
  close: () => void;
}

export function attachMultiplayerServer(
  app: Express,
  httpServer: HttpServer,
  port: number,
  initialConfig?: Partial<NetWorldConfig> & { password?: string },
): ScarredMpServerHandle {
  const startedAtMs = Date.now();
  const wsPath = '/ws';
  let serverPassword = typeof initialConfig?.password === 'string' ? initialConfig.password : '';

  let config: NetWorldConfig = {
    seed: initialConfig?.seed ?? 430720,
    weatherPreset: initialConfig?.weatherPreset ?? 'clear',
    startingBiome: initialConfig?.startingBiome ?? 'sage_plains',
    playMode: initialConfig?.playMode ?? 'survival',
    difficulty: initialConfig?.difficulty ?? 'frontier',
    lootDifficulty: initialConfig?.lootDifficulty ?? 'scarce',
    worldName: (initialConfig?.worldName ?? 'Scarred Valley').slice(0, 32),
    maxPlayers: Math.max(2, Math.min(32, initialConfig?.maxPlayers ?? MP_MAX_PLAYERS_DEFAULT)),
  };

  let genWorld!: GeneratedWyomingWorld;
  let climate!: ClimateState;
  let infected: InfectedEntity[] = [];
  let raiders: RaiderEntity[] = [];
  let wildlife: WildlifeEntity[] = [];
  let npcs: FrontierNpc[] = [];
  let birds: SkyBirdEntity[] = [];
  const infectedById = new Map<number | string, InfectedEntity>();
  const raidersById = new Map<number | string, RaiderEntity>();
  const wildlifeById = new Map<number | string, WildlifeEntity>();
  const rebuildAiIndexMaps = () => {
    infectedById.clear();
    for (let i = 0; i < infected.length; i++) infectedById.set(infected[i].id, infected[i]);
    raidersById.clear();
    for (let i = 0; i < raiders.length; i++) raidersById.set(raiders[i].id, raiders[i]);
    wildlifeById.clear();
    for (let i = 0; i < wildlife.length; i++) wildlifeById.set(wildlife[i].id, wildlife[i]);
  };
  const voxelDeltas = new Map<string, NetVoxelDelta>();
  const blockFacings = new Map<string, NetBlockFacing>();
  const doors = new Map<string, NetDoorState>();
  const pickedLootIds = new Set<string>();
  const worldDrops = new Map<string, NetWorldDrop>();
  const cookingStations = new Map<string, CookingStationState>();
  const customTeams = new Map<string, CustomTeamDef>();
  const deathPacks = new Map<string, NetWorldDrop>();
  const claimedFlags = new Map<string, { q: number; r: number; x: number; y: number; z: number; teamId: string; teamName: string; primaryHex: number; emblemPixels?: string[]; byPlayerId: string }>();
  const cookingStationPositions = new Map<string, { x: number; y: number; z: number }>();
  const containerStates = new Map<string, Array<InventorySlotItem | null>>();
  const containerPositions = new Map<string, { x: number; y: number; z: number }>();
  const bikeStates = new Map<number, {
    id: number;
    kind: 'bicycle' | 'moped' | 'kayak';
    x: number;
    y: number;
    z: number;
    yaw: number;
    speed: number;
    leanRoll: number;
    steerInput: number;
    mounted: boolean;
    passengerMounted: boolean;
    hasCrate: boolean;
    lightOn?: boolean;
    riderId: string | null;
    passengerId: string | null;
  }>();
  const lockManager = new ContainerLockManager();
  const clients = new Map<string, ServerClient>();
  let nextPlayerNum = 1;
  let tick = 0;
  let lastCollapseMs = 0;
  let sleepFastForwarding = false;

  const initWorld = (nextCfg: NetWorldConfig) => {
    config = nextCfg;
    const resolvedBiome = resolveStartingBiome(config.startingBiome);
    const resolvedWeather = resolveStartingWeather(config.weatherPreset);
    const resolvedTime = resolveStartingTime(config.startingTime);
    config = { ...config, startingBiome: resolvedBiome, weatherPreset: resolvedWeather, startingTime: resolvedTime };
    genWorld = generateWyomingWorld(config.seed, resolvedWeather, resolvedBiome);
    climate = genWorld.climate;
    applyWeatherPreset(climate, resolvedWeather, true, true);
    applyTimeOfDayPreset(climate, resolvedTime);
    voxelDeltas.clear();
    blockFacings.clear();
    doors.clear();
    pickedLootIds.clear();
    worldDrops.clear();
    cookingStations.clear();
    cookingStationPositions.clear();
    containerStates.clear();
    containerPositions.clear();
    bikeStates.clear();
    lockManager.clear();

    for (const c of genWorld.containers) {
      containerPositions.set(c.id, { x: c.x, y: c.y, z: c.z });
      if (c.slots) {
        containerStates.set(c.id, c.slots.map((s) => (s ? { ...s } : null)));
      }
    }
    const diffHpMult =
      config.difficulty === 'scavenger' ? 0.8 : config.difficulty === 'hardcore' ? 1.25 : 1.0;
    infected = spawnWyomingInfected(
      genWorld.world,
      genWorld.spawn.x,
      genWorld.spawn.z,
      config.seed,
      diffHpMult,
    );
    const safeCamps = genWorld.raiderCamps
      .filter((c) => Math.hypot(c.x - genWorld.spawn.x, c.z - genWorld.spawn.z) >= 58)
      .map((c) => ({ x: c.x, z: c.z, count: 3 }));
    resetInfectedAiCaches();
    resetRaiderAiCaches();
    resetNpcAiCaches();
    raiders = spawnRaidersAtCamps(genWorld.world, safeCamps, diffHpMult, false);
    const wSpawn = spawnWyomingWildlife(genWorld.world, config.seed, genWorld.spawn.x, genWorld.spawn.z);
    wildlife = wSpawn.animals;
    birds = wSpawn.birds;
    // Mirror SP frontier town NPCs, wandering survivor pair, and traveling traders in MP
    const livedInTownPoi =
      genWorld.pois.find((p) => {
        if (p.kind !== 'town') return false;
        const matched = genWorld.towns.find(
          (t) => Math.hypot(t.cxVx * VOXEL_SIZE - p.x, t.czVx * VOXEL_SIZE - p.z) <= 28,
        );
        return !matched?.isAbandoned;
      }) ?? genWorld.pois.find((p) => p.kind === 'town');
    npcs = livedInTownPoi ? spawnFrontierTownNpcs(genWorld.world, livedInTownPoi.x, livedInTownPoi.z) : [];
    const survAng = (config.seed * 0.618) % (Math.PI * 2);
    const survX = genWorld.spawn.x + Math.cos(survAng) * 44;
    const survZ = genWorld.spawn.z + Math.sin(survAng) * 44;
    npcs.push(...spawnWanderingSurvivorGroup(genWorld.world, survX, survZ, 2));
    const townPois = genWorld.pois.filter((p) => p.kind === 'town');
    const tradeRoute: Array<{ x: number; z: number }> = townPois.map((p) => ({ x: p.x + 8, z: p.z + 6 }));
    if (tradeRoute.length === 1) {
      const tp = townPois[0];
      const otherPoi = genWorld.pois.find((p) => p.kind === 'ranch' || p.kind === 'suburb' || p.kind === 'checkpoint' || p.kind === 'trailer_park');
      if (otherPoi) tradeRoute.push({ x: otherPoi.x + 6, z: otherPoi.z + 6 });
      else tradeRoute.push({ x: tp.x + 90, z: tp.z + 65 });
    }
    if (tradeRoute.length >= 2) {
      npcs.push(spawnTravelingTraderSurvivor(genWorld.world, tradeRoute, 0));
      if (tradeRoute.length >= 3 || townPois.length >= 2) {
        npcs.push(spawnTravelingTraderSurvivor(genWorld.world, tradeRoute, 1));
      }
    }
    rebuildAiIndexMaps();
    sleepFastForwarding = false;
  };

  initWorld(config);

  const broadcast = (msg: ServerNetMessage, excludeId?: string) => {
    const encoded = JSON.stringify(msg);
    for (const client of clients.values()) {
      if (!client.joined || client.id === excludeId) continue;
      if (client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.send(encoded);
        } catch (err) {
          console.warn('[MP broadcast]', err instanceof Error ? err.message : err);
        }
      }
    }
  };

  const sleepStatesScratch: ServerClient['state'][] = [];
  const getSleepStatus = () => {
    sleepStatesScratch.length = 0;
    for (let i = 0; i < joinedClients.length; i++) sleepStatesScratch.push(joinedClients[i].state);
    return computeSleepConsensus(sleepStatesScratch);
  };

  const canDoAction = (client: ServerClient, action: string, minIntervalMs: number): boolean => {
    const now = Date.now();
    const last = client.lastActionMs[action] ?? 0;
    if (now - last < minIntervalMs) return false;
    client.lastActionMs[action] = now;
    return true;
  };

  let joinedClients: ServerClient[] = [];
  const toDisconnectClients: ServerClient[] = [];
  const toDisconnectReasons: string[] = [];
  const quantizedPlayers: ReturnType<typeof quantizePlayerState>[] = [];
  const rebuildJoinedClients = () => {
    joinedClients = [];
    for (const c of clients.values()) {
      if (c.joined) joinedClients.push(c);
    }
  };

  const disconnectClient = (client: ServerClient, reason = 'left') => {
    if (!clients.has(client.id)) return;
    const wasOwner = client.isOwner;
    clients.delete(client.id);
    if (client.joined) rebuildJoinedClients();
    // Release any bike rider/passenger ownership held by the departing player
    for (const b of bikeStates.values()) {
      if (b.riderId === client.id) {
        b.riderId = null;
        b.mounted = false;
        b.speed = 0;
      }
      if (b.passengerId === client.id) {
        b.passengerId = null;
        b.passengerMounted = false;
      }
    }
    const released = lockManager.releaseAllForPlayer(client.id);
    for (const cid of released) {
      broadcast({ type: 'container_lock', containerId: cid, byPlayerId: null });
    }
    if (client.joined) {
      broadcast({ type: 'player_leave', playerId: client.id, name: client.state.name });
      broadcast({
        type: 'chat',
        speaker: 'SERVER',
        text: `${client.state.name} left the valley.`,
        colorHex: 0x9aa4ae,
      });
      // Promote oldest-connected remaining player to owner on disconnect
      if (wasOwner && joinedClients.length > 0) {
        let nextOwner = joinedClients[0];
        for (let i = 1; i < joinedClients.length; i++) {
          if (joinedClients[i].joinedAtMs < nextOwner.joinedAtMs) nextOwner = joinedClients[i];
        }
        nextOwner.isOwner = true;
        sendJson(nextOwner.ws, { type: 'owner_update', isOwner: true });
        broadcast({
          type: 'chat',
          speaker: 'SERVER',
          text: `${nextOwner.state.name} is now the room host.`,
          colorHex: 0xd4a259,
        });
      }
      const status = getSleepStatus();
      sleepFastForwarding = status.fastForwarding;
      broadcast({ type: 'sleep_state', status });
    }
    try { client.ws.terminate(); } catch { /* ignore */ }
  };

  const wss = new WebSocketServer({
    server: httpServer,
    path: wsPath,
    maxPayload: MP_MAX_MESSAGE_BYTES,
    verifyClient: (
      info: { origin: string; secure: boolean; req: IncomingMessage },
      cb: (res: boolean, code?: number, message?: string) => void,
    ) => {
      if (!isOriginAllowed(info.req)) {
        cb(false, 403, 'Origin not allowed');
        return;
      }
      const ip = getClientIp(info.req);
      let ipCount = 0;
      let unjoined = 0;
      for (const c of clients.values()) {
        if (c.ip === ip) ipCount++;
        if (!c.joined) unjoined++;
      }
      const perIpLimit = isLoopbackIp(ip) ? Math.max(MAX_CONNS_PER_IP, config.maxPlayers + 4) : MAX_CONNS_PER_IP;
      if (ipCount >= perIpLimit || unjoined >= 12) {
        cb(false, 429, 'Too many connections');
        return;
      }
      cb(true);
    },
  });

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    if (clients.size >= config.maxPlayers + 4) {
      sendJson(ws, { type: 'error', code: 'server_full', message: 'Server is full.' });
      ws.close();
      return;
    }

    const id = `p_${nextPlayerNum++}_${Date.now().toString(36).slice(-4)}`;
    const ip = getClientIp(req);
    const defaultOutfit = PLAYER_OUTFIT_COLORS[(nextPlayerNum - 1) % PLAYER_OUTFIT_COLORS.length].hex;
    const sp = genWorld.spawn;
    const nowConn = Date.now();
    const client: ServerClient = {
      id,
      ip,
      ws,
      joined: false,
      joinedAtMs: 0,
      connectedAtMs: nowConn,
      authInFlight: false,
      lastHelloAttemptMs: 0,
      lastInputTimeMs: nowConn,
      lastPingSentMs: 0,
      isOwner: false,
      lastHeartbeatMs: nowConn,
      msgWindowStartMs: nowConn,
      msgCountInWindow: 0,
      lastActionMs: {},
      recentShots: [],
      activeLockedContainerId: null,
      respawnBed: null,
      visiblePlayerIds: new Set(),
      authSalt: generateSaltHex(16),
      failedAuthAttempts: 0,
      simChar: createInitialCharacter(sp.x, sp.y, sp.z, sp.yaw),
      state: {
        id,
        name: `Survivor ${nextPlayerNum - 1}`,
        outfitHex: defaultOutfit,
        team: null,
        x: sp.x, y: sp.y, z: sp.z,
        vx: 0, vy: 0, vz: 0,
        yaw: sp.yaw, pitch: 0,
        stance: 'stand', anim: 'idle',
        heldItem: 'empty_hand',
        hp: 100, alive: true, sleeping: false,
        godMode: false, invisible: false,
        playMode: config.playMode,
        lastSeq: 0, pingMs: 0,
      },
    };
    clients.set(id, client);

    sendJson(ws, {
      type: 'auth_challenge',
      salt: client.authSalt,
      requiresPassword: serverPassword.length > 0,
    });

    ws.on('pong', () => {
      const t = Date.now();
      client.lastHeartbeatMs = t;
      if (client.lastPingSentMs > 0) {
        const rtt = t - client.lastPingSentMs;
        if (rtt >= 0 && rtt < 5000) {
          client.state.pingMs = client.state.pingMs === 0 ? rtt : Math.round(client.state.pingMs * 0.7 + rtt * 0.3);
        }
        client.lastPingSentMs = 0;
      }
    });

    ws.on('message', (data: string | Buffer | ArrayBuffer | Buffer[]) => {
      try {
        const now = Date.now();
        client.lastHeartbeatMs = now;
        if (now - client.msgWindowStartMs >= 1000) {
          client.msgWindowStartMs = now;
          client.msgCountInWindow = 0;
        }
        client.msgCountInWindow++;
        if (client.msgCountInWindow > 120) {
          if (client.msgCountInWindow > 220) disconnectClient(client, 'kicked (flood)');
          return;
        }

        const raw =
          typeof data === 'string'
            ? data
            : Array.isArray(data)
              ? Buffer.concat(data).toString('utf8')
              : data instanceof ArrayBuffer
                ? Buffer.from(data).toString('utf8')
                : data.toString('utf8');

        const msg = validateClientMessage(raw);
        if (!msg) return;

        if (msg.type === 'ping') {
          sendJson(ws, { type: 'pong', clientTimeMs: msg.clientTimeMs, serverTimeMs: now });
          return;
        }

        if (msg.type === 'hello') {
          // Reject duplicate hello packets and concurrent PBKDF2 hashing DoS
          if (client.joined || client.authInFlight) return;
          if (now - client.lastHelloAttemptMs < 500) return;
          client.lastHelloAttemptMs = now;
          if (joinedClients.length >= config.maxPlayers) {
            sendJson(ws, { type: 'error', code: 'server_full', message: 'Server is full.' });
            ws.close();
            return;
          }
          if (msg.protocolVersion !== MP_PROTOCOL_VERSION) {
            sendJson(ws, {
              type: 'error',
              code: 'version_mismatch',
              message: `Protocol mismatch (expected v${MP_PROTOCOL_VERSION}). Refresh client.`,
            });
            ws.close();
            return;
          }
          if (serverPassword.length > 0) {
            client.authInFlight = true;
            void (async () => {
              try {
                const expected = await derivePasswordProof(serverPassword, client.authSalt);
                const ok = await verifyPasswordProof(msg.passwordProof || '', expected);
                if (!clients.has(client.id) || client.joined) return;
                if (!ok) {
                  client.failedAuthAttempts++;
                  sendJson(ws, {
                    type: 'error',
                    code: 'auth_failed',
                    message: msg.passwordProof ? 'Incorrect server password.' : 'This server requires a password.',
                  });
                  if (client.failedAuthAttempts >= 3 || !msg.passwordProof) {
                    ws.close();
                  }
                  return;
                }
                finishJoin();
              } finally {
                client.authInFlight = false;
              }
            })();
            return;
          }
          finishJoin();
          return;
        }

        function finishJoin() {
          if (!clients.has(client.id) || client.joined) return;
          const curMsg = msg as Extract<typeof msg, { type: 'hello' }>;
          const joinedCount = joinedClients.length;
          client.state.name = sanitizePlayerName(curMsg.name);
          client.state.outfitHex = sanitizeOutfitHex(curMsg.outfitHex);
          if (curMsg.appearance) client.state.appearance = curMsg.appearance;
          client.state.team = sanitizeTeamId(curMsg.team);
          if (curMsg.customTeamId && customTeams.has(curMsg.customTeamId)) {
            client.state.customTeamId = curMsg.customTeamId;
          }
          // Strict server playMode authority — clients CANNOT escalate to creative!
          client.state.playMode = config.playMode;
          client.state.godMode = false;
          client.state.invisible = false;
          // Assign server owner strictly to the first player who joins the room
          client.isOwner = !joinedClients.some((existing) => existing.isOwner);
          if (curMsg.gear) client.state.gear = curMsg.gear;
          client.joined = true;
          client.joinedAtMs = Date.now();
          client.lastInputTimeMs = client.joinedAtMs;
          rebuildJoinedClients();

          const offsetAng = ((nextPlayerNum - 2) % 8) * (Math.PI / 4);
          const ox = sp.x + Math.cos(offsetAng) * (joinedCount >= 1 ? 1.8 : 0);
          const oz = sp.z + Math.sin(offsetAng) * (joinedCount >= 1 ? 1.8 : 0);
          const rawGroundY = genWorld.world.getGroundHeightAt(ox, oz);
          const groundY = Number.isFinite(rawGroundY) && rawGroundY >= 0 ? rawGroundY : sp.y;
          const shouldParachute = config.playMode === 'survival';
          const oy = shouldParachute ? groundY + MP_PARACHUTE_DROP_HEIGHT : groundY;
          client.state.x = ox; client.state.y = oy; client.state.z = oz;
          client.state.parachute = shouldParachute;
          client.simChar.x = ox; client.simChar.y = oy; client.simChar.z = oz;

          sendJson(ws, {
            type: 'welcome',
            playerId: id,
            isOwner: client.isOwner,
            serverTimeMs: now,
            tickHz: MP_TICK_HZ,
            config,
            timeOfDayHours: climate.timeOfDayHours,
            dayCount: climate.dayCount,
            weatherPreset: climate.preset,
            spawn: { x: ox, y: oy, z: oz, yaw: sp.yaw },
            parachute: shouldParachute,
            players: joinedClients.map((c) => quantizePlayerState(c.state)),
            voxelDeltas: Array.from(voxelDeltas.values()),
            blockFacings: Array.from(blockFacings.values()),
            doors: Array.from(doors.values()),
            pickedLootIds: Array.from(pickedLootIds).slice(-2000),
            worldDrops: Array.from(worldDrops.values()),
            deathPacks: Array.from(deathPacks.values()),
            claimedFlags: Array.from(claimedFlags.values()),
            bikes: Array.from(bikeStates.values()),
            cookingStations: Array.from(cookingStations.values()),
            containerStates: Array.from(containerStates.entries()).map(([containerId, slots]) => ({ containerId, slots })),
            lockedContainers: lockManager.entries(),
            sleepStatus: getSleepStatus(),
            customTeams: Array.from(customTeams.values()),
          });

          broadcast({ type: 'player_join', player: quantizePlayerState(client.state) }, id);
          broadcast({
            type: 'chat',
            speaker: 'SERVER',
            text: `${client.state.name} joined the valley.`,
            colorHex: 0xd4a259,
          });
        }

        if (!client.joined) return;

        switch (msg.type) {
          case 'input': {
            if (!client.state.alive) return; // Ignore movement updates while dead
            if (typeof msg.seq === 'number' && msg.seq <= client.state.lastSeq) return;
            const dtSec = Math.max(0.01, Math.min(0.25, (now - client.lastInputTimeMs) / 1000));
            client.lastInputTimeMs = now;
            const vehicleKind = msg.vehicle ?? 'none';
            const maxHorizSpeed =
              client.state.playMode === 'creative'
                ? 48
                : vehicleKind === 'moped'
                  ? 22
                  : vehicleKind === 'bike'
                    ? 15
                    : vehicleKind === 'kayak'
                      ? 11
                      : msg.sprinting
                        ? 10.5
                        : 7.5;
            const maxHorizStep = maxHorizSpeed * dtSec + 2.5;
            const isAirborneTransition = Boolean(
              (msg.parachute && !client.state.parachute) ||
                (msg.creativeFlying && !client.state.creativeFlying),
            );
            const isAirborneDrop = Boolean(msg.parachute || client.state.parachute || msg.creativeFlying);
            const maxVertStep = (client.state.playMode === 'creative' ? 60 : isAirborneDrop ? 72 : 24) * dtSec + (isAirborneDrop ? 16.0 : 3.0);
            const dStepX = msg.x - client.state.x;
            const dStepZ = msg.z - client.state.z;
            const dY = Math.abs(msg.y - client.state.y);
            if (isAirborneTransition || (isAirborneDrop && msg.y >= -10 && msg.y <= 180)) {
              if (dStepX * dStepX + dStepZ * dStepZ <= maxHorizStep * maxHorizStep * 4) {
                client.state.x = msg.x;
                client.state.z = msg.z;
              }
              client.state.y = Math.max(-10, Math.min(180, msg.y));
            } else if (dStepX * dStepX + dStepZ * dStepZ <= maxHorizStep * maxHorizStep && dY <= maxVertStep) {
              client.state.x = msg.x;
              client.state.y = Math.max(-10, Math.min(180, msg.y));
              client.state.z = msg.z;
            }
            client.state.vx = msg.vx;
            client.state.vy = msg.vy;
            client.state.vz = msg.vz;
            client.state.yaw = msg.yaw;
            client.state.pitch = msg.pitch;
            client.state.stance = msg.stance;
            client.state.anim = client.state.sleeping ? 'sleep' : msg.anim === 'dead' ? 'idle' : msg.anim;
            client.state.heldItem = msg.heldItem;
            client.state.attachments = msg.attachments;
            client.state.lightOn = msg.lightOn;
            client.state.nvgOn = Boolean(msg.nvgOn);
            client.state.lean = msg.lean ?? 0;
            client.state.vehicle = vehicleKind;
            client.state.vehicleSeat = msg.vehicleSeat === 1 ? 1 : 0;
            client.state.vehicleLean = msg.vehicleLean ?? 0;
            client.state.pedalPhase = msg.pedalPhase ?? 0;
            client.state.bodyYaw = msg.bodyYaw;
            client.state.headYaw = msg.headYaw ?? 0;
            client.state.reloading = Boolean(msg.reloading);
            client.state.reloadPhase = msg.reloadPhase ?? 0;
            client.state.swingPhase = msg.swingPhase ?? 0;
            client.state.shovePhase = msg.shovePhase ?? 0;
            client.state.eatPhase = msg.eatPhase ?? 0;
            client.state.landing = Boolean(msg.landing);
            client.state.hitTwitch = msg.hitTwitch ?? 0;
            client.state.sprinting = Boolean(msg.sprinting);
            client.state.isSwimming = Boolean(msg.isSwimming);
            client.state.onLadder = Boolean(msg.onLadder);
            client.state.aiming = Boolean(msg.aiming);
            client.state.shooting = Boolean(msg.shooting);
            client.state.parachute = Boolean(msg.parachute);
            client.state.creativeFlying = Boolean(msg.creativeFlying);
            client.state.paddlePhase = msg.paddlePhase ?? 0;
            client.state.steerInput = msg.steerInput ?? 0;
            client.state.isBlocking = Boolean(msg.isBlocking);
            // Server owns HP/alive/team — never accept client-authored HP, suicide, or mid-combat team swap
            if (client.state.godMode) {
              client.state.hp = 100;
              client.state.alive = true;
            }
            if (msg.gear) client.state.gear = msg.gear;
            if (msg.appearance) client.state.appearance = msg.appearance;
            client.state.lastSeq = msg.seq;

            client.simChar.x = client.state.x;
            client.simChar.y = client.state.y;
            client.simChar.z = client.state.z;
            client.simChar.yaw = client.state.yaw;
            client.simChar.stance = client.state.stance;
            client.simChar.bio.alive = client.state.alive;
            client.simChar.stealthVisibility = client.state.invisible
              ? 0
              : client.state.stance === 'prone' ? 0.38 : client.state.stance === 'crouch' ? 0.65 : 1.0;

            if (!client.state.alive && client.state.sleeping) {
              client.state.sleeping = false;
              const status = getSleepStatus();
              sleepFastForwarding = status.fastForwarding;
              broadcast({ type: 'sleep_state', status });
            }
            break;
          }

          case 'voxel_edit': {
            if (!client.state.alive || !canDoAction(client, 'voxel_edit', 45)) return;
            if (msg.vy <= 1 || msg.vy > 127) return; // Protect bedrock & world height ceiling
            const d = Math.hypot(msg.vx * VOXEL_SIZE - client.state.x, msg.vz * VOXEL_SIZE - client.state.z);
            if (d > (client.state.playMode === 'creative' ? 28 : 16)) return;
            const key = `${msg.vx},${msg.vy},${msg.vz}`;
            if (genWorld.world.isUnbreakableAt(msg.vx, msg.vy, msg.vz) && client.state.playMode !== 'creative') return;
            const delta: NetVoxelDelta = { vx: msg.vx, vy: msg.vy, vz: msg.vz, blockId: msg.blockId };
            genWorld.world.ensureColumn(Math.floor(msg.vx / 16), Math.floor(msg.vz / 16));
            genWorld.world.setBlock(msg.vx, msg.vy, msg.vz, msg.blockId, false);
            const setVoxelDeltaCapped = (dk: string, dVal: NetVoxelDelta) => {
              if (voxelDeltas.size >= MAX_VOXEL_DELTAS && !voxelDeltas.has(dk)) {
                const oldest = voxelDeltas.keys().next().value;
                if (oldest) voxelDeltas.delete(oldest);
              }
              voxelDeltas.set(dk, dVal);
            };
            setVoxelDeltaCapped(key, delta);
            broadcast({ type: 'voxel_delta', delta, byPlayerId: id });

            if (msg.blockId === BLOCK_IDS.AIR && now - lastCollapseMs >= 160) {
              lastCollapseMs = now;
              const collapse = solveStructuralCollapse(genWorld.world, [{ vx: msg.vx, vy: msg.vy, vz: msg.vz }]);
              const removedVoxels: Array<{ vx: number; vy: number; vz: number }> = [];
              for (const body of collapse.detachedBodies) {
                for (const cell of body.cells) {
                  const rv = {
                    vx: Math.floor((body.cx + cell.rx) / VOXEL_SIZE),
                    vy: Math.floor((body.cy + cell.ry) / VOXEL_SIZE),
                    vz: Math.floor((body.cz + cell.rz) / VOXEL_SIZE),
                  };
                  // Ensure server collision grid mirrors removed collapse cells immediately
                  if (rv.vy > 1 && rv.vy <= 127) {
                    genWorld.world.setBlock(rv.vx, rv.vy, rv.vz, BLOCK_IDS.AIR, false);
                  }
                  removedVoxels.push(rv);
                  setVoxelDeltaCapped(`${rv.vx},${rv.vy},${rv.vz}`, { vx: rv.vx, vy: rv.vy, vz: rv.vz, blockId: BLOCK_IDS.AIR });
                }
              }
              if (removedVoxels.length > 0) {
                broadcast({ type: 'collapse', event: { sourceVx: msg.vx, sourceVy: msg.vy, sourceVz: msg.vz, removedVoxels } });
                for (const rv of removedVoxels) {
                  for (const other of clients.values()) {
                    if (other.respawnBed && isBedSupportedByBlock(other.respawnBed, rv.vx, rv.vy, rv.vz, VOXEL_SIZE)) {
                      other.respawnBed = null;
                    }
                  }
                }
              }
            }
            if (msg.blockId === BLOCK_IDS.AIR) {
              for (const other of clients.values()) {
                if (other.respawnBed && isBedSupportedByBlock(other.respawnBed, msg.vx, msg.vy, msg.vz, VOXEL_SIZE)) {
                  other.respawnBed = null;
                }
              }
            }
            break;
          }

          case 'voxel_batch': {
            if (!client.state.alive || !canDoAction(client, 'voxel_batch', 60)) return;
            const maxReach = client.state.playMode === 'creative' ? 36 : 20;
            const accepted: NetVoxelDelta[] = [];
            const airSources: Array<{ vx: number; vy: number; vz: number }> = [];
            const setVoxelDeltaCapped = (dk: string, dVal: NetVoxelDelta) => {
              if (voxelDeltas.size >= MAX_VOXEL_DELTAS && !voxelDeltas.has(dk)) {
                const oldest = voxelDeltas.keys().next().value;
                if (oldest) voxelDeltas.delete(oldest);
              }
              voxelDeltas.set(dk, dVal);
            };
            for (const c of msg.deltas) {
              if (c.vy <= 1 || c.vy > 127) continue;
              const d = Math.hypot(c.vx * VOXEL_SIZE - client.state.x, c.vz * VOXEL_SIZE - client.state.z);
              if (d > maxReach) continue;
              if (genWorld.world.isUnbreakableAt(c.vx, c.vy, c.vz) && client.state.playMode !== 'creative') continue;
              const delta: NetVoxelDelta = { vx: c.vx, vy: c.vy, vz: c.vz, blockId: c.blockId };
              genWorld.world.ensureColumn(Math.floor(c.vx / 16), Math.floor(c.vz / 16));
              genWorld.world.setBlock(c.vx, c.vy, c.vz, c.blockId, false);
              setVoxelDeltaCapped(`${c.vx},${c.vy},${c.vz}`, delta);
              accepted.push(delta);
              if (c.blockId === BLOCK_IDS.AIR && airSources.length < 16) {
                airSources.push({ vx: c.vx, vy: c.vy, vz: c.vz });
              }
            }
            if (accepted.length === 0) break;
            broadcast({ type: 'voxel_batch', deltas: accepted, byPlayerId: id });
            if (airSources.length > 0 && now - lastCollapseMs >= 160) {
              lastCollapseMs = now;
              const collapse = solveStructuralCollapse(genWorld.world, airSources);
              const removedVoxels: Array<{ vx: number; vy: number; vz: number }> = [];
              for (const body of collapse.detachedBodies) {
                for (const cell of body.cells) {
                  const rv = {
                    vx: Math.floor((body.cx + cell.rx) / VOXEL_SIZE),
                    vy: Math.floor((body.cy + cell.ry) / VOXEL_SIZE),
                    vz: Math.floor((body.cz + cell.rz) / VOXEL_SIZE),
                  };
                  if (rv.vy > 1 && rv.vy <= 127) {
                    genWorld.world.setBlock(rv.vx, rv.vy, rv.vz, BLOCK_IDS.AIR, false);
                  }
                  removedVoxels.push(rv);
                  setVoxelDeltaCapped(`${rv.vx},${rv.vy},${rv.vz}`, { vx: rv.vx, vy: rv.vy, vz: rv.vz, blockId: BLOCK_IDS.AIR });
                }
              }
              if (removedVoxels.length > 0) {
                const src = airSources[0];
                broadcast({ type: 'collapse', event: { sourceVx: src.vx, sourceVy: src.vy, sourceVz: src.vz, removedVoxels } });
                for (const rv of removedVoxels) {
                  for (const other of clients.values()) {
                    if (other.respawnBed && isBedSupportedByBlock(other.respawnBed, rv.vx, rv.vy, rv.vz, VOXEL_SIZE)) {
                      other.respawnBed = null;
                    }
                  }
                }
              }
            }
            for (const src of airSources) {
              for (const other of clients.values()) {
                if (other.respawnBed && isBedSupportedByBlock(other.respawnBed, src.vx, src.vy, src.vz, VOXEL_SIZE)) {
                  other.respawnBed = null;
                }
              }
            }
            break;
          }

          case 'block_facing': {
            if (!client.state.alive || !canDoAction(client, 'block_facing', 50)) return;
            const d = Math.hypot(msg.vx * VOXEL_SIZE - client.state.x, msg.vz * VOXEL_SIZE - client.state.z);
            if (d > 16) return;
            const facing: NetBlockFacing = { vx: msg.vx, vy: msg.vy, vz: msg.vz, yaw: msg.yaw };
            genWorld.world.ensureColumn(Math.floor(msg.vx / 16), Math.floor(msg.vz / 16));
            genWorld.world.setBlockFacing(msg.vx, msg.vy, msg.vz, (((Math.round(msg.yaw) % 4) + 4) % 4) as 0 | 1 | 2 | 3);
            setMapCapped(blockFacings, `${msg.vx},${msg.vy},${msg.vz}`, facing, MAX_BLOCK_FACINGS);
            broadcast({ type: 'block_facing', facing, byPlayerId: id }, id);
            break;
          }

          case 'door_toggle': {
            if (!client.state.alive || !canDoAction(client, 'door_toggle', 120)) return;
            const d = Math.hypot(msg.vx * VOXEL_SIZE - client.state.x, msg.vz * VOXEL_SIZE - client.state.z);
            if (d > 10) return;
            genWorld.world.ensureColumn(Math.floor(msg.vx / 16), Math.floor(msg.vz / 16));
            const existingBid = genWorld.world.getBlock(msg.vx, msg.vy, msg.vz);
            const openMap: Record<number, number> = {
              [BLOCK_IDS.PINE_DOOR_PANEL]: BLOCK_IDS.PINE_DOOR_OPEN,
              [BLOCK_IDS.IRON_DOOR_CLOSED]: BLOCK_IDS.IRON_DOOR_OPEN,
              [BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED]: BLOCK_IDS.VAULT_BLAST_DOOR_OPEN,
              [BLOCK_IDS.WOOD_TRAPDOOR_CLOSED]: BLOCK_IDS.WOOD_TRAPDOOR_OPEN,
              [BLOCK_IDS.VAULT_TRAPDOOR_CLOSED]: BLOCK_IDS.VAULT_TRAPDOOR_OPEN,
            };
            const closeMap: Record<number, number> = {
              [BLOCK_IDS.PINE_DOOR_OPEN]: BLOCK_IDS.PINE_DOOR_PANEL,
              [BLOCK_IDS.IRON_DOOR_OPEN]: BLOCK_IDS.IRON_DOOR_CLOSED,
              [BLOCK_IDS.VAULT_BLAST_DOOR_OPEN]: BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED,
              [BLOCK_IDS.WOOD_TRAPDOOR_OPEN]: BLOCK_IDS.WOOD_TRAPDOOR_CLOSED,
              [BLOCK_IDS.VAULT_TRAPDOOR_OPEN]: BLOCK_IDS.VAULT_TRAPDOOR_CLOSED,
            };
            const nextBid = msg.open ? openMap[existingBid] : closeMap[existingBid];
            const isDoorBlock =
              nextBid !== undefined ||
              existingBid === BLOCK_IDS.PINE_DOOR_PANEL ||
              existingBid === BLOCK_IDS.PINE_DOOR_OPEN ||
              existingBid === BLOCK_IDS.IRON_DOOR_CLOSED ||
              existingBid === BLOCK_IDS.IRON_DOOR_OPEN ||
              existingBid === BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED ||
              existingBid === BLOCK_IDS.VAULT_BLAST_DOOR_OPEN ||
              existingBid === BLOCK_IDS.WOOD_TRAPDOOR_CLOSED ||
              existingBid === BLOCK_IDS.WOOD_TRAPDOOR_OPEN ||
              existingBid === BLOCK_IDS.VAULT_TRAPDOOR_CLOSED ||
              existingBid === BLOCK_IDS.VAULT_TRAPDOOR_OPEN;
            if (!isDoorBlock && !doors.has(`${msg.vx},${msg.vy},${msg.vz}`)) return;
            if (nextBid !== undefined) {
              // Mirror multi-voxel flood-fill on server world so AI pathing & late joiners stay synchronized
              const q: Array<[number, number, number]> = [[msg.vx, msg.vy, msg.vz]];
              const seen = new Set<string>([`${msg.vx},${msg.vy},${msg.vz}`]);
              while (q.length > 0 && seen.size <= 18) {
                const [cx, cy, cz] = q.shift()!;
                genWorld.world.setBlock(cx, cy, cz, nextBid, false);
                const dk = `${cx},${cy},${cz}`;
                if (voxelDeltas.size < MAX_VOXEL_DELTAS || voxelDeltas.has(dk)) {
                  voxelDeltas.set(dk, { vx: cx, vy: cy, vz: cz, blockId: nextBid });
                }
                const nbrs: Array<[number, number, number]> = [
                  [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
                ];
                for (let ni = 0; ni < 6; ni++) {
                  const nx = cx + nbrs[ni][0];
                  const ny = cy + nbrs[ni][1];
                  const nz = cz + nbrs[ni][2];
                  const nk = `${nx},${ny},${nz}`;
                  if (!seen.has(nk) && genWorld.world.getBlock(nx, ny, nz) === existingBid) {
                    seen.add(nk);
                    q.push([nx, ny, nz]);
                  }
                }
              }
            }
            const key = `${msg.vx},${msg.vy},${msg.vz}`;
            const door: NetDoorState = { vx: msg.vx, vy: msg.vy, vz: msg.vz, open: msg.open };
            setMapCapped(doors, key, door, MAX_DOORS);
            broadcast({ type: 'door_toggle', door, byPlayerId: id });
            break;
          }

          case 'container_open': {
            if (!client.state.alive) return;
            let pos = containerPositions.get(msg.containerId);
            if (!pos && (msg.containerId.startsWith('moped_crate_') || msg.containerId.startsWith('body_') || msg.containerId.startsWith('death_pack_'))) {
              pos = { x: client.state.x, y: client.state.y, z: client.state.z };
              containerPositions.set(msg.containerId, pos);
            }
            if (!pos || Math.hypot(pos.x - client.state.x, pos.z - client.state.z) > 10) {
              sendJson(ws, { type: 'container_lock', containerId: msg.containerId, byPlayerId: null, denied: true });
              return;
            }
            // Enforce max 1 locked container per player
            if (client.activeLockedContainerId && client.activeLockedContainerId !== msg.containerId) {
              if (lockManager.release(client.activeLockedContainerId, id)) {
                broadcast({ type: 'container_lock', containerId: client.activeLockedContainerId, byPlayerId: null });
              }
              client.activeLockedContainerId = null;
            }
            if (lockManager.tryLock(msg.containerId, id)) {
              client.activeLockedContainerId = msg.containerId;
              broadcast({ type: 'container_lock', containerId: msg.containerId, byPlayerId: id });
              const curSlots = containerStates.get(msg.containerId);
              if (curSlots) sendJson(ws, { type: 'container_update', containerId: msg.containerId, slots: curSlots });
            } else {
              sendJson(ws, {
                type: 'container_lock',
                containerId: msg.containerId,
                byPlayerId: lockManager.getHolder(msg.containerId),
                denied: true,
              });
            }
            break;
          }

          case 'container_close': {
            if (lockManager.release(msg.containerId, id)) {
              if (client.activeLockedContainerId === msg.containerId) client.activeLockedContainerId = null;
              broadcast({ type: 'container_lock', containerId: msg.containerId, byPlayerId: null });
            }
            break;
          }

          case 'container_transfer': {
            if (!client.state.alive || !lockManager.isLockedBy(msg.containerId, id)) return;
            if (!canDoAction(client, 'container_tx', 40)) return;
            const pos = containerPositions.get(msg.containerId);
            if (!pos || Math.hypot(pos.x - client.state.x, pos.z - client.state.z) > 10) return;
            if (msg.slotIndex < 0 || msg.slotIndex >= MAX_CONTAINER_SLOTS) return;
            const cur = containerStates.get(msg.containerId) ?? [];
            const next = [...cur];
            while (next.length <= msg.slotIndex) next.push(null);
            next[msg.slotIndex] = msg.nextSlot;
            containerStates.set(msg.containerId, next);
            broadcast({ type: 'container_update', containerId: msg.containerId, slots: next, requestId: msg.requestId });
            break;
          }

          case 'container_sync': {
            // Strictly require registered container, active lock ownership, distance, and bounded slots
            if (!client.state.alive || !lockManager.isLockedBy(msg.containerId, id)) return;
            if (!canDoAction(client, 'container_sync', 60)) return;
            const pos = containerPositions.get(msg.containerId);
            if (!pos || Math.hypot(pos.x - client.state.x, pos.z - client.state.z) > 10) return;
            if (msg.slots.length > MAX_CONTAINER_SLOTS) return;
            const boundedSlots = msg.slots.slice(0, MAX_CONTAINER_SLOTS).map((s) => (s ? { ...s } : null));
            containerStates.set(msg.containerId, boundedSlots);
            broadcast({ type: 'container_update', containerId: msg.containerId, slots: boundedSlots });
            break;
          }

          case 'cooking_sync': {
            if (!client.state.alive || !canDoAction(client, 'cooking_sync', 120)) return;
            const sk = msg.station.stationKey;
            const existingPos = cookingStationPositions.get(sk);
            if (existingPos && Math.hypot(existingPos.x - client.state.x, existingPos.z - client.state.z) > 14) return;
            if (!existingPos) {
              setMapCapped(
                cookingStationPositions,
                sk,
                { x: client.state.x, y: client.state.y, z: client.state.z },
                MAX_COOKING_STATIONS,
              );
            }
            setMapCapped(cookingStations, sk, msg.station, MAX_COOKING_STATIONS);
            broadcast({ type: 'cooking_sync', station: msg.station, byPlayerId: id }, id);
            break;
          }

          case 'loot_pickup': {
            if (!client.state.alive || !canDoAction(client, 'loot_pickup', 60)) return;
            if (pickedLootIds.has(msg.lootId)) {
              sendJson(ws, { type: 'loot_picked', lootId: msg.lootId, byPlayerId: id, accepted: false });
              return;
            }
            const drop = worldDrops.get(msg.lootId);
            if (drop && Math.hypot(drop.x - client.state.x, drop.z - client.state.z) > 10) {
              sendJson(ws, { type: 'loot_picked', lootId: msg.lootId, byPlayerId: id, accepted: false });
              return;
            }
            addSetFifo(pickedLootIds, msg.lootId, MAX_PICKED_LOOT);
            worldDrops.delete(msg.lootId);
            broadcast({ type: 'loot_picked', lootId: msg.lootId, byPlayerId: id, accepted: true });
            break;
          }

          case 'world_drop': {
            if (!client.state.alive || !canDoAction(client, 'world_drop', 100)) return;
            if (worldDrops.has(msg.drop.lootId)) return; // Never allow overwriting existing drop IDs
            const d = Math.hypot(msg.drop.x - client.state.x, msg.drop.z - client.state.z);
            if (d > 10) return;
            setMapCapped(worldDrops, msg.drop.lootId, msg.drop, MAX_WORLD_DROPS);
            broadcast({ type: 'world_drop', drop: msg.drop, byPlayerId: id }, id);
            break;
          }

          case 'projectile_fire': {
            if (!client.state.alive || !canDoAction(client, 'fire', 30)) return;
            const pd = Math.hypot(msg.proj.x - client.state.x, msg.proj.z - client.state.z);
            if (pd > 6) return;
            // Record verified recent shot for hit validation
            client.recentShots.push({ atMs: now, x: client.state.x, y: client.state.y + 1.5, z: client.state.z });
            if (client.recentShots.length > 8) client.recentShots.shift();
            const p = { ...msg.proj, ownerId: id };
            broadcast({ type: 'projectile', proj: p }, id);
            break;
          }

          case 'player_hit': {
            if (!client.state.alive || !canDoAction(client, 'pvp_hit', 70)) return;
            const target = clients.get(msg.targetId);
            if (!target || !target.joined || !target.state.alive || target.id === id || target.state.godMode) return;
            // Reject friendly fire ONLY between players sharing a real joined team or custom team
            if (areSameJoinedTeam(client.state.team, target.state.team)) return;
            if (client.state.customTeamId && client.state.customTeamId === target.state.customTeamId) return;
            const tdx = target.state.x - client.state.x;
            const tdz = target.state.z - client.state.z;
            const distSq = tdx * tdx + tdz * tdz;
            if (distSq > 14400) return;
            const hasRecentShot = client.recentShots.some((s) => now - s.atMs <= 1600);
            if (distSq > 20.25 && !hasRecentShot) return;
            if (!hasWorldLos(genWorld.world, client.state.x, client.state.y + 1.5, client.state.z, target.state.x, target.state.y + 1.2, target.state.z)) {
              return;
            }
            // Server-capped hit-zone damage bounds
            const zoneCap =
              msg.zone === 'head' ? 65 : msg.zone === 'neck' ? 50 : msg.zone === 'thorax' ? 38 : msg.zone === 'abdomen' || msg.zone === 'pelvis' ? 32 : 24;
            const meleeCap = distSq <= 20.25 && !hasRecentShot ? 28 : zoneCap;
            const dmg = Math.max(1, Math.min(meleeCap, Math.round(msg.damage)));
            const nextHp = Math.max(0, target.state.hp - dmg);
            target.state.hp = nextHp;
            if (nextHp <= 0) {
              target.state.alive = false;
              target.state.anim = 'dead';
              target.state.sleeping = false;
              const dLen = Math.hypot(tdx, tdz) || 1;
              const impScale = msg.zone === 'head' ? 6.2 : dmg >= 30 ? 5.2 : 4.2;
              target.state.deathImpulseX = (tdx / dLen) * impScale;
              target.state.deathImpulseZ = (tdz / dLen) * impScale;
              target.state.deathZone = msg.zone;
              const sev: { head?: boolean; leftArm?: boolean; rightArm?: boolean; leftLeg?: boolean; rightLeg?: boolean } = {};
              if (msg.zone === 'head' && dmg >= 36) sev.head = true;
              else if (msg.zone === 'leftArm' && dmg >= 20) sev.leftArm = true;
              else if (msg.zone === 'rightArm' && dmg >= 20) sev.rightArm = true;
              else if (msg.zone === 'leftLeg' && dmg >= 20) sev.leftLeg = true;
              else if (msg.zone === 'rightLeg' && dmg >= 20) sev.rightLeg = true;
              target.state.severedLimbs = Object.keys(sev).length > 0 ? sev : undefined;
              broadcast({
                type: 'player_damage',
                targetId: target.id,
                attackerId: id,
                damage: dmg,
                hp: nextHp,
                zone: msg.zone,
                deathImpulseX: target.state.deathImpulseX,
                deathImpulseZ: target.state.deathImpulseZ,
                deathZone: target.state.deathZone,
                severedLimbs: target.state.severedLimbs,
              });
            } else {
              broadcast({ type: 'player_damage', targetId: target.id, attackerId: id, damage: dmg, hp: nextHp, zone: msg.zone });
            }
            break;
          }

          case 'ai_damage': {
            if (!client.state.alive || !canDoAction(client, 'ai_hit', 8)) return;
            const hasRecentShot = client.recentShots.some((s) => now - s.atMs <= 2200);
            const target =
              msg.kind === 'infected'
                ? infectedById.get(msg.id)
                : msg.kind === 'raider'
                  ? raidersById.get(msg.id)
                  : msg.kind === 'wildlife'
                    ? wildlifeById.get(msg.id)
                    : undefined;
            if (!target || !target.alive) return;
            const tdx = target.x - client.state.x;
            const tdz = target.z - client.state.z;
            const distSq = tdx * tdx + tdz * tdz;
            if (distSq > 14400) return;
            if (distSq > 36 && !hasRecentShot) return;
            if (distSq > 16) {
              const eyeY = client.state.y + 1.5;
              const losOk =
                hasWorldLos(genWorld.world, client.state.x, eyeY, client.state.z, target.x, target.y + 1.0, target.z) ||
                hasWorldLos(genWorld.world, client.state.x, eyeY, client.state.z, target.x, target.y + 0.35, target.z) ||
                hasWorldLos(genWorld.world, client.state.x, eyeY, client.state.z, target.x, target.y + 1.45, target.z);
              if (!losOk) return;
            }
            const maxAiDmg = distSq <= 36 && !hasRecentShot ? 180 : 260;
            const dmg = Math.max(1, Math.min(maxAiDmg, msg.damage));
            target.hp = Math.max(0, target.hp - dmg);
            if (target.hp <= 0) target.alive = false;
            break;
          }

          case 'explosion': {
            if (!client.state.alive || !canDoAction(client, 'explosion', 250)) return;
            const edx = msg.x - client.state.x;
            const edz = msg.z - client.state.z;
            if (edx * edx + edz * edz > 10000) return;
            const expR = Math.max(2, Math.min(18, msg.radiusM || 6));
            const expR2 = expR * expR;
            for (const inf of infectedById.values()) {
              if (!inf.alive) continue;
              const dx = inf.x - msg.x;
              const dz = inf.z - msg.z;
              const d2 = dx * dx + dz * dz;
              if (d2 <= expR2) {
                const falloff = 1 - Math.sqrt(d2) / expR;
                inf.hp = Math.max(0, inf.hp - Math.round(145 * falloff));
                if (inf.hp <= 0) inf.alive = false;
              }
            }
            for (const r of raidersById.values()) {
              if (!r.alive) continue;
              const dx = r.x - msg.x;
              const dz = r.z - msg.z;
              const d2 = dx * dx + dz * dz;
              if (d2 <= expR2) {
                const falloff = 1 - Math.sqrt(d2) / expR;
                r.hp = Math.max(0, r.hp - Math.round(135 * falloff));
                if (r.hp <= 0) r.alive = false;
              }
            }
            for (let ci = 0; ci < joinedClients.length; ci++) {
              const target = joinedClients[ci];
              if (!target.state.alive || target.state.playMode === 'creative') continue;
              const dx = target.state.x - msg.x;
              const dz = target.state.z - msg.z;
              const d2 = dx * dx + dz * dz;
              if (d2 <= expR2) {
                const falloff = 1 - Math.sqrt(d2) / expR;
                const dmg = Math.max(1, Math.round(78 * falloff));
                target.state.hp = Math.max(0, target.state.hp - dmg);
                if (target.state.hp <= 0) target.state.alive = false;
                broadcast({
                  type: 'player_damage',
                  targetId: target.id,
                  attackerId: id,
                  damage: dmg,
                  hp: target.state.hp,
                  zone: 'torso',
                });
              }
            }
            broadcast({ type: 'explosion', x: msg.x, y: msg.y, z: msg.z, radiusM: msg.radiusM, byPlayerId: id }, id);
            break;
          }

          case 'car_alarm': {
            if (!canDoAction(client, 'car_alarm', 600)) return;
            if (Math.hypot(msg.x - client.state.x, msg.z - client.state.z) > 120) return;
            broadcast(
              {
                type: 'car_alarm',
                propId: msg.propId,
                x: msg.x,
                y: msg.y,
                z: msg.z,
                remaining: msg.remaining,
                byPlayerId: id,
              },
              id,
            );
            break;
          }

          case 'town_event': {
            if (!canDoAction(client, 'town_event', 1500)) return;
            const repDelta = msg.status === 'victory' ? 35 : msg.status === 'failed' ? -20 : 0;
            const scripDelta = msg.status === 'victory' ? 15 : 0;
            broadcast(
              {
                type: 'town_event',
                townName: msg.townName,
                status: msg.status,
                threatKind: msg.threatKind,
                repDelta,
                scripDelta,
                byPlayerId: id,
              },
              id,
            );
            break;
          }

          case 'bike_sync': {
            if (!client.state.alive || !canDoAction(client, 'bike_sync', 45)) return;
            const prevBike = bikeStates.get(msg.id);
            const bikeDist = Math.hypot(msg.x - client.state.x, msg.z - client.state.z);
            if (prevBike && prevBike.riderId && prevBike.riderId !== id) {
              // Allow non-driver passenger to update passenger seat state only
              if (bikeDist > 12) return;
              if (prevBike.passengerId && prevBike.passengerId !== id) return;
              prevBike.passengerMounted = msg.passengerMounted;
              prevBike.passengerId = msg.passengerMounted ? id : null;
              broadcast(
                {
                  type: 'bike_sync',
                  id: prevBike.id,
                  kind: prevBike.kind,
                  x: prevBike.x,
                  y: prevBike.y,
                  z: prevBike.z,
                  yaw: prevBike.yaw,
                  speed: prevBike.speed,
                  leanRoll: prevBike.leanRoll,
                  steerInput: prevBike.steerInput,
                  mounted: prevBike.mounted,
                  passengerMounted: prevBike.passengerMounted,
                  hasCrate: prevBike.hasCrate,
                  lightOn: prevBike.lightOn,
                  byPlayerId: id,
                },
                id,
              );
              break;
            }
            if (bikeDist > (msg.mounted ? 12 : 18)) return;
            const nextPassengerId = msg.passengerMounted
              ? (prevBike?.passengerId ?? (msg.mounted ? null : id))
              : (prevBike?.passengerId === id ? null : prevBike?.passengerId ?? null);
            const nextBike = {
              id: msg.id,
              kind: msg.kind,
              x: msg.x,
              y: msg.y,
              z: msg.z,
              yaw: msg.yaw,
              speed: msg.speed,
              leanRoll: msg.leanRoll,
              steerInput: msg.steerInput,
              mounted: msg.mounted,
              passengerMounted: msg.passengerMounted,
              hasCrate: msg.hasCrate,
              lightOn: msg.lightOn ?? prevBike?.lightOn,
              riderId: msg.mounted ? id : null,
              passengerId: nextPassengerId,
            };
            setMapCapped(bikeStates, msg.id, nextBike, MAX_BIKE_STATES);
            broadcast(
              {
                type: 'bike_sync',
                id: nextBike.id,
                kind: nextBike.kind,
                x: nextBike.x,
                y: nextBike.y,
                z: nextBike.z,
                yaw: nextBike.yaw,
                speed: nextBike.speed,
                leanRoll: nextBike.leanRoll,
                steerInput: nextBike.steerInput,
                mounted: nextBike.mounted,
                passengerMounted: nextBike.passengerMounted,
                hasCrate: nextBike.hasCrate,
                lightOn: nextBike.lightOn,
                byPlayerId: id,
              },
              id,
            );
            break;
          }

          case 'sleep_set': {
            if (!canDoAction(client, 'sleep', 250)) return;
            client.state.sleeping = msg.sleeping && client.state.alive;
            client.state.anim = client.state.sleeping ? 'sleep' : 'idle';
            const status = getSleepStatus();
            sleepFastForwarding = status.fastForwarding;
            if (sleepFastForwarding) {
              const nextDay = climate.timeOfDayHours >= 6.5 ? climate.dayCount + 1 : climate.dayCount;
              climate.dayCount = nextDay;
              climate.timeOfDayHours = 6.5;
              sleepFastForwarding = false;
              for (const c of clients.values()) {
                if (c.joined) {
                  c.state.sleeping = false;
                  if (c.state.alive) c.state.anim = 'idle';
                }
              }
              broadcast({ type: 'sleep_state', status: getSleepStatus(), wakeupHours: 6.5, dayCount: climate.dayCount });
            } else {
              broadcast({ type: 'sleep_state', status, dayCount: climate.dayCount });
            }
            break;
          }

          case 'set_respawn_bed': {
            client.respawnBed = {
              bedId: msg.bedId,
              label: msg.label,
              x: msg.x,
              y: msg.y,
              z: msg.z,
              yaw: msg.yaw,
            };
            break;
          }

          case 'clear_respawn_bed': {
            client.respawnBed = null;
            break;
          }

          case 'respawn': {
            // Only allow respawn when actually dead (prevents free heal/teleport exploits!)
            if (client.state.alive) return;
            const bed = client.respawnBed;
            if (bed) {
              const bx = bed.x;
              const by = bed.y + 0.08;
              const bz = bed.z;
              const byaw = bed.yaw;
              client.state.x = bx; client.state.y = by; client.state.z = bz;
              client.state.vx = 0; client.state.vy = 0; client.state.vz = 0;
              client.state.hp = 100; client.state.alive = true;
              client.state.sleeping = false; client.state.anim = 'idle';
              client.state.deathImpulseX = undefined;
              client.state.deathImpulseZ = undefined;
              client.state.deathZone = undefined;
              client.state.severedLimbs = undefined;
              client.simChar.x = bx; client.simChar.y = by; client.simChar.z = bz;
              client.simChar.bio.alive = true;
              broadcast({
                type: 'player_respawn',
                playerId: id,
                x: bx,
                y: by,
                z: bz,
                yaw: byaw,
                hp: 100,
                parachute: false,
                usedBed: true,
              });
              break;
            }
            const ox = genWorld.spawn.x + (Math.random() - 0.5) * 3;
            const oz = genWorld.spawn.z + (Math.random() - 0.5) * 3;
            const rawGroundY = genWorld.world.getGroundHeightAt(ox, oz);
            const groundY = Number.isFinite(rawGroundY) && rawGroundY >= 0 ? rawGroundY : genWorld.spawn.y;
            const oy = groundY + MP_PARACHUTE_DROP_HEIGHT;
            client.state.x = ox; client.state.y = oy; client.state.z = oz;
            client.state.vx = 0; client.state.vy = -2.2; client.state.vz = 0;
            client.state.hp = 100; client.state.alive = true;
            client.state.sleeping = false; client.state.anim = 'idle';
            client.state.deathImpulseX = undefined;
            client.state.deathImpulseZ = undefined;
            client.state.deathZone = undefined;
            client.state.severedLimbs = undefined;
            client.simChar.x = ox; client.simChar.y = oy; client.simChar.z = oz;
            client.simChar.bio.alive = true;
            broadcast({
              type: 'player_respawn',
              playerId: id,
              x: ox,
              y: oy,
              z: oz,
              yaw: genWorld.spawn.yaw,
              hp: 100,
              parachute: true,
              usedBed: false,
            });
            break;
          }

          case 'chat': {
            if (!canDoAction(client, 'chat', 400)) return;
            broadcast({ type: 'chat', speaker: client.state.name, text: msg.text, colorHex: client.state.outfitHex });
            break;
          }

          case 'team_create': {
            const safe = sanitizeCustomTeam({
              ...msg.team,
              leaderId: client.id,
              leaderName: client.state.name,
            });
            if (!safe) break;
            if (customTeams.size >= 24 && !customTeams.has(safe.id)) break;
            customTeams.set(safe.id, safe);
            client.state.customTeamId = safe.id;
            broadcast({ type: 'teams_sync', teams: Array.from(customTeams.values()) });
            broadcast({
              type: 'chat',
              speaker: 'SERVER',
              text: `${client.state.name} formed team "${safe.name}".`,
              colorHex: safe.primaryHex,
            });
            break;
          }

          case 'team_join': {
            if (!msg.teamId) {
              client.state.customTeamId = null;
              break;
            }
            const targetTeam = customTeams.get(msg.teamId);
            if (!targetTeam) break;
            client.state.customTeamId = targetTeam.id;
            broadcast({
              type: 'chat',
              speaker: 'SERVER',
              text: `${client.state.name} joined "${targetTeam.name}".`,
              colorHex: targetTeam.primaryHex,
            });
            break;
          }

          case 'death_pack_spawn': {
            if (!canDoAction(client, 'death_pack_spawn', 800)) break;
            if (deathPacks.size >= 120) {
              const firstKey = deathPacks.keys().next().value;
              if (firstKey !== undefined) deathPacks.delete(firstKey);
            }
            deathPacks.set(msg.pack.lootId, msg.pack);
            broadcast({ type: 'death_pack_spawn', pack: msg.pack, byPlayerId: client.id });
            break;
          }

          case 'flag_claim': {
            if (!client.state.alive || !canDoAction(client, 'flag_claim', 1500)) return;
            const fd = Math.hypot(msg.x - client.state.x, msg.z - client.state.z);
            if (fd > 12) return;
            if (client.state.customTeamId && msg.teamId !== client.state.customTeamId) return;
            const claim = {
              q: msg.q,
              r: msg.r,
              x: msg.x,
              y: msg.y,
              z: msg.z,
              teamId: msg.teamId,
              teamName: msg.teamName,
              primaryHex: msg.primaryHex,
              emblemPixels: msg.emblemPixels,
              byPlayerId: client.id,
            };
            setMapCapped(claimedFlags, `${msg.q},${msg.r}`, claim, 256);
            broadcast({ type: 'flag_claimed', ...claim });
            broadcast({
              type: 'chat',
              speaker: 'TERRITORY',
              text: `${msg.teamName} planted their banner!`,
              colorHex: msg.primaryHex,
            });
            break;
          }

          case 'player_died': {
            if (!client.state.alive || !canDoAction(client, 'player_died', 1500)) break;
            client.state.alive = false;
            client.state.anim = 'dead';
            client.state.hp = 0;
            client.state.deathImpulseX = msg.deathImpulseX ?? -Math.sin(client.state.yaw) * 3.2;
            client.state.deathImpulseZ = msg.deathImpulseZ ?? -Math.cos(client.state.yaw) * 3.2;
            client.state.deathZone = msg.deathZone ?? 'torso';
            client.state.severedLimbs = msg.severedLimbs;
            broadcast({
              type: 'player_damage',
              targetId: id,
              attackerId: '',
              damage: 0,
              hp: 0,
              zone: client.state.deathZone,
              deathImpulseX: client.state.deathImpulseX,
              deathImpulseZ: client.state.deathImpulseZ,
              deathZone: client.state.deathZone,
              severedLimbs: client.state.severedLimbs,
            });
            const deathMsg = formatTerrariaDeathMessage(client.state.name, msg.cause, msg.detail);
            broadcast({
              type: 'chat',
              speaker: 'DEATH',
              text: deathMsg,
              colorHex: 0xe05d4e,
            });
            break;
          }

          case 'admin_cmd': {
            if (!client.isOwner && client.state.playMode !== 'creative') return;
            if (!canDoAction(client, 'admin_cmd', 120)) return;
            // Global world mutations and actions targeting other players require room host/owner
            if (msg.cmd === 'set_time' && typeof msg.hours === 'number' && Number.isFinite(msg.hours)) {
              if (!client.isOwner) return;
              climate.timeOfDayHours = ((msg.hours % 24) + 24) % 24;
              broadcast({ type: 'admin_effect', cmd: 'set_time', hours: climate.timeOfDayHours });
            } else if (msg.cmd === 'set_weather' && msg.weather) {
              if (!client.isOwner) return;
              applyWeatherPreset(climate, msg.weather, true, true);
              broadcast({ type: 'admin_effect', cmd: 'set_weather', weather: msg.weather });
            } else if (msg.cmd === 'set_godmode') {
              const targetId = msg.targetId || id;
              if (targetId !== id && !client.isOwner) return;
              const target = clients.get(targetId);
              if (target && target.joined) {
                target.state.godMode = Boolean(msg.enabled);
                if (target.state.godMode) {
                  target.state.hp = 100;
                  target.state.alive = true;
                }
                broadcast({ type: 'admin_effect', cmd: 'set_godmode', targetId: target.state.id, enabled: target.state.godMode });
              }
            } else if (msg.cmd === 'set_invisible') {
              const targetId = msg.targetId || id;
              if (targetId !== id && !client.isOwner) return;
              const target = clients.get(targetId);
              if (target && target.joined) {
                target.state.invisible = Boolean(msg.enabled);
                target.simChar.stealthVisibility = target.state.invisible ? 0 : 1.0;
                broadcast({ type: 'admin_effect', cmd: 'set_invisible', targetId: target.state.id, enabled: target.state.invisible });
              }
            } else if (msg.cmd === 'tp_to_player' && msg.targetId) {
              const target = clients.get(msg.targetId);
              if (target && target.joined) {
                client.state.x = target.state.x + 1.2;
                client.state.y = target.state.y;
                client.state.z = target.state.z;
                client.simChar.x = client.state.x;
                client.simChar.y = client.state.y;
                client.simChar.z = client.state.z;
                broadcast({
                  type: 'admin_effect',
                  cmd: 'teleport',
                  targetId: id,
                  x: client.state.x,
                  y: client.state.y,
                  z: client.state.z,
                });
              }
            } else if (msg.cmd === 'set_playmode' && (msg.playMode === 'creative' || msg.playMode === 'survival')) {
              if (!client.isOwner) return;
              const targetId = msg.targetId || id;
              const target = clients.get(targetId);
              if (target && target.joined) {
                target.state.playMode = msg.playMode;
                broadcast({ type: 'admin_effect', cmd: 'set_playmode', targetId: target.state.id, playMode: msg.playMode });
              }
            } else if (msg.cmd === 'heal_player') {
              const targetId = msg.targetId || id;
              if (targetId !== id && !client.isOwner) return;
              const target = clients.get(targetId);
              if (target && target.joined) {
                target.state.hp = 100;
                target.state.alive = true;
                target.simChar.bio.alive = true;
                broadcast({ type: 'admin_effect', cmd: 'heal_player', targetId: target.state.id });
              }
            } else if (msg.cmd === 'clear_inv') {
              const targetId = msg.targetId || id;
              if (targetId !== id && !client.isOwner) return;
              const target = clients.get(targetId);
              if (target && target.joined) {
                broadcast({ type: 'admin_effect', cmd: 'clear_inv', targetId: target.state.id });
              }
            } else if (msg.cmd === 'tp_player_to_me' && msg.targetId) {
              if (!client.isOwner) return;
              const target = clients.get(msg.targetId);
              if (target && target.joined) {
                target.state.x = client.state.x + 1.2;
                target.state.y = client.state.y;
                target.state.z = client.state.z;
                target.simChar.x = target.state.x;
                target.simChar.y = target.state.y;
                target.simChar.z = target.state.z;
                broadcast({
                  type: 'admin_effect',
                  cmd: 'teleport',
                  targetId: target.state.id,
                  x: target.state.x,
                  y: target.state.y,
                  z: target.state.z,
                });
              }
            }
            break;
          }
        }
      } catch (err) {
        console.warn('[MP msg guard]', err instanceof Error ? err.message : err);
      }
    });

    ws.on('close', () => disconnectClient(client, 'disconnected'));
    ws.on('error', () => disconnectClient(client, 'lost connection'));
  });

  const tickIntervalMs = Math.round(1000 / MP_TICK_HZ);
  const dt = 1 / MP_TICK_HZ;
  const simTimer = setInterval(() => {
    try {
      tick++;
      const now = Date.now();

      toDisconnectClients.length = 0;
      toDisconnectReasons.length = 0;
      for (const c of clients.values()) {
        if (!c.joined && now - c.connectedAtMs > AUTH_TIMEOUT_MS) {
          toDisconnectClients.push(c);
          toDisconnectReasons.push('auth timeout');
        } else if (now - c.lastHeartbeatMs > MP_HEARTBEAT_TIMEOUT_MS) {
          toDisconnectClients.push(c);
          toDisconnectReasons.push('timed out');
        } else if (tick % 40 === 0 && c.ws.readyState === WebSocket.OPEN) {
          c.lastPingSentMs = now;
          try { c.ws.ping(); } catch { /* ignore */ }
        }
      }
      for (let i = 0; i < toDisconnectClients.length; i++) {
        disconnectClient(toDisconnectClients[i], toDisconnectReasons[i]);
      }

      const activeClients = joinedClients;
      if (activeClients.length === 0) return;

      stepClimate(climate, dt * (sleepFastForwarding ? 20 : 1));

      // Authoritative tick for active cooking stations (broadcast progress every ~1s)
      if (tick % 4 === 0 && cookingStations.size > 0) {
        for (const st of cookingStations.values()) {
          stepCookingStation(st, dt * 4, climate.ambientTempC);
          if (tick % 20 === 0) {
            broadcast({ type: 'cooking_sync', station: st, byPlayerId: 'server' });
          }
        }
      }

      const isClientVulnerable = (c: ServerClient): boolean =>
        c.joined && c.state.alive && c.state.playMode !== 'creative' && !c.state.godMode && !c.state.invisible;

      const vulnerableClients: ServerClient[] = [];
      for (const c of activeClients) {
        if (isClientVulnerable(c)) vulnerableClients.push(c);
      }
      const primaryClient = vulnerableClients[0] ?? activeClients[0];
      const primary = primaryClient.simChar;
      const extras: CharacterState[] = [];
      const anyVulnerable = vulnerableClients.length > 0;
      for (const c of vulnerableClients) {
        if (c.simChar !== primary) extras.push(c.simChar);
      }

      if (tick % 60 === 0) {
        const diffHpMult = config.difficulty === 'scavenger' ? 0.8 : config.difficulty === 'hardcore' ? 1.25 : 1.0;
        const targetAlive = Math.min(96, 38 + activeClients.length * 10);
        maintainInfiniteInfected(infected, genWorld.world, primary.x, primary.z, targetAlive, diffHpMult);
        rebuildAiIndexMaps();
      }

      const infRes = stepInfectedAI(
        infected, primary, genWorld.world, climate, [], [], dt, anyVulnerable, 1.0, raiders, [], extras,
      );
      if (infRes.woodBreachedList && infRes.woodBreachedList.length > 0) {
        for (const b of infRes.woodBreachedList) {
          const bk = `${b.vx},${b.vy},${b.vz}`;
          const delta: NetVoxelDelta = { vx: b.vx, vy: b.vy, vz: b.vz, blockId: BLOCK_IDS.AIR };
          if (voxelDeltas.size >= MAX_VOXEL_DELTAS && !voxelDeltas.has(bk)) {
            const oldest = voxelDeltas.keys().next().value;
            if (oldest) voxelDeltas.delete(oldest);
          }
          voxelDeltas.set(bk, delta);
          broadcast({ type: 'voxel_delta', delta, byPlayerId: 'infected' });
        }
      }
      if (infRes.playerHit) {
        const victim = activeClients.find((c) => c.simChar === infRes.playerHit?.victimChar) ?? primaryClient;
        if (victim && isClientVulnerable(victim)) {
          const dmg = Math.max(2, Math.round(infRes.playerHit.damage));
          victim.state.hp = Math.max(0, victim.state.hp - dmg);
          if (victim.state.hp <= 0) victim.state.alive = false;
          broadcast({
            type: 'player_damage',
            targetId: victim.id,
            attackerId: `infected:${infRes.playerHit.attackerLabel}`,
            damage: dmg,
            hp: victim.state.hp,
            zone: infRes.playerHit.zone,
          });
        }
      }

      const raiderRes = stepRaidersAI(
        raiders, primary, genWorld.world, dt, anyVulnerable, 0, infected, [], 1.0, 1.0, extras,
      );
      for (const sh of raiderRes.shots) {
        if (!sh.hitPlayer) continue;
        const victim =
          (sh.victimChar ? activeClients.find((c) => c.simChar === sh.victimChar) : undefined) ??
          activeClients.find((c) => isClientVulnerable(c) && Math.hypot(c.state.x - sh.toX, c.state.z - sh.toZ) < 1.5);
        if (victim && isClientVulnerable(victim)) {
          const dmg = Math.max(1, Math.round(sh.damage));
          victim.state.hp = Math.max(0, victim.state.hp - dmg);
          if (victim.state.hp <= 0) victim.state.alive = false;
          broadcast({
            type: 'player_damage',
            targetId: victim.id,
            attackerId: `raider:${sh.raiderName}`,
            damage: dmg,
            hp: victim.state.hp,
            zone: sh.zone ?? 'thorax',
          });
        }
      }

      const wildlifeTargetClient =
        vulnerableClients.length > 0
          ? vulnerableClients[Math.floor(tick / 10) % vulnerableClients.length]
          : primaryClient;
      const wildRes = stepWildlifeAndBirds(
        wildlife, birds, genWorld.world, wildlifeTargetClient.simChar, infected, dt,
        climate.timeOfDayHours < 6 || climate.timeOfDayHours >= 20, false, anyVulnerable, 0, 1.0, 1.0, 1.0,
      );
      if (wildRes.predatorHit && isClientVulnerable(wildlifeTargetClient)) {
        const dmg = Math.max(2, Math.round(wildRes.predatorHit.damage));
        wildlifeTargetClient.state.hp = Math.max(0, wildlifeTargetClient.state.hp - dmg);
        if (wildlifeTargetClient.state.hp <= 0) wildlifeTargetClient.state.alive = false;
        broadcast({
          type: 'player_damage',
          targetId: wildlifeTargetClient.id,
          attackerId: `wildlife:${wildRes.predatorHit.label}`,
          damage: dmg,
          hp: wildlifeTargetClient.state.hp,
          zone: wildRes.predatorHit.zone,
        });
      }

      if (npcs.length > 0) {
        stepTownNpcsCombat(
          npcs,
          infected,
          raiders,
          genWorld.world,
          dt,
          primary.x,
          primary.z,
          undefined,
          primary.yaw,
          primary.y,
          primary.stance,
          anyVulnerable,
        );
      }

      const sleepStatus = getSleepStatus();
      // Pre-quantize & pre-serialize each active player once per tick outside the recipient loop
      quantizedPlayers.length = activeClients.length;
      const serializedPlayers: string[] = new Array(activeClients.length);
      for (let i = 0; i < activeClients.length; i++) {
        const qp = quantizePlayerState(activeClients[i].state);
        quantizedPlayers[i] = qp;
        serializedPlayers[i] = JSON.stringify(qp);
      }
      // Pre-quantize & pre-serialize AI once per 10Hz AI snapshot tick outside the recipient loop
      const sendAiThisTick = (tick & 1) === 0;
      const quantizedAi: Array<{ x: number; z: number; json: string }> | null = sendAiThisTick ? [] : null;
      if (quantizedAi) {
        for (let i = 0; i < infected.length; i++) {
          const inf = infected[i];
          const snap: NetAiSnapshot = {
            id: inf.id, kind: 'infected',
            x: round2(inf.x), y: round2(inf.y), z: round2(inf.z), yaw: round3(inf.yaw),
            hp: Math.round(inf.hp), alive: inf.alive, state: inf.state,
            archetype: inf.archetype, outfitId: inf.outfitId,
            hordeId: (inf as { hordeId?: number }).hordeId,
            headYaw: (inf as { headYaw?: number }).headYaw,
            isSwimming: Boolean((inf as { isSwimming?: boolean }).isSwimming),
            deathImpulseX: (inf as { deathImpulseX?: number }).deathImpulseX,
            deathImpulseZ: (inf as { deathImpulseZ?: number }).deathImpulseZ,
            deathZone: (inf as { deathZone?: string }).deathZone,
          };
          quantizedAi.push({ x: inf.x, z: inf.z, json: JSON.stringify(snap) });
        }
        for (let i = 0; i < raiders.length; i++) {
          const r = raiders[i];
          const snap: NetAiSnapshot = {
            id: r.id, kind: 'raider',
            x: round2(r.x), y: round2(r.y), z: round2(r.z), yaw: round3(r.yaw),
            hp: Math.round(r.hp), alive: r.alive, state: r.state,
            weaponCode: r.weaponCode, inCover: r.inCover,
            role: r.role,
            headYaw: (r as { headYaw?: number }).headYaw,
            isSwimming: Boolean((r as { isSwimming?: boolean }).isSwimming),
            meleeSwingTimer: (r as { meleeSwingTimer?: number }).meleeSwingTimer,
            reloadTimer: (r.reloadTimer ?? 0) > 0 ? round2(r.reloadTimer!) : undefined,
            muzzleFlashTimer: (r.muzzleFlashTimer ?? 0) > 0 ? round2(r.muzzleFlashTimer!) : undefined,
            isAiming: r.alive && r.state === 'combat' && !r.inCover && (r.reloadTimer ?? 0) <= 0,
          };
          quantizedAi.push({ x: r.x, z: r.z, json: JSON.stringify(snap) });
        }
        for (let i = 0; i < wildlife.length; i++) {
          const w = wildlife[i];
          const snap: NetAiSnapshot = {
            id: w.id, kind: 'wildlife',
            x: round2(w.x), y: round2(w.y), z: round2(w.z), yaw: round3(w.yaw),
            hp: Math.round(w.hp), alive: w.alive, state: w.state, species: w.species,
            isSwimming: Boolean((w as { isSwimming?: boolean }).isSwimming),
          };
          quantizedAi.push({ x: w.x, z: w.z, json: JSON.stringify(snap) });
        }
        for (let i = 0; i < npcs.length; i++) {
          const n = npcs[i];
          const snap: NetAiSnapshot = {
            id: n.id, kind: 'npc',
            x: round2(n.x), y: round2(n.y), z: round2(n.z), yaw: round3(n.yaw),
            hp: Math.round(n.hp), alive: n.alive, state: n.routineState ?? 'pause',
            role: n.role,
            name: n.name,
            weaponCode: n.weaponCode,
            isAiming: Boolean(n.isAiming),
            gunLowered: Boolean(n.gunLowered),
            muzzleFlashTimer: n.muzzleFlashTimer > 0 ? round2(n.muzzleFlashTimer) : undefined,
            moveSpeed: n.moveSpeed > 0.05 ? round2(n.moveSpeed) : undefined,
            isSwimming: Boolean(n.isSwimming),
            shirtHex: n.shirtHex,
            pantsHex: n.pantsHex,
            isShopkeeper: Boolean(n.isShopkeeper),
            isTrader: Boolean(n.isTrader),
            isWanderer: Boolean(n.isWanderer),
          };
          quantizedAi.push({ x: n.x, z: n.z, json: JSON.stringify(snap) });
        }
      }

      const sharedTimeOfDayHours = round3(climate.timeOfDayHours);
      const sharedRainIntensity = round2(climate.rainIntensity);
      const sharedSnowIntensity = round2(climate.snowIntensity);
      const sharedWindSpeedMs = round2(climate.windSpeedMs);
      const sharedVisibilityM = Math.round(climate.visibilityM);
      const sharedAmbientTempC = round2(climate.ambientTempC);
      const sharedHeaderPrefix =
        `{"type":"snapshot","tick":${tick},"serverTimeMs":${now},"timeOfDayHours":${sharedTimeOfDayHours},"dayCount":${climate.dayCount},"weatherPreset":${JSON.stringify(climate.preset)},"rainIntensity":${sharedRainIntensity},"snowIntensity":${sharedSnowIntensity},"windSpeedMs":${sharedWindSpeedMs},"visibilityM":${sharedVisibilityM},"ambientTempC":${sharedAmbientTempC},"sleepStatus":${JSON.stringify(sleepStatus)}`;
      const rSq = MP_INTEREST_RADIUS_PLAYERS * MP_INTEREST_RADIUS_PLAYERS;
      const aiRSq = MP_INTEREST_RADIUS_AI * MP_INTEREST_RADIUS_AI;
      const playersJsonOut: string[] = [];
      const removedIdsScratch: string[] = [];
      const aiJsonOut: string[] = [];

      for (let ri = 0; ri < activeClients.length; ri++) {
        const recipient = activeClients[ri];
        if (recipient.ws.readyState !== WebSocket.OPEN) continue;
        const rx = recipient.state.x;
        const rz = recipient.state.z;

        playersJsonOut.length = 0;
        const nextVisible = recipient._scratchVisibleIds ?? (recipient._scratchVisibleIds = new Set<string>());
        nextVisible.clear();
        for (let pi = 0; pi < activeClients.length; pi++) {
          const p = activeClients[pi];
          if (p.id === recipient.id) continue;
          const dx = p.state.x - rx;
          const dz = p.state.z - rz;
          if (dx * dx + dz * dz <= rSq) {
            nextVisible.add(p.id);
            playersJsonOut.push(serializedPlayers[pi]);
          }
        }
        removedIdsScratch.length = 0;
        for (const prevId of recipient.visiblePlayerIds) {
          if (!nextVisible.has(prevId)) removedIdsScratch.push(prevId);
        }
        recipient._scratchVisibleIds = recipient.visiblePlayerIds;
        recipient.visiblePlayerIds = nextVisible;

        aiJsonOut.length = 0;
        if (quantizedAi) {
          for (let i = 0; i < quantizedAi.length; i++) {
            const q = quantizedAi[i];
            const dx = q.x - rx;
            const dz = q.z - rz;
            if (dx * dx + dz * dz <= aiRSq) {
              aiJsonOut.push(q.json);
            }
          }
        }

        const encoded = `${sharedHeaderPrefix},"players":[${playersJsonOut.join(',')}],"removedPlayerIds":${JSON.stringify(removedIdsScratch)},"ai":[${aiJsonOut.join(',')}],"localAckSeq":${recipient.state.lastSeq}}`;
        try {
          recipient.ws.send(encoded);
        } catch { /* ignore closed socket race */ }
      }
    } catch (err) {
      console.error('[MP tick]', err instanceof Error ? err.message : err);
    }
  }, tickIntervalMs);

  const getStatus = (includeLanIps = true) => {
    const addrs = includeLanIps ? getLanJoinAddresses(port) : [`localhost:${port}`];
    const lan = addrs.find((a) => !a.startsWith('localhost')) ?? addrs[0];
    return {
      available: true as const,
      port,
      wsPath,
      wsUrl: `ws://${lan}${wsPath}`,
      lanAddress: lan,
      joinAddress: lan,
      playerCount: joinedClients.length,
      maxPlayers: config.maxPlayers,
      seed: config.seed,
      worldName: config.worldName,
      weatherPreset: climate.preset,
      startingBiome: config.startingBiome,
      lootDifficulty: config.lootDifficulty ?? 'scarce',
      playMode: config.playMode,
      requiresPassword: serverPassword.length > 0,
      uptimeSec: Math.round((Date.now() - startedAtMs) / 1000),
      joinAddresses: addrs,
    };
  };

  const configureWorld = (opts: Partial<NetWorldConfig> & { password?: string }) => {
    if (typeof opts.password === 'string') {
      serverPassword = opts.password.slice(0, 128);
    }
    const nextCfg: NetWorldConfig = {
      seed:
        typeof opts.seed === 'number' && Number.isFinite(opts.seed)
          ? Math.floor(clampFinite(opts.seed, 1, 99999999, config.seed))
          : config.seed,
      weatherPreset:
        (opts.weatherPreset as string) === 'random'
          ? resolveStartingWeather('random')
          : opts.weatherPreset && VALID_WEATHER.has(opts.weatherPreset)
            ? opts.weatherPreset
            : config.weatherPreset,
      startingBiome:
        (opts.startingBiome as string) === 'random'
          ? resolveStartingBiome('random')
          : opts.startingBiome && VALID_BIOMES.has(opts.startingBiome)
            ? opts.startingBiome
            : config.startingBiome,
      startingTime: typeof opts.startingTime === 'string' ? opts.startingTime : (config.startingTime ?? 'random'),
      playMode: opts.playMode === 'creative' ? 'creative' : 'survival',
      difficulty: opts.difficulty === 'scavenger' || opts.difficulty === 'hardcore' ? opts.difficulty : 'frontier',
      lootDifficulty: opts.lootDifficulty && VALID_LOOT_DIFF.has(opts.lootDifficulty) ? opts.lootDifficulty : (config.lootDifficulty ?? 'scarce'),
      worldName: typeof opts.worldName === 'string' && opts.worldName.trim() ? opts.worldName.trim().slice(0, 32) : config.worldName,
      maxPlayers: Math.max(2, Math.min(32, Math.floor(clampFinite(opts.maxPlayers, 2, 32, config.maxPlayers)))),
    };
    const activeJoined = joinedClients;
    if (activeJoined.length === 0) {
      initWorld(nextCfg);
    } else {
      const ignoredFields: string[] = [];
      if (nextCfg.seed !== config.seed) ignoredFields.push('seed');
      if (nextCfg.startingBiome !== config.startingBiome) ignoredFields.push('startingBiome');
      if (nextCfg.playMode !== config.playMode) ignoredFields.push('playMode');
      if (nextCfg.difficulty !== config.difficulty) ignoredFields.push('difficulty');
      if (ignoredFields.length > 0) {
        console.warn(`[MP configureWorld] Ignored locked fields while players are connected: ${ignoredFields.join(', ')}`);
      }
      config.maxPlayers = nextCfg.maxPlayers;
      config.worldName = nextCfg.worldName;
      config.lootDifficulty = nextCfg.lootDifficulty;
    }
  };

  app.get('/api/mp/status', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    res.json(getStatus(isLoopbackIp(ip)));
  });

  app.post('/api/mp/host', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const provided = String(req.headers['x-mp-admin-token'] || '');
    const authorized = MP_ADMIN_TOKEN ? timingSafeTokenEqual(provided, MP_ADMIN_TOKEN) : isLoopbackIp(ip);
    if (!authorized || !isOriginAllowed(req)) {
      res.status(403).json({ error: 'forbidden', message: 'Host reconfiguration requires admin token or localhost.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<NetWorldConfig>;
    configureWorld(body);
    res.json(getStatus(isLoopbackIp(ip)));
  });

  return {
    wss,
    getStatus,
    configureWorld,
    close: () => {
      clearInterval(simTimer);
      for (const c of Array.from(clients.values())) {
        try { c.ws.close(); } catch { /* ignore */ }
      }
      clients.clear();
      wss.close();
    },
  };
}

/**
 * Starts a self-contained loopback authoritative MP server directly inside
 * Electron's main process (zero external Node.js or npm required on Windows).
 */
export async function startEmbeddedMpServer(
  options?: Partial<NetWorldConfig> & { password?: string; host?: string; port?: number },
): Promise<{
  port: number;
  wsUrl: string;
  handle: ScarredMpServerHandle;
  stop: () => Promise<void>;
}> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  const httpServer = http.createServer(app);
  const host = options?.host || '127.0.0.1';
  const reqPort = typeof options?.port === 'number' ? options.port : 0;

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(reqPort, host, () => resolve());
  });

  const addr = httpServer.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : reqPort;
  const handle = attachMultiplayerServer(app, httpServer, actualPort, options);
  return {
    port: actualPort,
    wsUrl: `ws://127.0.0.1:${actualPort}/ws`,
    handle,
    stop: async () => {
      handle.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}
