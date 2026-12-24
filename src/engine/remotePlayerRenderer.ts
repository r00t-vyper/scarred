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
import {
  HUMANOID_DIMS_STANDARD,
  applyHumanoidVerletToRig,
  createHumanoidRagdoll,
  resetHumanoidLimbTransforms,
  sampleBodySlope,
  stepHumanoidRagdoll,
  type HumanoidRagdollState,
  type RagdollSeveredFlags,
  type RagdollZone,
} from './ragdollHelper';

interface RemotePlayerNode {
  id: string;
  root: THREE.Group;
  rig: PlayerRig;
  nameSprite: THREE.Sprite;
  nameCanvas: HTMLCanvasElement;
  nameCtx: CanvasRenderingContext2D;
  nameTex: THREE.CanvasTexture;
  lastNameKey: string;
  lastGearRef: NetPlayerState['gear'];
  lastOutfitHex: number;
  lastGearKey: string;
  lastTeamHex: number | null;
  lastTeamSig: string;
  lastCustomTeamId: string | null | undefined;
  lastFacePresetId: string | undefined;
  lastHairStyleId: string | undefined;
  lastHairColorHex: number | undefined;
  lastHeldItem: string;
  lastHideHeld: boolean;
  lastAttOptic: string | undefined;
  lastAttMuzzle: string | undefined;
  lastAttUnderbarrel: string | undefined;
  lastAttRail: string | undefined;
  lastAttMag: string | undefined;
  lastAttStock: string | undefined;
  lastHeldKey: string;
  lastNvgOn: boolean;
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
  lastPaddleHalfCycle: number;
  losVisible: boolean;
  losCheckTimer: number;
  parachuteGroup: THREE.Group;
  lightCone: THREE.Mesh;
  baseBodyYaw?: number;
  ragdoll?: HumanoidRagdollState;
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

  private onPaddleSplash: ((x: number, y: number, z: number, sideSign: number, yaw: number) => void) | null = null;
  private readonly paddleBladeScratch = new THREE.Vector3();

  setPaddleSplashCallback(cb: ((x: number, y: number, z: number, sideSign: number, yaw: number) => void) | null): void {
    this.onPaddleSplash = cb;
  }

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

    // Pooled parachute canopy & suspension lines for remote airborne drops
    const parachuteGroup = new THREE.Group();
    const canopyGeo = new THREE.BoxGeometry(3.4, 0.24, 1.6);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xc2b69a, roughness: 0.92, metalness: 0.0 });
    const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
    canopyMesh.position.set(0, 3.85, 0);
    canopyMesh.castShadow = false;
    parachuteGroup.add(canopyMesh);
    const sideGeo = new THREE.BoxGeometry(0.45, 0.42, 1.55);
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x8f3a26, roughness: 0.9, metalness: 0.0 });
    const sideL = new THREE.Mesh(sideGeo, sideMat);
    sideL.position.set(-1.62, 3.55, 0);
    sideL.rotation.z = 0.52;
    const sideR = new THREE.Mesh(sideGeo, sideMat);
    sideR.position.set(1.62, 3.55, 0);
    sideR.rotation.z = -0.52;
    parachuteGroup.add(sideL, sideR);
    const lineGeo = new THREE.BoxGeometry(0.025, 2.5, 0.025);
    const lineMat = new THREE.MeshBasicMaterial({ color: 0x262626 });
    const lxOff = [-1.15, 1.15, -1.15, 1.15];
    const lzOff = [-0.55, -0.55, 0.55, 0.55];
    for (let li = 0; li < 4; li++) {
      const line = new THREE.Mesh(lineGeo, lineMat);
      line.position.set(lxOff[li] * 0.56, 2.52, lzOff[li] * 0.52);
      line.rotation.z = lxOff[li] > 0 ? -0.32 : 0.32;
      line.rotation.x = lzOff[li] > 0 ? 0.16 : -0.16;
      parachuteGroup.add(line);
    }
    parachuteGroup.visible = Boolean(p.parachute && p.alive);
    root.add(parachuteGroup);

    // Subtle flashlight beam cone for remote players with active lightOn
    const coneGeo = new THREE.ConeGeometry(1.15, 5.2, 10, 1, true);
    coneGeo.translate(0, -2.6, 0);
    coneGeo.rotateX(Math.PI * 0.5);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xfff1c9,
      transparent: true,
      opacity: 0.085,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const lightCone = new THREE.Mesh(coneGeo, coneMat);
    lightCone.position.set(0, 1.48, 0);
    lightCone.visible = Boolean(p.lightOn && p.alive);
    root.add(lightCone);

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
      lastGearRef: p.gear,
      lastOutfitHex: p.outfitHex,
      lastGearKey: `${p.outfitHex}|${gKey}`,
      lastTeamHex: initTeamHex,
      lastTeamSig: '',
      lastCustomTeamId: p.customTeamId,
      lastFacePresetId: p.appearance?.facePresetId,
      lastHairStyleId: p.appearance?.hairStyleId,
      lastHairColorHex: p.appearance?.hairColorHex,
      lastHeldItem: p.heldItem,
      lastHideHeld: !p.alive || p.sleeping || p.anim === 'sleep',
      lastAttOptic: p.attachments?.optic,
      lastAttMuzzle: p.attachments?.muzzle,
      lastAttUnderbarrel: p.attachments?.underbarrel,
      lastAttRail: p.attachments?.rail,
      lastAttMag: p.attachments?.mag,
      lastAttStock: p.attachments?.stock,
      lastHeldKey: '',
      lastNvgOn: Boolean(p.nvgOn),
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
      lastPaddleHalfCycle: Math.floor((p.paddlePhase ?? 0) / Math.PI),
      losVisible: true,
      losCheckTimer: Math.random() * 0.18,
      parachuteGroup,
      lightCone,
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
        if (p.gear !== node.lastGearRef || p.outfitHex !== node.lastOutfitHex) {
          node.lastGearRef = p.gear;
          node.lastOutfitHex = p.outfitHex;
          const g = p.gear;
          const gKey = g
            ? `${g.head ?? ''}:${g.face ?? ''}:${g.vest ?? ''}:${g.jacket ?? ''}:${g.undersuit ?? ''}:${g.pants ?? ''}:${g.boots ?? ''}:${g.backpack ?? ''}:${g.watch ?? ''}:${g.trinket1 ?? ''}:${g.trinket2 ?? ''}:${g.trinket3 ?? ''}:${g.trinket4 ?? ''}`
            : '';
          const gearKey = `${p.outfitHex}|${gKey}`;
          if (gearKey !== node.lastGearKey) {
            node.lastGearKey = gearKey;
            node.rig.applyGear(p.gear ?? null, p.outfitHex);
          }
        }
        const app = p.appearance;
        if (
          app &&
          (app.facePresetId !== node.lastFacePresetId ||
            app.hairStyleId !== node.lastHairStyleId ||
            app.hairColorHex !== node.lastHairColorHex)
        ) {
          node.lastFacePresetId = app.facePresetId;
          node.lastHairStyleId = app.hairStyleId;
          node.lastHairColorHex = app.hairColorHex;
          node.rig.setAppearance(app);
        }
        const teamHex = p.customTeamId ? null : getTeamColorHex(p.team ?? null);
        if (p.customTeamId !== node.lastCustomTeamId || teamHex !== node.lastTeamHex) {
          node.lastCustomTeamId = p.customTeamId;
          node.lastTeamHex = teamHex;
          node.lastTeamSig = this.applyNodeTeam(node.rig, p);
        }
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
    node.parachuteGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material;
        if (Array.isArray(mat)) mat.forEach((mm) => mm.dispose());
        else mat?.dispose?.();
      }
    });
    node.lightCone.geometry.dispose();
    (node.lightCone.material as THREE.Material).dispose();
    node.nameTex.dispose();
    (node.nameSprite.material as THREE.SpriteMaterial).dispose();
    this.nodes.delete(id);
  }

  snapRespawn(playerId: string, x: number, y: number, z: number, yaw: number, parachute: boolean): void {
    const node = this.nodes.get(playerId);
    if (!node) return;
    node.renderX = x;
    node.renderY = y;
    node.renderZ = z;
    node.targetX = x;
    node.targetY = y;
    node.targetZ = z;
    node.renderYaw = yaw;
    node.targetYaw = yaw;
    node.latest.x = x;
    node.latest.y = y;
    node.latest.z = z;
    node.latest.yaw = yaw;
    node.latest.alive = true;
    node.latest.hp = 100;
    node.latest.anim = 'idle';
    node.latest.sleeping = false;
    node.latest.parachute = parachute;
    node.hitFlash = 0;
    node.ragdoll = undefined;
    node.baseBodyYaw = yaw + Math.PI;
    node.latest.deathImpulseX = undefined;
    node.latest.deathImpulseZ = undefined;
    node.latest.deathZone = undefined;
    node.latest.severedLimbs = undefined;
    resetHumanoidLimbTransforms(node.rig);
    node.rig.setSeveredLimbs(null);
    node.root.position.set(x, y, z);
    node.parachuteGroup.visible = parachute;
    this.drawNameplate(node);
  }

  applyDeathData(
    playerId: string,
    impulseX?: number,
    impulseZ?: number,
    zone?: string,
    severedLimbs?: RagdollSeveredFlags,
  ): void {
    const node = this.nodes.get(playerId);
    if (!node) return;
    node.latest.alive = false;
    node.latest.anim = 'dead';
    node.latest.hp = 0;
    if (impulseX !== undefined) node.latest.deathImpulseX = impulseX;
    if (impulseZ !== undefined) node.latest.deathImpulseZ = impulseZ;
    if (zone !== undefined) node.latest.deathZone = zone;
    if (severedLimbs !== undefined) node.latest.severedLimbs = severedLimbs;
    node.rig.setSeveredLimbs(node.latest.severedLimbs);
    node.ragdoll = undefined; // force fresh Verlet launch with authoritative impulse
    this.drawNameplate(node);
  }

  clear(): void {
    for (const [id, node] of this.nodes) {
      this.removeNode(id, node);
    }
    this.scratchHitMeshes.length = 0;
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

      // Keep severed gore stumps synced immediately on alive/dead state
      node.rig.setSeveredLimbs(p.alive ? null : p.severedLimbs);

      if (!p.alive) {
        const sampleGroundY = world
          ? (wx: number, wz: number, refY?: number) => world.getSupportFloorY(wx, (refY ?? node.renderY) + 0.55, wz, 0.22, 0.6)
          : undefined;
        const isSolid = world
          ? (vx: number, vy: number, vz: number) => world.isSolid(vx, vy, vz)
          : undefined;
        let rg = node.ragdoll;
        if (!rg) {
          let idHash = 0;
          for (let i = 0; i < node.id.length; i++) idHash = (idHash * 31 + node.id.charCodeAt(i)) | 0;
          const dz: RagdollZone =
            p.deathZone === 'head' || p.severedLimbs?.head
              ? 'head'
              : p.deathZone === 'leftLeg' || p.deathZone === 'rightLeg'
                ? 'limb'
                : 'torso';
          rg = createHumanoidRagdoll(
            Math.abs(idHash),
            node.renderYaw + Math.PI,
            p.deathImpulseX ?? -Math.sin(node.renderYaw) * 3.0,
            p.deathImpulseZ ?? -Math.cos(node.renderYaw) * 3.0,
            dz,
            false,
            false,
            1.1,
            node.renderX,
            node.renderY,
            node.renderZ,
            HUMANOID_DIMS_STANDARD,
            p.severedLimbs,
            sampleGroundY,
          );
          node.ragdoll = rg;
        }
        node.root.position.set(rg.originX, rg.originY, rg.originZ);
        node.root.rotation.y = rg.entityYaw;
        if (rg.settled && sampleGroundY && rg.settledFloorY !== undefined) {
          const gUnder = sampleGroundY(rg.pelvisWorldX, rg.pelvisWorldZ, rg.pelvisWorldY);
          if (Number.isFinite(gUnder) && Math.abs(gUnder - rg.settledFloorY) > 0.18) {
            rg.settled = false;
            rg.settleTime = 0;
          }
        }
        if (!rg.settled) {
          const slope = sampleBodySlope(
            rg.originX, rg.originY, rg.originZ, rg.entityYaw,
            rg.x, rg.z, 0, Math.sin(rg.rx) >= 0 ? 1 : -1,
            0.55, 0.35, sampleGroundY,
          );
          stepHumanoidRagdoll(rg, dt, slope.floorDeltaY, slope.slopePitch, slope.slopeRoll, sampleGroundY, isSolid, p.severedLimbs);
          applyHumanoidVerletToRig(rg, node.root, node.rig);
        }
        node.parachuteGroup.visible = false;
        node.lightCone.visible = false;
        node.nameSprite.position.y = 0.92;
        const distD = Math.hypot(rg.pelvisWorldX - camX, rg.pelvisWorldY + 0.92 - camY, rg.pelvisWorldZ - camZ);
        const fadeD = distD < 34 ? 1.0 : Math.max(0, 1 - (distD - 34) / 28);
        node.nameSprite.visible = node.losVisible && fadeD > 0.04;
        continue;
      }
      if (node.ragdoll) {
        node.ragdoll = undefined;
        resetHumanoidLimbTransforms(node.rig);
      }

      // Vehicle riders (bike, moped, kayak) keep their torso locked straight forward; ONLY the head pivots!
      const onLockedVehicle =
        (p.vehicle === 'bike' || p.vehicle === 'moped' || p.vehicle === 'kayak') &&
        ((p.vehicleSeat ?? 0) === 0 || p.vehicle === 'kayak');
      const desiredBodyYaw = p.bodyYaw !== undefined ? p.bodyYaw : node.renderYaw;
      if (onLockedVehicle) {
        node.baseBodyYaw = desiredBodyYaw + Math.PI;
      } else if (p.bodyYaw !== undefined) {
        const curBase = node.baseBodyYaw ?? (desiredBodyYaw + Math.PI);
        const rawBodyDiff = (desiredBodyYaw + Math.PI) - curBase;
        const bodyDiff = Number.isFinite(rawBodyDiff) ? Math.atan2(Math.sin(rawBodyDiff), Math.cos(rawBodyDiff)) : 0;
        node.baseBodyYaw = curBase + bodyDiff * bodyLerpK;
      } else {
        node.baseBodyYaw = node.renderYaw + Math.PI;
      }
      node.rig.bodyGroup.rotation.y = node.baseBodyYaw;
      const headYawRef = onLockedVehicle ? desiredBodyYaw : node.renderYaw;
      const headYawVal =
        p.headYaw !== undefined
          ? Math.max(-1.02, Math.min(1.02, p.headYaw))
          : Math.max(-1.02, Math.min(1.02, Math.atan2(Math.sin(node.targetYaw - headYawRef), Math.cos(node.targetYaw - headYawRef))));

      // Detect remote kayak paddle half-cycle crossings to emit paddle water splashes
      if (p.vehicle === 'kayak' && (p.vehicleSeat ?? 0) === 0 && p.alive) {
        const curPhase = p.paddlePhase ?? 0;
        const curHalf = Math.floor(curPhase / Math.PI);
        if (curHalf !== node.lastPaddleHalfCycle) {
          node.lastPaddleHalfCycle = curHalf;
          if (this.onPaddleSplash) {
            const sideSign: 1 | -1 = Math.sin(curPhase) >= 0 ? 1 : -1;
            const bladePos = node.rig.getPaddleBladeWorldPos(sideSign, this.paddleBladeScratch);
            this.onPaddleSplash(bladePos.x, bladePos.y, bladePos.z, sideSign, desiredBodyYaw + Math.PI);
          }
        }
      }

      const hideHeld = !p.alive || p.sleeping || p.anim === 'sleep';
      const att = p.attachments;
      const aOpt = att?.optic;
      const aMuz = att?.muzzle;
      const aUnd = att?.underbarrel;
      const aRail = att?.rail;
      const aMag = att?.mag;
      const aStk = att?.stock;
      if (
        p.heldItem !== node.lastHeldItem ||
        hideHeld !== node.lastHideHeld ||
        aOpt !== node.lastAttOptic ||
        aMuz !== node.lastAttMuzzle ||
        aUnd !== node.lastAttUnderbarrel ||
        aRail !== node.lastAttRail ||
        aMag !== node.lastAttMag ||
        aStk !== node.lastAttStock ||
        node.lastHeldKey === ''
      ) {
        node.lastHeldItem = p.heldItem;
        node.lastHideHeld = hideHeld;
        node.lastAttOptic = aOpt;
        node.lastAttMuzzle = aMuz;
        node.lastAttUnderbarrel = aUnd;
        node.lastAttRail = aRail;
        node.lastAttMag = aMag;
        node.lastAttStock = aStk;
        const attKey = att
          ? `${aOpt ?? ''}:${aMuz ?? ''}:${aUnd ?? ''}:${aRail ?? ''}:${aMag ?? ''}:${aStk ?? ''}`
          : '';
        const heldKey = `${p.heldItem}|${hideHeld ? 1 : 0}|${attKey}`;
        if (heldKey !== node.lastHeldKey) {
          node.lastHeldKey = heldKey;
          node.rig.setHeldItem(p.heldItem, p.attachments as Record<string, string> | undefined, hideHeld);
        }
      }
      const nvgOn = Boolean(p.nvgOn);
      if (nvgOn !== node.lastNvgOn) {
        node.lastNvgOn = nvgOn;
        node.rig.setNvgActive(nvgOn);
      }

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
      animParams.paddlePhase = p.vehicle === 'kayak' ? (p.paddlePhase ?? 0) : 0;
      animParams.steerInput = p.steerInput ?? 0;
      animParams.isBlocking = Boolean(p.isBlocking);
      animParams.vy = p.vy;
      animParams.baseBodyYaw = node.baseBodyYaw;
      node.rig.applyAnimation(animParams);

      // Show parachute canopy when remotely parachuting, and apply gentle hover tilt for creative flight
      const isParachuting = Boolean(p.parachute && p.alive);
      node.parachuteGroup.visible = isParachuting;
      if (isParachuting) {
        node.parachuteGroup.rotation.set(
          Math.sin(timeSec * 1.35 + node.renderX * 0.2) * 0.05,
          node.renderYaw,
          Math.cos(timeSec * 1.7 + node.renderZ * 0.2) * 0.07,
        );
      }
      if (p.creativeFlying && p.alive) {
        node.rig.bodyGroup.rotation.x = -Math.min(0.28, Math.max(-0.18, horizSpeed * 0.018));
      }

      // Remote flashlight cone oriented along look yaw/pitch
      const showLight = Boolean(p.lightOn && p.alive);
      node.lightCone.visible = showLight;
      if (showLight) {
        node.lightCone.position.set(0, p.stance === 'prone' ? 0.45 : p.stance === 'crouch' ? 1.08 : 1.48, 0);
        node.lightCone.rotation.set(node.renderPitch, node.renderYaw + Math.PI, 0, 'YXZ');
      }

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
    this.customTeamsById.clear();
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
