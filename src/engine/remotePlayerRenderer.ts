/**
 * Articulated Third-Person Remote Player Renderer & Floating Nameplates
 *
 * Delegates articulated body, layered armor/clothing/backpack/wristwatch gear,
 * held items, and pose animation to the shared `PlayerRig`, while keeping
 * smooth network interpolation and LOS-occluded distance-scaled nameplates.
 */

import * as THREE from 'three';
import type { NetPlayerState } from '../sim/netProtocol';
import type { HalfVoxelWorld } from '../sim/voxelWorld';
import { type CustomTeamDef, getTeamColorCss, getTeamColorHex } from '../sim/teams';
import { PlayerRig } from './playerRig';

interface RemotePlayerNode {
  id: string;
  root: THREE.Group;
  rig: PlayerRig;
  nameSprite: THREE.Sprite;
  nameCanvas: HTMLCanvasElement;
  nameCtx: CanvasRenderingContext2D;
  nameTex: THREE.CanvasTexture;
  lastNameKey: string;
  lastGearKey: string;
  lastTeamHex: number | null;
  lastHeldKey: string;
  renderX: number;
  renderY: number;
  renderZ: number;
  renderYaw: number;
  renderPitch: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  targetPitch: number;
  latest: NetPlayerState;
  stridePhase: number;
  hitFlash: number;
  swingPhase: number;
  losVisible: boolean;
  losCheckTimer: number;
}

export class RemotePlayerRenderer {
  private readonly group = new THREE.Group();
  getGroup(): THREE.Group { return this.group; }
  private readonly nodes = new Map<string, RemotePlayerNode>();
  private readonly scratchSeen = new Set<string>();
  private readonly scratchHitMeshes: Array<{ playerId: string; mesh: THREE.Object3D }> = [];
  private readonly scratchAnimParams: Parameters<PlayerRig['applyAnimation']>[0] = {
    anim: 'idle',
    stance: 'stand',
    pitch: 0,
    headYaw: 0,
    stridePhase: 0,
    swingPhase: 0,
    reloadPhase: 0,
    shovePhase: 0,
    eatPhase: 0,
    moving: false,
    sprinting: false,
    isSwimming: false,
    onLadder: false,
    reloading: false,
    aiming: false,
    shooting: false,
    landing: false,
    hitTwitch: 0,
    horizSpeed: 0,
    dt: 0,
    timeSec: 0,
    hitFlash: 0,
    sleeping: false,
    alive: true,
    sliding: false,
    lean: 0,
    mountedVehicle: 'none',
    vehicleSeat: 0,
    vehicleLean: 0,
    pedalPhase: 0,
    paddlePhase: 0,
    vy: 0,
  };

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  private drawNameplate(node: RemotePlayerNode): void {
    const p = node.latest;
    const statusTag = !p.alive ? ' [DOWN]' : p.sleeping ? ' [ZZZ]' : '';
    const showBar = p.alive && p.hp < 99;
    const key = `${p.name}|${p.outfitHex}|${p.team ?? ''}|${Math.round(p.hp / 5)}|${showBar ? 1 : 0}|${statusTag}`;
    if (key === node.lastNameKey) return;
    node.lastNameKey = key;

    const ctx = node.nameCtx;
    const w = node.nameCanvas.width;
    const h = node.nameCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(10, 14, 18, 0.78)';
    ctx.fillRect(8, 8, w - 16, h - 16);

    const teamCss = getTeamColorCss(p.team ?? null);
    const hexStr = teamCss ?? `#${(p.outfitHex & 0xffffff).toString(16).padStart(6, '0')}`;
    ctx.fillStyle = hexStr;
    ctx.fillRect(8, 8, 8, h - 16);

    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = !p.alive ? '#e2847a' : p.sleeping ? '#d4a259' : '#f2ede2';
    const maxNameLen = Math.max(6, 20 - statusTag.length);
    const displayText = `${p.name.slice(0, maxNameLen)}${statusTag}`;
    ctx.fillText(displayText, w / 2 + 2, p.hp < 99 && p.alive ? 24 : h / 2);

    if (p.alive && p.hp < 99) {
      const bx = 26;
      const bw = w - 52;
      ctx.fillStyle = 'rgba(30, 36, 42, 0.9)';
      ctx.fillRect(bx, 40, bw, 6);
      ctx.fillStyle = p.hp > 50 ? '#74b86a' : p.hp > 25 ? '#e3b469' : '#de5b50';
      ctx.fillRect(bx, 40, Math.max(2, (bw * Math.max(0, Math.min(100, p.hp))) / 100), 6);
    }

    node.nameTex.needsUpdate = true;
  }

  private customTeamsById = new Map<string, CustomTeamDef>();

  setCustomTeams(teams: ReadonlyArray<CustomTeamDef>): void {
    this.customTeamsById.clear();
    for (const t of teams) this.customTeamsById.set(t.id, t);
  }

  private applyNodeTeam(rig: PlayerRig, p: NetPlayerState): string {
    const custom = p.customTeamId ? this.customTeamsById.get(p.customTeamId) : null;
    if (custom) {
      rig.setTeamEmblem(custom.primaryHex, custom.emblemPixels);
      return `custom:${custom.id}:${custom.primaryHex}:${custom.emblemPixels.slice(0, 8).join('')}`;
    }
    const hex = getTeamColorHex(p.team ?? null);
    rig.setTeamColor(hex);
    return `team:${hex ?? 'none'}`;
  }

  private buildNode(p: NetPlayerState): RemotePlayerNode {
    const root = new THREE.Group();
    const idSeed = p.id.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 29);
    const rig = new PlayerRig({
      seed: idSeed,
      outfitHex: p.outfitHex,
      appearance: p.appearance,
      gear: p.gear ?? null,
      showShadow: true,
    });
    this.applyNodeTeam(rig, p);
    root.add(rig.root);

    const nameCanvas = document.createElement('canvas');
    nameCanvas.width = 256;
    nameCanvas.height = 56;
    const nameCtx = nameCanvas.getContext('2d')!;
    const nameTex = new THREE.CanvasTexture(nameCanvas);
    nameTex.colorSpace = THREE.SRGBColorSpace;
    const nameMat = new THREE.SpriteMaterial({
      map: nameTex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    const nameSprite = new THREE.Sprite(nameMat);
    nameSprite.position.set(0, 1.98, 0);
    nameSprite.scale.set(1.55, 0.34, 1);
    root.add(nameSprite);

    this.group.add(root);

    const initTeamHex = getTeamColorHex(p.team ?? null);
    const g = p.gear;
    const gKey = g
      ? `${g.head ?? ''}:${g.face ?? ''}:${g.vest ?? ''}:${g.jacket ?? ''}:${g.undersuit ?? ''}:${g.pants ?? ''}:${g.boots ?? ''}:${g.backpack ?? ''}:${g.watch ?? ''}:${g.trinket1 ?? ''}:${g.trinket2 ?? ''}:${g.trinket3 ?? ''}:${g.trinket4 ?? ''}`
      : '';
    const node: RemotePlayerNode = {
      id: p.id,
      root,
      rig,
      nameSprite,
      nameCanvas,
      nameCtx,
      nameTex,
      lastNameKey: '',
      lastGearKey: `${p.outfitHex}|${gKey}`,
      lastTeamHex: initTeamHex,
      lastHeldKey: '',
      renderX: Number.isFinite(p.x) ? p.x : 0,
      renderY: Number.isFinite(p.y) ? p.y : 0,
      renderZ: Number.isFinite(p.z) ? p.z : 0,
      renderYaw: Number.isFinite(p.yaw) ? p.yaw : 0,
      renderPitch: Number.isFinite(p.pitch) ? p.pitch : 0,
      targetX: Number.isFinite(p.x) ? p.x : 0,
      targetY: Number.isFinite(p.y) ? p.y : 0,
      targetZ: Number.isFinite(p.z) ? p.z : 0,
      targetYaw: Number.isFinite(p.yaw) ? p.yaw : 0,
      targetPitch: Number.isFinite(p.pitch) ? p.pitch : 0,
      latest: p,
      stridePhase: 0,
      hitFlash: 0,
      swingPhase: 0,
      losVisible: true,
      losCheckTimer: Math.random() * 0.18,
    };
    this.drawNameplate(node);
    return node;
  }

  syncState(players: ReadonlyArray<NetPlayerState>, localPlayerId: string | null): void {
    if (players.length === 0 && this.nodes.size === 0) return;
    const seen = this.scratchSeen;
    seen.clear();
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (p.id === localPlayerId) continue;
      seen.add(p.id);
      let node = this.nodes.get(p.id);
      if (!node) {
        node = this.buildNode(p);
        this.nodes.set(p.id, node);
      } else {
        if (p.hp < node.latest.hp - 1) node.hitFlash = 0.22;
        node.latest = p;
        if (Number.isFinite(p.x)) node.targetX = p.x;
        if (Number.isFinite(p.y)) node.targetY = p.y;
        if (Number.isFinite(p.z)) node.targetZ = p.z;
        if (Number.isFinite(p.yaw)) node.targetYaw = p.yaw;
        if (Number.isFinite(p.pitch)) node.targetPitch = p.pitch;
        const g = p.gear;
        const gKey = g
          ? `${g.head ?? ''}:${g.face ?? ''}:${g.vest ?? ''}:${g.jacket ?? ''}:${g.undersuit ?? ''}:${g.pants ?? ''}:${g.boots ?? ''}:${g.backpack ?? ''}:${g.watch ?? ''}:${g.trinket1 ?? ''}:${g.trinket2 ?? ''}:${g.trinket3 ?? ''}:${g.trinket4 ?? ''}`
          : '';
        const gearKey = `${p.outfitHex}|${gKey}`;
        if (gearKey !== node.lastGearKey) {
          node.lastGearKey = gearKey;
          node.rig.applyGear(p.gear ?? null, p.outfitHex);
        }
        if (p.appearance) {
          node.rig.setAppearance(p.appearance);
        }
        this.applyNodeTeam(node.rig, p);
        this.drawNameplate(node);
      }
    }
    for (const [id, node] of this.nodes) {
      if (!seen.has(id)) {
        this.removeNode(id, node);
      }
    }
  }

  private removeNode(id: string, node: RemotePlayerNode): void {
    this.group.remove(node.root);
    node.rig.dispose();
    node.nameTex.dispose();
    (node.nameSprite.material as THREE.SpriteMaterial).dispose();
    this.nodes.delete(id);
  }

  clear(): void {
    for (const [id, node] of this.nodes) {
      this.removeNode(id, node);
    }
  }

  update(
    dt: number,
    camX: number,
    camY: number,
    camZ: number,
    world: HalfVoxelWorld | null,
    timeSec: number,
  ): void {
    const lerpK = 1 - Math.exp(-13 * Math.max(0, dt));
    const bodyLerpK = 1 - Math.exp(-14 * Math.max(0, dt));
    const animParams = this.scratchAnimParams;
    for (const node of this.nodes.values()) {
      const sdx = node.targetX - node.renderX;
      const sdy = node.targetY - node.renderY;
      const sdz = node.targetZ - node.renderZ;
      const snapDistSq = sdx * sdx + sdy * sdy + sdz * sdz;
      if (
        !Number.isFinite(node.renderX) ||
        !Number.isFinite(node.renderY) ||
        !Number.isFinite(node.renderZ) ||
        !Number.isFinite(node.targetX) ||
        !Number.isFinite(node.targetY) ||
        !Number.isFinite(node.targetZ) ||
        !Number.isFinite(snapDistSq) ||
        snapDistSq > 144
      ) {
        if (Number.isFinite(node.targetX)) node.renderX = node.targetX;
        if (Number.isFinite(node.targetY)) node.renderY = node.targetY;
        if (Number.isFinite(node.targetZ)) node.renderZ = node.targetZ;
      } else {
        node.renderX += (node.targetX - node.renderX) * lerpK;
        node.renderY += (node.targetY - node.renderY) * lerpK;
        node.renderZ += (node.targetZ - node.renderZ) * lerpK;
      }
      const rawDy = node.targetYaw - node.renderYaw;
      const dy = Number.isFinite(rawDy) ? Math.atan2(Math.sin(rawDy), Math.cos(rawDy)) : 0;
      const nextYaw = (Number.isFinite(node.renderYaw) ? node.renderYaw : 0) + dy * lerpK;
      node.renderYaw = Math.atan2(Math.sin(nextYaw), Math.cos(nextYaw));
      if (Number.isFinite(node.targetPitch)) {
        node.renderPitch += (node.targetPitch - node.renderPitch) * lerpK;
      }

      node.root.position.set(node.renderX, node.renderY, node.renderZ);
      const p = node.latest;
      node.root.visible = !p.invisible;
      if (!node.root.visible) continue;
      const horizSpeed = Math.hypot(p.vx, p.vz);
      const isSprint = Boolean(p.sprinting) || p.anim === 'sprint' || horizSpeed > 4.4;
      const moving = horizSpeed > 0.35 || p.anim === 'walk' || isSprint;
      if (moving) node.stridePhase += dt * (isSprint ? 12.8 : 8.2);
      if (p.anim === 'swing' && !p.swingPhase) node.swingPhase += dt * 15;
      else if (p.anim !== 'swing') node.swingPhase = 0;
      if (node.hitFlash > 0) node.hitFlash = Math.max(0, node.hitFlash - dt);

      // Use synced bodyYaw/headYaw if sent by peer, otherwise solve dead-zone locally
      const desiredBodyYaw = p.bodyYaw !== undefined ? p.bodyYaw : node.renderYaw;
      const rawBodyDiff = (desiredBodyYaw + Math.PI) - node.rig.bodyGroup.rotation.y;
      const bodyDiff = Number.isFinite(rawBodyDiff) ? Math.atan2(Math.sin(rawBodyDiff), Math.cos(rawBodyDiff)) : 0;
      node.rig.bodyGroup.rotation.y =
        p.bodyYaw !== undefined
          ? node.rig.bodyGroup.rotation.y + bodyDiff * bodyLerpK
          : node.renderYaw + Math.PI;
      const headYawVal =
        p.headYaw !== undefined
          ? Math.max(-1.02, Math.min(1.02, p.headYaw))
          : Math.max(-1.02, Math.min(1.02, Math.atan2(Math.sin(node.targetYaw - node.renderYaw), Math.cos(node.targetYaw - node.renderYaw))));

      const hideHeld = !p.alive || p.sleeping || p.anim === 'sleep';
      const att = p.attachments;
      const attKey = att
        ? `${att.optic ?? ''}:${att.muzzle ?? ''}:${att.underbarrel ?? ''}:${att.rail ?? ''}:${att.mag ?? ''}:${att.stock ?? ''}`
        : '';
      const heldKey = `${p.heldItem}|${hideHeld ? 1 : 0}|${attKey}`;
      if (heldKey !== node.lastHeldKey) {
        node.lastHeldKey = heldKey;
        node.rig.setHeldItem(p.heldItem, p.attachments as Record<string, string> | undefined, hideHeld);
      }
      node.rig.setNvgActive(Boolean(p.nvgOn));

      animParams.anim = p.anim;
      animParams.stance = p.stance;
      animParams.pitch = node.renderPitch;
      animParams.headYaw = headYawVal;
      animParams.stridePhase = node.stridePhase;
      animParams.swingPhase = p.swingPhase && p.swingPhase > 0 ? p.swingPhase : node.swingPhase;
      animParams.reloadPhase = p.reloadPhase;
      animParams.shovePhase = p.shovePhase;
      animParams.eatPhase = p.eatPhase;
      animParams.moving = moving;
      animParams.sprinting = isSprint;
      animParams.isSwimming = Boolean(p.isSwimming) || p.anim === 'swim';
      animParams.onLadder = Boolean(p.onLadder) || p.anim === 'ladder';
      animParams.reloading = Boolean(p.reloading) || p.anim === 'reload';
      animParams.aiming = Boolean(p.aiming) || p.anim === 'aim';
      animParams.shooting = Boolean(p.shooting) || p.anim === 'shoot';
      animParams.landing = Boolean(p.landing) || p.anim === 'land';
      animParams.hitTwitch = Math.max(p.hitTwitch ?? 0, node.hitFlash > 0 ? Math.min(1, node.hitFlash * 4) : 0);
      animParams.horizSpeed = horizSpeed;
      animParams.vx = p.vx;
      animParams.vz = p.vz;
      animParams.meshYaw = node.rig.bodyGroup.rotation.y;
      animParams.dt = dt;
      animParams.timeSec = timeSec;
      animParams.hitFlash = node.hitFlash;
      animParams.sleeping = p.sleeping;
      animParams.alive = p.alive;
      animParams.sliding = p.anim === 'slide';
      animParams.lean = p.lean ?? 0;
      animParams.mountedVehicle = p.vehicle ?? 'none';
      animParams.vehicleSeat = p.vehicleSeat ?? 0;
      animParams.vehicleLean = p.vehicleLean ?? 0;
      animParams.pedalPhase = p.vehicle === 'bike' ? (p.pedalPhase ?? node.stridePhase) : node.stridePhase;
      animParams.paddlePhase = timeSec * 4.2;
      animParams.vy = p.vy;
      node.rig.applyAnimation(animParams);

      // Scale nameplate & LOS height cleanly to current stance/state
      const plateY = !p.alive || p.sleeping ? 0.92 : p.stance === 'prone' ? 0.95 : p.stance === 'crouch' ? 1.56 : 1.98;
      const losTargetY = !p.alive || p.sleeping ? 0.45 : p.stance === 'prone' ? 0.55 : p.stance === 'crouch' ? 1.15 : 1.62;
      node.nameSprite.position.y = plateY;

      const dist = Math.hypot(node.renderX - camX, node.renderY + plateY - camY, node.renderZ - camZ);
      node.losCheckTimer -= dt;
      if (world && node.losCheckTimer <= 0) {
        node.losCheckTimer = 0.18;
        if (dist > 62) {
          node.losVisible = false;
        } else {
          const dx = node.renderX - camX;
          const dyCam = node.renderY + losTargetY - camY;
          const dz = node.renderZ - camZ;
          const len = Math.hypot(dx, dyCam, dz) || 1;
          const hit = world.raycast(camX, camY, camZ, dx / len, dyCam / len, dz / len, Math.max(0.2, len - 0.5), true);
          node.losVisible = !hit;
        }
      }

      const fade = dist < 34 ? 1.0 : Math.max(0, 1 - (dist - 34) / 28);
      node.nameSprite.visible = node.losVisible && fade > 0.04;
      if (node.nameSprite.visible) {
        const sMat = node.nameSprite.material as THREE.SpriteMaterial;
        sMat.opacity = fade;
        const scaleMult = Math.max(0.85, Math.min(2.6, dist * 0.1));
        node.nameSprite.scale.set(1.55 * scaleMult, 0.34 * scaleMult, 1);
      }
    }
  }

  getHitMeshes(): Array<{ playerId: string; mesh: THREE.Object3D }> {
    const out = this.scratchHitMeshes;
    out.length = 0;
    for (const node of this.nodes.values()) {
      if (node.latest.alive && !node.latest.invisible) out.push({ playerId: node.id, mesh: node.rig.bodyGroup });
    }
    return out;
  }

  triggerMuzzleFlash(playerId: string, scaleMult = 1.0, recoilStrength = 1.0): void {
    const node = this.nodes.get(playerId);
    if (!node || !node.latest.alive) return;
    node.rig.triggerMuzzleFlash(scaleMult, recoilStrength);
  }

  hasNearbyPlayers(x: number, y: number, z: number, maxDist = 110): boolean {
    const maxSq = maxDist * maxDist;
    for (const node of this.nodes.values()) {
      const dx = node.renderX - x;
      const dy = node.renderY - y;
      const dz = node.renderZ - z;
      if (dx * dx + dy * dy + dz * dz <= maxSq) return true;
    }
    return false;
  }

  dispose(): void {
    this.clear();
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
