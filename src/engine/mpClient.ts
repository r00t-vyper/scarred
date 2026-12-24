/**
 * Browser WebSocket & Encrypted P2P Client for Scarred Multiplayer
 *
 * - Supports zero-port-forwarding 3-4 word room codes (e.g. "key-brown-max-zero")
 *   over AES-256-GCM encrypted WebRTC DataChannels (PeerJS + public STUN).
 * - Also supports direct ws:// / wss:// LAN & dedicated servers with optional
 *   salted PBKDF2 password challenge authentication.
 * - Tracks RTT ping (every 2s), recent room codes/servers, name & outfit color.
 */

import {
  DEFAULT_OUTFIT_HEX,
  MP_MAX_MESSAGE_BYTES,
  MP_PING_INTERVAL_MS,
  MP_PROTOCOL_VERSION,
  normalizeServerUrl,
  sanitizeOutfitHex,
  sanitizePlayerName,
  utf8ByteLength,
  type ClientNetMessage,
  type NetBlockFacing,
  type NetDoorState,
  type NetPlayerState,
  type NetProjectileEvent,
  type NetSleepStatus,
  type NetVoxelDelta,
  type NetWorldDrop,
  type ServerNetMessage,
} from '../sim/netProtocol';
import type { CookingStationState } from '../sim/cooking';
import type { NetGearSignature } from '../sim/gearRegistry';
import type { InventorySlotItem } from '../sim/inventory';
import type { PlayMode } from '../sim/uiTypes';
import { derivePasswordProof, isRoomCodeFormat, normalizeRoomCode } from '../sim/roomCode';
import { connectScarredP2pClient, type P2pTransportSocket } from './p2pBridge';

export type MpConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error' | 'disconnected';

import { CharacterAppearance, sanitizeAppearance } from '../sim/appearance';

export interface MpSavedProfile {
  playerName: string;
  outfitHex: number;
  appearance?: CharacterAppearance;
  recentAddresses: string[];
}

const MP_PROFILE_KEY = 'scarred_mp_profile_v1';
const LEGACY_MP_PROFILE_KEY = 'highline_mp_profile_v1';

export function loadMpProfile(): MpSavedProfile {
  try {
    const raw = localStorage.getItem(MP_PROFILE_KEY) || localStorage.getItem(LEGACY_MP_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MpSavedProfile>;
      const recent = Array.isArray(parsed.recentAddresses)
        ? parsed.recentAddresses.filter((s): s is string => typeof s === 'string').slice(0, 6)
        : [];
      return {
        playerName: sanitizePlayerName(parsed.playerName, 'Survivor'),
        outfitHex: sanitizeOutfitHex(parsed.outfitHex ?? DEFAULT_OUTFIT_HEX),
        appearance: parsed.appearance ? sanitizeAppearance(parsed.appearance) : undefined,
        recentAddresses: recent,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { playerName: 'Survivor', outfitHex: DEFAULT_OUTFIT_HEX, recentAddresses: [] };
}

export function saveMpProfile(profile: MpSavedProfile): void {
  try {
    localStorage.setItem(
      MP_PROFILE_KEY,
      JSON.stringify({
        playerName: sanitizePlayerName(profile.playerName, 'Survivor'),
        outfitHex: sanitizeOutfitHex(profile.outfitHex),
        appearance: profile.appearance ? sanitizeAppearance(profile.appearance) : undefined,
        recentAddresses: Array.from(new Set(profile.recentAddresses)).slice(0, 6),
      }),
    );
  } catch {
    // ignore storage errors
  }
}

export function pushRecentAddress(profile: MpSavedProfile, address: string): MpSavedProfile {
  const cleaned = address.trim();
  if (!cleaned) return profile;
  const next: MpSavedProfile = {
    ...profile,
    recentAddresses: [cleaned, ...profile.recentAddresses.filter((a) => a !== cleaned)].slice(0, 6),
  };
  saveMpProfile(next);
  return next;
}

export interface MpClientCallbacks {
  onStatus?: (status: MpConnectionStatus, detail?: string) => void;
  onWelcome?: (msg: Extract<ServerNetMessage, { type: 'welcome' }>) => void;
  onSnapshot?: (msg: Extract<ServerNetMessage, { type: 'snapshot' }>) => void;
  onPlayerJoin?: (player: NetPlayerState) => void;
  onPlayerLeave?: (playerId: string, name: string) => void;
  onVoxelDelta?: (delta: NetVoxelDelta, byPlayerId: string) => void;
  onVoxelBatch?: (deltas: NetVoxelDelta[], byPlayerId: string) => void;
  onBlockFacing?: (facing: NetBlockFacing, byPlayerId: string) => void;
  onCollapse?: (msg: Extract<ServerNetMessage, { type: 'collapse' }>) => void;
  onDoorToggle?: (door: NetDoorState, byPlayerId: string) => void;
  onContainerLock?: (containerId: string, byPlayerId: string | null, denied?: boolean) => void;
  onContainerUpdate?: (containerId: string, slots: Array<InventorySlotItem | null>, requestId?: string) => void;
  onCookingSync?: (station: CookingStationState, byPlayerId: string) => void;
  onLootPicked?: (lootId: string, byPlayerId: string, accepted: boolean) => void;
  onWorldDrop?: (drop: NetWorldDrop, byPlayerId: string) => void;
  onProjectile?: (proj: NetProjectileEvent) => void;
  onExplosion?: (x: number, y: number, z: number, radiusM: number, byPlayerId: string) => void;
  onCarAlarm?: (propId: string, x: number, y: number, z: number, remaining: number, byPlayerId: string) => void;
  onTownEvent?: (msg: Extract<ServerNetMessage, { type: 'town_event' }>) => void;
  onBikeSync?: (msg: Extract<ServerNetMessage, { type: 'bike_sync' }>) => void;
  onPlayerDamage?: (msg: Extract<ServerNetMessage, { type: 'player_damage' }>) => void;
  onSleepState?: (status: NetSleepStatus, wakeupHours?: number, dayCount?: number) => void;
  onPlayerRespawn?: (msg: Extract<ServerNetMessage, { type: 'player_respawn' }>) => void;
  onChat?: (speaker: string, text: string, colorHex: number) => void;
  onAdminEffect?: (msg: Extract<ServerNetMessage, { type: 'admin_effect' }>) => void;
  onTeamsSync?: (teams: import('../sim/teams').CustomTeamDef[]) => void;
  onFlagClaimed?: (msg: Extract<ServerNetMessage, { type: 'flag_claimed' }>) => void;
  onOwnerUpdate?: (isOwner: boolean) => void;
  onDeathPackSpawn?: (pack: Extract<ServerNetMessage, { type: 'death_pack_spawn' }>['pack'], byPlayerId: string) => void;
}

export class ScarredMpClient {
  private ws: WebSocket | null = null;
  private p2p: P2pTransportSocket | null = null;
  private helloSent = false;
  private activePassword = '';
  private status: MpConnectionStatus = 'idle';
  private connectTimer = 0;
  private helloFallbackTimer = 0;
  private pendingP2pMessages: string[] = [];
  private pingTimer = 0;
  private reconnectTimer = 0;
  private reconnectAttempts = 0;
  private wasConnected = false;
  private manualDisconnect = false;
  private lastConnectOpts: Parameters<ScarredMpClient['connect']>[0] | null = null;
  private seq = 0;
  private pingMs = 0;
  private playerId: string | null = null;
  private isOwner = false;
  private serverUrl = '';
  private joinAddressLabel = '';
  private readonly callbacks: MpClientCallbacks;
  private readonly remotePlayers = new Map<string, NetPlayerState>();
  private readonly lockedContainers = new Map<string, string>();
  private readonly pendingInputs: Array<{ seq: number; x: number; y: number; z: number }> = [];
  private sleepStatus: NetSleepStatus | null = null;
  private lastSnapshotTick = -1;
  private connectGeneration = 0;

  constructor(callbacks: MpClientCallbacks) {
    this.callbacks = callbacks;
  }

  getStatus(): MpConnectionStatus { return this.status; }
  getPlayerId(): string | null { return this.playerId; }
  getIsOwner(): boolean { return this.isOwner; }
  getPingMs(): number { return Math.round(this.pingMs); }
  getServerUrl(): string { return this.serverUrl; }
  getJoinLabel(): string { return this.joinAddressLabel; }
  getRemotePlayers(): NetPlayerState[] { return Array.from(this.remotePlayers.values()); }
  forEachRemotePlayer(cb: (p: NetPlayerState) => void): void { this.remotePlayers.forEach(cb); }
  getRemotePlayer(id: string): NetPlayerState | undefined { return this.remotePlayers.get(id); }
  getPlayerCount(): number { return this.remotePlayers.size + (this.status === 'connected' ? 1 : 0); }
  getSleepStatus(): NetSleepStatus | null { return this.sleepStatus; }

  isContainerLockedByOther(containerId: string): boolean {
    const holder = this.lockedContainers.get(containerId);
    return Boolean(holder && holder !== this.playerId);
  }

  private setStatus(next: MpConnectionStatus, detail?: string): void {
    this.status = next;
    this.callbacks.onStatus?.(next, detail);
  }

  connect(opts: {
    address: string;
    password?: string;
    playerName: string;
    outfitHex: number;
    appearance?: import('../sim/appearance').CharacterAppearance;
    team?: import('../sim/teams').TeamId | null;
    customTeamId?: string | null;
    playMode?: PlayMode;
    gear?: NetGearSignature;
    joinLabel?: string;
    timeoutMs?: number;
  }, isReconnect = false): void {
    this.manualDisconnect = false;
    this.lastConnectOpts = opts;
    this.activePassword = String(opts.password || '');
    this.helloSent = false;
    const gen = ++this.connectGeneration;
    if (!isReconnect) {
      this.reconnectAttempts = 0;
      this.wasConnected = false;
    }
    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = 0;
    this.cleanupSocket();
    this.pendingP2pMessages = [];

    // Zero-port-forwarding word-code room (e.g. "key-brown-max-zero")
    if (isRoomCodeFormat(opts.address)) {
      const code = normalizeRoomCode(opts.address);
      this.serverUrl = `p2p://${code}`;
      this.joinAddressLabel = opts.joinLabel || code;
      this.setStatus('connecting', isReconnect ? `Reconnecting to room ${code}...` : `Joining encrypted room ${code}...`);

      void connectScarredP2pClient({
        roomCode: code,
        password: this.activePassword,
        timeoutMs: opts.timeoutMs ?? 12_000,
        onOpen: () => {
          if (this.connectGeneration !== gen) return;
          this.setStatus('connecting', `Authenticated with ${code}. Entering world...`);
          window.clearTimeout(this.helloFallbackTimer);
          this.helloFallbackTimer = window.setTimeout(() => {
            this.helloFallbackTimer = 0;
            if (this.connectGeneration === gen && !this.helloSent) {
              this.sendHello(opts);
            }
          }, 300);
        },
        onMessage: (jsonText) => {
          if (this.connectGeneration !== gen) return;
          this.handleRawMessage(jsonText, gen);
        },
        onError: (msg) => {
          if (this.connectGeneration !== gen) return;
          if (!this.wasConnected) this.manualDisconnect = true;
          this.setStatus('error', msg);
          this.cleanupSocket();
        },
        onClose: () => {
          if (this.connectGeneration !== gen) return;
          window.clearTimeout(this.connectTimer);
          window.clearTimeout(this.helloFallbackTimer);
          this.helloFallbackTimer = 0;
          this.connectTimer = 0;
          window.clearInterval(this.pingTimer);
          this.pingTimer = 0;
          this.p2p = null;
          this.pendingP2pMessages = [];
          if (!this.manualDisconnect) {
            if (this.wasConnected && this.reconnectAttempts < 5 && this.lastConnectOpts) {
              this.reconnectAttempts++;
              const delay = Math.min(8000, 1000 * Math.pow(1.6, this.reconnectAttempts - 1));
              this.setStatus('disconnected', `Lost connection — retrying (${this.reconnectAttempts}/5) in ${Math.round(delay / 1000)}s...`);
              this.reconnectTimer = window.setTimeout(() => {
                if (!this.manualDisconnect && this.connectGeneration === gen && this.lastConnectOpts) {
                  this.connect(this.lastConnectOpts, true);
                }
              }, delay);
            } else if (this.status === 'connected') {
              this.setStatus('disconnected', `Disconnected from room ${code}.`);
            } else if (this.status === 'connecting') {
              this.setStatus('error', `Connection to room ${code} closed before entering world.`);
            }
          }
        },
      })
        .then((sock) => {
          if (this.manualDisconnect || this.connectGeneration !== gen) {
            sock.close();
            return;
          }
          this.p2p = sock;
          while (this.pendingP2pMessages.length > 0) {
            const pending = this.pendingP2pMessages.shift()!;
            try { sock.send(pending); } catch { /* channel closed mid-flush */ }
          }
        })
        .catch((err) => {
          if (this.connectGeneration !== gen) return;
          this.setStatus('error', err instanceof Error ? err.message : 'Unable to join room.');
        });
      return;
    }

    const url = normalizeServerUrl(opts.address);
    if (!url) {
      this.setStatus('error', 'Enter a valid room code (e.g. key-brown-max-zero) or server address.');
      return;
    }

    this.serverUrl = url;
    this.joinAddressLabel = opts.joinLabel || opts.address.trim();
    this.setStatus('connecting', isReconnect ? `Reconnecting to ${this.joinAddressLabel}...` : `Connecting to ${this.joinAddressLabel}...`);

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      const timeoutMs = opts.timeoutMs ?? 6000;
      this.connectTimer = window.setTimeout(() => {
        if (this.connectGeneration !== gen) return;
        if (this.ws === ws && this.status === 'connecting') {
          this.setStatus('error', `Connection timed out (${Math.round(timeoutMs / 1000)}s).`);
          try { ws.close(); } catch { /* ignore */ }
          this.ws = null;
          if (!this.manualDisconnect && this.wasConnected && this.reconnectAttempts < 5 && this.lastConnectOpts) {
            this.reconnectAttempts++;
            const delay = Math.min(8000, 1000 * Math.pow(1.6, this.reconnectAttempts - 1));
            this.setStatus('disconnected', `Lost connection — retrying (${this.reconnectAttempts}/5) in ${Math.round(delay / 1000)}s...`);
            this.reconnectTimer = window.setTimeout(() => {
              if (!this.manualDisconnect && this.connectGeneration === gen && this.lastConnectOpts) {
                this.connect(this.lastConnectOpts, true);
              }
            }, delay);
          }
        }
      }, timeoutMs);

      ws.onopen = () => {
        if (this.ws !== ws) return;
        // Fallback hello for legacy servers that don't send auth_challenge
        window.clearTimeout(this.helloFallbackTimer);
        this.helloFallbackTimer = window.setTimeout(() => {
          this.helloFallbackTimer = 0;
          if (this.ws === ws && !this.helloSent) {
            this.sendHello(opts);
          }
        }, 300);
      };

      ws.onmessage = (evt) => {
        if (this.ws !== ws || this.connectGeneration !== gen) return;
        if (typeof evt.data === 'string') this.handleRawMessage(evt.data, gen);
      };

      ws.onerror = () => {
        if (this.ws !== ws || this.connectGeneration !== gen) return;
        window.clearTimeout(this.connectTimer);
        window.clearTimeout(this.helloFallbackTimer);
        this.connectTimer = 0;
        this.helloFallbackTimer = 0;
        // Avoid flickering status to 'error' if onclose is about to trigger auto-reconnect
        if (!this.wasConnected && this.status !== 'error') {
          this.setStatus('error', `Unable to reach ${this.joinAddressLabel}. Is the server running?`);
        }
      };

      ws.onclose = () => {
        if (this.connectGeneration !== gen) return;
        window.clearTimeout(this.connectTimer);
        window.clearTimeout(this.helloFallbackTimer);
        window.clearInterval(this.pingTimer);
        this.connectTimer = 0;
        this.helloFallbackTimer = 0;
        this.pingTimer = 0;
        if (this.ws === ws) {
          this.ws = null;
          if (!this.manualDisconnect && this.wasConnected && this.reconnectAttempts < 5 && this.lastConnectOpts) {
            this.reconnectAttempts++;
            const delay = Math.min(8000, 1000 * Math.pow(1.6, this.reconnectAttempts - 1));
            this.setStatus('disconnected', `Lost connection — retrying (${this.reconnectAttempts}/5) in ${Math.round(delay / 1000)}s...`);
            this.reconnectTimer = window.setTimeout(() => {
              if (!this.manualDisconnect && this.connectGeneration === gen && this.lastConnectOpts) {
                this.connect(this.lastConnectOpts, true);
              }
            }, delay);
          } else if (this.status === 'connected') {
            this.wasConnected = false;
            this.setStatus('disconnected', 'Disconnected from server.');
          } else if (this.status === 'connecting') {
            this.setStatus('error', `Server refused or closed connection (${this.joinAddressLabel}).`);
          }
        }
      };
    } catch (err) {
      this.setStatus('error', err instanceof Error ? err.message : 'Invalid server address.');
    }
  }

  private sendHello(opts: Parameters<ScarredMpClient['connect']>[0], passwordProof?: string): void {
    this.helloSent = true;
    this.send({
      type: 'hello',
      protocolVersion: MP_PROTOCOL_VERSION,
      name: sanitizePlayerName(opts.playerName),
      outfitHex: sanitizeOutfitHex(opts.outfitHex),
      ...(opts.appearance ? { appearance: opts.appearance } : {}),
      team: opts.team ?? null,
      ...(opts.customTeamId ? { customTeamId: opts.customTeamId } : {}),
      playMode: opts.playMode ?? 'survival',
      ...(opts.gear ? { gear: opts.gear } : {}),
      ...(passwordProof ? { passwordProof } : {}),
    });
  }

  private handleRawMessage(raw: string, gen: number): void {
    if (!raw || raw.length > 2_000_000) return;
    let msg: ServerNetMessage;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof (parsed as { type?: unknown }).type !== 'string') {
        return;
      }
      msg = parsed as ServerNetMessage;
    } catch {
      return;
    }

    switch (msg.type) {
      case 'auth_challenge': {
        window.clearTimeout(this.helloFallbackTimer);
        this.helloFallbackTimer = 0;
        if (this.helloSent || !this.lastConnectOpts || this.connectGeneration !== gen) return;
        const opts = this.lastConnectOpts;
        const wsRef = this.ws;
        if (msg.requiresPassword) {
          if (!this.activePassword) {
            this.manualDisconnect = true;
            this.setStatus('error', 'This room requires a password.');
            this.cleanupSocket();
            return;
          }
          void derivePasswordProof(this.activePassword, msg.salt)
            .then((proof) => {
              if (this.connectGeneration !== gen || this.ws !== wsRef || this.helloSent) return;
              this.sendHello(opts, proof);
            })
            .catch(() => {
              if (this.connectGeneration !== gen) return;
              this.manualDisconnect = true;
              this.setStatus('error', 'Failed to compute authentication proof.');
              this.cleanupSocket();
            });
        } else {
          this.sendHello(opts);
        }
        break;
      }
      case 'welcome': {
        if (typeof msg.playerId !== 'string' || !Array.isArray(msg.players)) return;
        window.clearTimeout(this.connectTimer);
        window.clearTimeout(this.helloFallbackTimer);
        this.connectTimer = 0;
        this.helloFallbackTimer = 0;
        this.playerId = msg.playerId;
        this.isOwner = Boolean(msg.isOwner);
        this.lastSnapshotTick = -1;
        this.remotePlayers.clear();
        for (const p of msg.players) {
          if (p && typeof p.id === 'string' && p.id !== msg.playerId) this.remotePlayers.set(p.id, p);
        }
        this.lockedContainers.clear();
        if (Array.isArray(msg.lockedContainers)) {
          for (const lk of msg.lockedContainers) {
            if (lk && typeof lk.containerId === 'string') this.lockedContainers.set(lk.containerId, lk.byPlayerId);
          }
        }
        this.sleepStatus = msg.sleepStatus;
        this.wasConnected = true;
        this.reconnectAttempts = 0;
        this.setStatus('connected', `Joined ${msg.config.worldName}`);
        window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          this.send({ type: 'ping', clientTimeMs: performance.now() });
        }, MP_PING_INTERVAL_MS);
        this.send({ type: 'ping', clientTimeMs: performance.now() });
        this.callbacks.onWelcome?.(msg);
        break;
      }
      case 'pong': {
        const rtt = performance.now() - msg.clientTimeMs;
        if (Number.isFinite(rtt) && rtt >= 0 && rtt < 5000) {
          this.pingMs = this.pingMs === 0 ? rtt : this.pingMs * 0.7 + rtt * 0.3;
        }
        break;
      }
      case 'snapshot': {
        if (!Array.isArray(msg.players)) return;
        if (typeof msg.tick === 'number' && msg.tick <= this.lastSnapshotTick) return;
        if (typeof msg.tick === 'number') this.lastSnapshotTick = msg.tick;
        for (const p of msg.players) {
          if (p && typeof p.id === 'string' && p.id !== this.playerId) {
            this.remotePlayers.set(p.id, p);
          }
        }
        if (Array.isArray(msg.removedPlayerIds)) {
          for (const rid of msg.removedPlayerIds) this.remotePlayers.delete(rid);
        }
        this.sleepStatus = msg.sleepStatus;
        this.callbacks.onSnapshot?.(msg);
        break;
      }
      case 'player_join':
        if (msg.player && msg.player.id !== this.playerId) {
          this.remotePlayers.set(msg.player.id, msg.player);
          this.callbacks.onPlayerJoin?.(msg.player);
        }
        break;
      case 'player_leave':
        this.remotePlayers.delete(msg.playerId);
        this.callbacks.onPlayerLeave?.(msg.playerId, msg.name);
        break;
      case 'voxel_delta':
        this.callbacks.onVoxelDelta?.(msg.delta, msg.byPlayerId);
        break;
      case 'voxel_batch':
        if (Array.isArray(msg.deltas) && msg.deltas.length > 0) {
          this.callbacks.onVoxelBatch?.(msg.deltas, msg.byPlayerId);
        }
        break;
      case 'block_facing':
        this.callbacks.onBlockFacing?.(msg.facing, msg.byPlayerId);
        break;
      case 'collapse':
        this.callbacks.onCollapse?.(msg);
        break;
      case 'door_toggle':
        this.callbacks.onDoorToggle?.(msg.door, msg.byPlayerId);
        break;
      case 'container_lock':
        if (typeof msg.containerId !== 'string' || !msg.containerId) break;
        if (msg.byPlayerId) this.lockedContainers.set(msg.containerId, msg.byPlayerId);
        else this.lockedContainers.delete(msg.containerId);
        this.callbacks.onContainerLock?.(msg.containerId, msg.byPlayerId, msg.denied);
        break;
      case 'container_update':
        if (Array.isArray(msg.slots)) this.callbacks.onContainerUpdate?.(msg.containerId, msg.slots, msg.requestId);
        break;
      case 'cooking_sync':
        if (msg.station) this.callbacks.onCookingSync?.(msg.station, msg.byPlayerId);
        break;
      case 'loot_picked':
        this.callbacks.onLootPicked?.(msg.lootId, msg.byPlayerId, msg.accepted);
        break;
      case 'world_drop':
        if (msg.drop) this.callbacks.onWorldDrop?.(msg.drop, msg.byPlayerId);
        break;
      case 'projectile':
        if (msg.proj) this.callbacks.onProjectile?.(msg.proj);
        break;
      case 'explosion':
        this.callbacks.onExplosion?.(msg.x, msg.y, msg.z, msg.radiusM, msg.byPlayerId);
        break;
      case 'car_alarm':
        this.callbacks.onCarAlarm?.(msg.propId, msg.x, msg.y, msg.z, msg.remaining, msg.byPlayerId);
        break;
      case 'town_event':
        this.callbacks.onTownEvent?.(msg);
        break;
      case 'bike_sync':
        this.callbacks.onBikeSync?.(msg);
        break;
      case 'player_damage':
        this.callbacks.onPlayerDamage?.(msg);
        break;
      case 'sleep_state':
        this.sleepStatus = msg.status;
        this.callbacks.onSleepState?.(msg.status, msg.wakeupHours, msg.dayCount);
        break;
      case 'player_respawn':
        this.callbacks.onPlayerRespawn?.(msg);
        break;
      case 'chat':
        this.callbacks.onChat?.(msg.speaker, msg.text, msg.colorHex);
        break;
      case 'admin_effect':
        this.callbacks.onAdminEffect?.(msg);
        break;
      case 'teams_sync':
        if (Array.isArray(msg.teams)) this.callbacks.onTeamsSync?.(msg.teams);
        break;
      case 'flag_claimed':
        this.callbacks.onFlagClaimed?.(msg);
        break;
      case 'owner_update':
        this.isOwner = Boolean(msg.isOwner);
        this.callbacks.onOwnerUpdate?.(this.isOwner);
        break;
      case 'death_pack_spawn':
        this.callbacks.onDeathPackSpawn?.(msg.pack, msg.byPlayerId);
        break;
      case 'error':
        this.manualDisconnect = true;
        this.setStatus('error', String(msg.message || 'Server error.'));
        this.cleanupSocket();
        break;
    }
  }

  send(msg: ClientNetMessage): void {
    try {
      const canQueueP2p =
        !this.p2p &&
        this.status === 'connecting' &&
        this.serverUrl.startsWith('p2p://') &&
        !this.manualDisconnect;
      if (!this.p2p && !canQueueP2p && (!this.ws || this.ws.readyState !== WebSocket.OPEN)) return;
      const encoded = JSON.stringify(msg);
      if (encoded.length * 3 > MP_MAX_MESSAGE_BYTES && utf8ByteLength(encoded) > MP_MAX_MESSAGE_BYTES) return;
      if (this.p2p) {
        this.p2p.send(encoded);
        return;
      }
      if (canQueueP2p) {
        if (this.pendingP2pMessages.length >= 32) {
          this.pendingP2pMessages.shift();
        }
        this.pendingP2pMessages.push(encoded);
        return;
      }
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      this.ws.send(encoded);
    } catch {
      // ignore closed socket race
    }
  }

  sendInput(state: Omit<Extract<ClientNetMessage, { type: 'input' }>, 'type' | 'seq'>): void {
    if (this.status !== 'connected') return;
    this.seq++;
    this.send({ type: 'input', seq: this.seq, ...state });
  }

  sendCreateTeam(team: import('../sim/teams').CustomTeamDef): void {
    this.send({ type: 'team_create', team });
  }

  sendJoinTeam(teamId: string | null): void {
    this.send({ type: 'team_join', teamId });
  }

  sendFlagClaim(claim: Omit<Extract<ClientNetMessage, { type: 'flag_claim' }>, 'type'>): void {
    this.send({ type: 'flag_claim', ...claim });
  }

  sendPlayerDied(
    cause: import('../sim/teams').PlayerDeathCause | string,
    detail?: string,
    ragdoll?: {
      deathImpulseX?: number;
      deathImpulseZ?: number;
      deathZone?: string;
      severedLimbs?: { head?: boolean; leftArm?: boolean; rightArm?: boolean; leftLeg?: boolean; rightLeg?: boolean };
    },
  ): void {
    this.send({ type: 'player_died', cause, detail, ...(ragdoll ?? {}) });
  }

  private cleanupSocket(): void {
    window.clearTimeout(this.connectTimer);
    this.connectTimer = 0;
    window.clearTimeout(this.helloFallbackTimer);
    this.helloFallbackTimer = 0;
    window.clearInterval(this.pingTimer);
    this.pingTimer = 0;
    this.pendingP2pMessages.length = 0;
    const prevP2p = this.p2p;
    this.p2p = null;
    if (prevP2p) {
      try { prevP2p.close(); } catch { /* ignore */ }
    }
    const prev = this.ws;
    this.ws = null;
    if (prev) {
      prev.onopen = null;
      prev.onmessage = null;
      prev.onerror = null;
      prev.onclose = null;
      try { prev.close(); } catch { /* ignore */ }
    }
  }

  disconnect(emitStatus = true): void {
    this.manualDisconnect = true;
    this.connectGeneration++;
    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = 0;
    this.cleanupSocket();
    this.playerId = null;
    this.isOwner = false;
    this.lastSnapshotTick = -1;
    this.activePassword = '';
    this.serverUrl = '';
    this.joinAddressLabel = '';
    this.wasConnected = false;
    this.reconnectAttempts = 0;
    this.seq = 0;
    this.helloSent = false;
    this.remotePlayers.clear();
    this.lockedContainers.clear();
    this.pendingInputs.length = 0;
    this.pendingP2pMessages.length = 0;
    this.sleepStatus = null;
    this.pingMs = 0;
    this.lastConnectOpts = null;
    if (emitStatus) this.setStatus('idle');
  }
}
