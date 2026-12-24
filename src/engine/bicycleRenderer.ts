/**
 * 3D Blocky Mountain Bicycle Scene Renderer
 *
 * Renders textured diamond-frame bicycles with rotating blocky knobby tires,
 * handlebars, seat, pedals, and dynamic cornering tilt roll.
 */

import * as THREE from 'three';
import { BicycleEntity } from '../sim/bicycles';
import { disposeBatchedGroup, mergeStaticGroupByMaterial } from './meshBatcher';
import { createContactShadowMaterial, getSharedContactShadowGeo } from './contactShadow';

const _up = new THREE.Vector3(0, 1, 0);
const _tmpDir = new THREE.Vector3();

export class BicycleSceneRenderer {
  readonly group = new THREE.Group();
  private readonly bikeMeshes = new Map<number, {
    root: THREE.Group;
    contactShadow: THREE.Mesh;
    frontWheel: THREE.Group;
    rearWheel: THREE.Group;
    pedalAssembly: THREE.Group;
    handlebarAssembly: THREE.Group;
    seat: THREE.Mesh;
    crateMesh?: THREE.Group;
    ownedGeos: THREE.BufferGeometry[];
  }>();
  private readonly bikeShadowMat = createContactShadowMaterial(0.42);
  private readonly mopedShadowMat = createContactShadowMaterial(0.48);
  private readonly activeIds = new Set<number>();
  private readonly boxGeoCache = new Map<string, THREE.BoxGeometry>();

  private readonly frameMat: THREE.MeshStandardMaterial;
  private readonly mopedTrimMat: THREE.MeshStandardMaterial;
  private readonly mopedPaintMat: THREE.MeshStandardMaterial;
  private readonly tireMat: THREE.MeshStandardMaterial;
  private readonly spokeMat: THREE.MeshStandardMaterial;
  private readonly seatMat: THREE.MeshStandardMaterial;
  private readonly metalMat: THREE.MeshStandardMaterial;
  private readonly crateMat: THREE.MeshStandardMaterial;
  private readonly strapMat: THREE.MeshStandardMaterial;
  private readonly headlightLensMat: THREE.MeshBasicMaterial;
  private readonly tailLensMat: THREE.MeshBasicMaterial;
  private readonly blinkerLensMat: THREE.MeshBasicMaterial;
  private readonly mirrorGlassMat: THREE.MeshStandardMaterial;
  private readonly gaugeFaceMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    this.frameMat = new THREE.MeshStandardMaterial({
      map: this.makePixelTex(16, [132, 46, 38], 14, 101),
      roughness: 0.48,
      metalness: 0.32,
    });
    this.mopedPaintMat = new THREE.MeshStandardMaterial({
      map: this.makePixelTex(16, [168, 52, 42], 12, 111),
      roughness: 0.42,
      metalness: 0.28,
    });
    this.mopedTrimMat = new THREE.MeshStandardMaterial({
      map: this.makePixelTex(16, [214, 204, 180], 10, 121),
      roughness: 0.52,
      metalness: 0.14,
    });
    this.tireMat = new THREE.MeshStandardMaterial({
      map: this.makePixelTex(16, [34, 36, 38], 10, 202),
      roughness: 0.9,
    });
    this.spokeMat = new THREE.MeshStandardMaterial({
      map: this.makePixelTex(16, [170, 176, 182], 12, 303),
      roughness: 0.36,
      metalness: 0.72,
    });
    this.seatMat = new THREE.MeshStandardMaterial({
      map: this.makePixelTex(16, [30, 28, 28], 10, 404),
      roughness: 0.82,
    });
    this.metalMat = new THREE.MeshStandardMaterial({
      map: this.makePixelTex(16, [196, 200, 204], 14, 505),
      roughness: 0.38,
      metalness: 0.68,
    });
    this.crateMat = new THREE.MeshStandardMaterial({
      map: this.makeCrateTex(),
      roughness: 0.78,
      metalness: 0.18,
    });
    this.strapMat = new THREE.MeshStandardMaterial({
      map: this.makePixelTex(16, [186, 112, 44], 10, 616),
      roughness: 0.72,
    });
    this.headlightLensMat = new THREE.MeshBasicMaterial({ color: 0xffeeb0 });
    this.tailLensMat = new THREE.MeshBasicMaterial({ color: 0xd9382c });
    this.blinkerLensMat = new THREE.MeshBasicMaterial({ color: 0xe69934 });
    this.mirrorGlassMat = new THREE.MeshStandardMaterial({
      color: 0xb7cad6,
      roughness: 0.14,
      metalness: 0.92,
    });
    this.gaugeFaceMat = new THREE.MeshBasicMaterial({
      map: this.makeSpeedoGaugeTex(),
    });
    scene.add(this.group);
  }

  private makeCrateTex(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d')!;
    // Slatted olive-drab wooden cargo crate with hard 1px border outline
    ctx.fillStyle = '#5c6b43';
    ctx.fillRect(0, 0, 16, 16);
    for (let y = 0; y < 16; y++) {
      if (y === 0 || y === 15 || y === 5 || y === 10) {
        ctx.fillStyle = '#3b452a';
        ctx.fillRect(0, y, 16, 1);
      } else {
        ctx.fillStyle = y % 2 === 0 ? '#65754a' : '#56643e';
        ctx.fillRect(1, y, 14, 1);
      }
    }
    ctx.fillStyle = '#313a23';
    ctx.fillRect(0, 0, 1, 16);
    ctx.fillRect(15, 0, 1, 16);
    // Corner bolts
    ctx.fillStyle = '#9aa38e';
    ctx.fillRect(2, 2, 1, 1);
    ctx.fillRect(13, 2, 1, 1);
    ctx.fillRect(2, 13, 1, 1);
    ctx.fillRect(13, 13, 1, 1);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestMipmapLinearFilter;
    return tex;
  }

  private makeSpeedoGaugeTex(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#1b1d1e';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#dce2d5';
    ctx.fillRect(2, 2, 12, 12);
    ctx.fillStyle = '#25292b';
    ctx.fillRect(3, 10, 10, 3);
    // Tick marks
    ctx.fillStyle = '#3b4042';
    ctx.fillRect(3, 5, 1, 2);
    ctx.fillRect(7, 3, 2, 1);
    ctx.fillRect(12, 5, 1, 2);
    // Orange speedometer needle
    ctx.fillStyle = '#e0582c';
    ctx.fillRect(8, 8, 1, 1);
    ctx.fillRect(9, 7, 1, 1);
    ctx.fillRect(10, 6, 1, 1);
    ctx.fillRect(11, 5, 1, 1);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    return tex;
  }

  private makePixelTex(
    size: number,
    baseRgb: [number, number, number],
    variance: number,
    seed: number,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    let s = seed | 0;
    const rnd = () => {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      return ((s >>> 0) % 1000) / 1000;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const d = Math.round((rnd() - 0.5) * variance * 2);
        const r = Math.max(0, Math.min(255, baseRgb[0] + d));
        const g = Math.max(0, Math.min(255, baseRgb[1] + d));
        const b = Math.max(0, Math.min(255, baseRgb[2] + d));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestMipmapLinearFilter;
    return tex;
  }

  private makeBox(
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    castShadow = true,
    _geoOut?: THREE.BufferGeometry[],
  ): THREE.Mesh {
    const key = `${w.toFixed(4)}_${h.toFixed(4)}_${d.toFixed(4)}`;
    let geo = this.boxGeoCache.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      // Match 32 texels/m (0.5m per 16px tile) so pixels never stretch or shrink
      const inv = 1 / 0.5;
      const su0 = d * inv, sv0 = h * inv;
      const su2 = w * inv, sv2 = d * inv;
      const su4 = w * inv, sv4 = h * inv;
      for (let f = 0; f < 6; f++) {
        const su = f < 2 ? su0 : f < 4 ? su2 : su4;
        const sv = f < 2 ? sv0 : f < 4 ? sv2 : sv4;
        for (let k = 0; k < 4; k++) {
          const idx = f * 4 + k;
          uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
        }
      }
      uv.needsUpdate = true;
      this.boxGeoCache.set(key, geo);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildWheel(geoOut: THREE.BufferGeometry[]): THREE.Group {
    const wheel = new THREE.Group();
    // Blocky 8-sided voxel-style knobby tire ring (no overly smooth round wheel)
    const tireGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.065, 8);
    geoOut.push(tireGeo);
    const tire = new THREE.Mesh(tireGeo, this.tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    tire.receiveShadow = true;
    wheel.add(tire);

    const hub = this.makeBox(0.085, 0.065, 0.065, this.metalMat, true, geoOut);
    wheel.add(hub);

    // Blocky spokes (crossbars)
    for (let i = 0; i < 4; i++) {
      const sp = this.makeBox(0.016, 0.58, 0.016, this.spokeMat, false, geoOut);
      sp.rotation.x = (i * Math.PI) / 4;
      wheel.add(sp);
    }
    return wheel;
  }

  /** Welds a rectangular pixel-scaled frame tube cleanly between exact 3D joints a and b */
  private connectTube(
    a: THREE.Vector3,
    b: THREE.Vector3,
    thick: number,
    mat: THREE.Material,
    castShadow = true,
    geoOut?: THREE.BufferGeometry[],
  ): THREE.Mesh {
    _tmpDir.subVectors(b, a);
    const len = _tmpDir.length();
    const mesh = this.makeBox(thick, len + thick * 0.35, thick, mat, castShadow, geoOut);
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    if (len > 1e-5) {
      mesh.quaternion.setFromUnitVectors(_up, _tmpDir.normalize());
    }
    return mesh;
  }

  private createBikeMesh(): {
    root: THREE.Group;
    frontWheel: THREE.Group;
    rearWheel: THREE.Group;
    pedalAssembly: THREE.Group;
    handlebarAssembly: THREE.Group;
    seat: THREE.Mesh;
    ownedGeos: THREE.BufferGeometry[];
  } {
    const root = new THREE.Group();
    const ownedGeos: THREE.BufferGeometry[] = [];

    // Shared exact 3D structural joint coordinates (all tubes weld cleanly with ZERO gaps!)
    const rearAxle = new THREE.Vector3(0, 0.32, -0.58);
    const rearAxleL = new THREE.Vector3(-0.055, 0.32, -0.58);
    const rearAxleR = new THREE.Vector3(0.055, 0.32, -0.58);
    const bb = new THREE.Vector3(0, 0.32, -0.10);
    const bbL = new THREE.Vector3(-0.048, 0.32, -0.10);
    const bbR = new THREE.Vector3(0.048, 0.32, -0.10);
    const seatCluster = new THREE.Vector3(0, 0.68, -0.24);
    const seatClusterL = new THREE.Vector3(-0.036, 0.66, -0.24);
    const seatClusterR = new THREE.Vector3(0.036, 0.66, -0.24);
    const seatTop = new THREE.Vector3(0, 0.80, -0.28);
    const headTop = new THREE.Vector3(0, 0.72, 0.38);
    const headBottom = new THREE.Vector3(0, 0.56, 0.43);
    const forkCrownL = new THREE.Vector3(-0.055, 0.56, 0.43);
    const forkCrownR = new THREE.Vector3(0.055, 0.56, 0.43);
    const frontAxle = new THREE.Vector3(0, 0.32, 0.54);
    const frontAxleL = new THREE.Vector3(-0.055, 0.32, 0.54);
    const frontAxleR = new THREE.Vector3(0.055, 0.32, 0.54);
    const stemTop = new THREE.Vector3(0, 0.87, 0.34);

    // Welded Diamond Main Triangle + Head Tube + Seat Post
    root.add(this.connectTube(seatCluster, headTop, 0.042, this.frameMat, true, ownedGeos)); // Top tube
    root.add(this.connectTube(bb, headBottom, 0.044, this.frameMat, true, ownedGeos)); // Down tube
    root.add(this.connectTube(bb, seatCluster, 0.042, this.frameMat, true, ownedGeos)); // Seat tube
    root.add(this.connectTube(headBottom, headTop, 0.048, this.frameMat, false, ownedGeos)); // Head tube
    root.add(this.connectTube(seatCluster, seatTop, 0.03, this.metalMat, false, ownedGeos)); // Seat post

    // Bottom bracket shell & rear triangle (dual chainstays + dual seatstays!)
    const bbShell = this.makeBox(0.11, 0.06, 0.06, this.metalMat, false, ownedGeos);
    bbShell.position.copy(bb);
    root.add(bbShell);
    root.add(this.connectTube(bbL, rearAxleL, 0.026, this.frameMat, false, ownedGeos));
    root.add(this.connectTube(bbR, rearAxleR, 0.026, this.frameMat, false, ownedGeos));
    root.add(this.connectTube(seatClusterL, rearAxleL, 0.024, this.frameMat, false, ownedGeos));
    root.add(this.connectTube(seatClusterR, rearAxleR, 0.024, this.frameMat, false, ownedGeos));

    // Fork crown + dual front fork blades welded right into the front axle!
    const forkCrown = this.makeBox(0.13, 0.042, 0.046, this.metalMat, false, ownedGeos);
    forkCrown.position.copy(headBottom);
    root.add(forkCrown);
    root.add(this.connectTube(forkCrownL, frontAxleL, 0.028, this.metalMat, false, ownedGeos));
    root.add(this.connectTube(forkCrownR, frontAxleR, 0.028, this.metalMat, false, ownedGeos));

    // Saddle / Seat seated directly atop seatTop
    const seat = this.makeBox(0.14, 0.052, 0.24, this.seatMat, false, ownedGeos);
    seat.position.set(seatTop.x, seatTop.y + 0.02, seatTop.z + 0.02);
    root.add(seat);

    // Knobby Blocky Wheels anchored cleanly on rearAxle & frontAxle
    const rearWheel = this.buildWheel(ownedGeos);
    rearWheel.position.copy(rearAxle);
    root.add(rearWheel);

    const frontWheel = this.buildWheel(ownedGeos);
    frontWheel.position.copy(frontAxle);
    root.add(frontWheel);

    // Connected Handlebar & Stem Assembly (hidden when mounted so FP viewmodel is the ONLY handlebar)
    const handlebarAssembly = new THREE.Group();
    handlebarAssembly.add(this.connectTube(headTop, stemTop, 0.032, this.metalMat, false, ownedGeos));

    const bar = this.makeBox(0.58, 0.032, 0.032, this.metalMat, false, ownedGeos);
    bar.position.copy(stemTop);
    handlebarAssembly.add(bar);

    const leftGrip = this.makeBox(0.125, 0.044, 0.044, this.seatMat, false, ownedGeos);
    leftGrip.position.set(stemTop.x - 0.24, stemTop.y, stemTop.z);
    const rightGrip = this.makeBox(0.125, 0.044, 0.044, this.seatMat, false, ownedGeos);
    rightGrip.position.set(stemTop.x + 0.24, stemTop.y, stemTop.z);
    handlebarAssembly.add(leftGrip, rightGrip);
    root.add(handlebarAssembly);

    // Pedals & Crank anchored directly onto the Bottom Bracket!
    const pedalAssembly = new THREE.Group();
    pedalAssembly.position.copy(bb);
    const chainRing = this.makeBox(0.018, 0.14, 0.14, this.metalMat, false, ownedGeos);
    chainRing.position.set(0.056, 0, 0);
    const leftCrank = this.makeBox(0.02, 0.14, 0.024, this.metalMat, false, ownedGeos);
    leftCrank.position.set(-0.072, 0.055, 0);
    const rightCrank = this.makeBox(0.02, 0.14, 0.024, this.metalMat, false, ownedGeos);
    rightCrank.position.set(0.072, -0.055, 0);
    const leftPedal = this.makeBox(0.09, 0.026, 0.07, this.seatMat, false, ownedGeos);
    leftPedal.position.set(-0.115, 0.11, 0);
    const rightPedal = this.makeBox(0.09, 0.026, 0.07, this.seatMat, false, ownedGeos);
    rightPedal.position.set(0.115, -0.11, 0);
    pedalAssembly.add(chainRing, leftCrank, rightCrank, leftPedal, rightPedal);
    root.add(pedalAssembly);

    mergeStaticGroupByMaterial(root, {
      exclude: new Set<THREE.Object3D>([frontWheel, rearWheel, pedalAssembly, handlebarAssembly, seat]),
      minShadowExtent: 0.25,
    });
    return { root, frontWheel, rearWheel, pedalAssembly, handlebarAssembly, seat, ownedGeos };
  }

  private buildMopedWheel(geoOut: THREE.BufferGeometry[]): THREE.Group {
    const wheel = new THREE.Group();
    // Chunky 8-sided voxel scooter tire built with unstretched UV-scaled boxes around a dark core
    const radius = 0.255;
    const width = 0.115;
    const segLen = 0.22;
    const tireCoreGeo = new THREE.CylinderGeometry(radius - 0.045, radius - 0.045, width - 0.015, 8);
    geoOut.push(tireCoreGeo);
    const core = new THREE.Mesh(tireCoreGeo, this.spokeMat);
    core.rotation.z = Math.PI / 2;
    wheel.add(core);

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const tread = this.makeBox(width, 0.072, segLen, this.tireMat, true, geoOut);
      tread.position.set(0, Math.cos(ang) * radius, Math.sin(ang) * radius);
      tread.rotation.x = ang;
      wheel.add(tread);
    }

    const hub = this.makeBox(width + 0.032, 0.09, 0.09, this.metalMat, false, geoOut);
    wheel.add(hub);
    for (let i = 0; i < 3; i++) {
      const sp = this.makeBox(width - 0.03, 0.39, 0.042, this.metalMat, false, geoOut);
      sp.rotation.x = (i * Math.PI) / 3;
      wheel.add(sp);
    }
    return wheel;
  }

  private createMopedMesh(): {
    root: THREE.Group;
    frontWheel: THREE.Group;
    rearWheel: THREE.Group;
    pedalAssembly: THREE.Group;
    handlebarAssembly: THREE.Group;
    seat: THREE.Mesh;
    crateMesh: THREE.Group;
    ownedGeos: THREE.BufferGeometry[];
  } {
    const root = new THREE.Group();
    const ownedGeos: THREE.BufferGeometry[] = [];

    // Chunky unstretched voxel scooter wheels
    const frontWheel = this.buildMopedWheel(ownedGeos);
    frontWheel.position.set(0, 0.29, 0.62);
    const rearWheel = this.buildMopedWheel(ownedGeos);
    rearWheel.position.set(0, 0.29, -0.64);
    root.add(frontWheel, rearWheel);

    // Front dual fork legs + fender + steering neck
    const forkL = this.connectTube(
      new THREE.Vector3(-0.085, 0.29, 0.62),
      new THREE.Vector3(-0.085, 0.64, 0.44),
      0.036,
      this.metalMat,
      true,
      ownedGeos,
    );
    const forkR = this.connectTube(
      new THREE.Vector3(0.085, 0.29, 0.62),
      new THREE.Vector3(0.085, 0.64, 0.44),
      0.036,
      this.metalMat,
      true,
      ownedGeos,
    );
    const frontFenderTop = this.makeBox(0.18, 0.06, 0.34, this.mopedPaintMat, true, ownedGeos);
    frontFenderTop.position.set(0, 0.60, 0.61);
    const frontFenderBack = this.makeBox(0.18, 0.14, 0.07, this.mopedPaintMat, false, ownedGeos);
    frontFenderBack.position.set(0, 0.51, 0.44);
    root.add(forkL, forkR, frontFenderTop, frontFenderBack);

    // Step-through chassis & cream inner leg shield fairing
    const floorboard = this.makeBox(0.38, 0.065, 0.62, this.seatMat, true, ownedGeos);
    floorboard.position.set(0, 0.30, 0.05);
    const floorEdge = this.makeBox(0.41, 0.03, 0.64, this.mopedTrimMat, false, ownedGeos);
    floorEdge.position.set(0, 0.28, 0.05);
    const keelBeam = this.makeBox(0.18, 0.09, 0.66, this.mopedPaintMat, true, ownedGeos);
    keelBeam.position.set(0, 0.23, 0.04);

    // Front apron & two-tone trim strip
    const frontApron = this.makeBox(0.40, 0.52, 0.13, this.mopedPaintMat, true, ownedGeos);
    frontApron.position.set(0, 0.56, 0.38);
    frontApron.rotation.x = -0.22;
    const frontInnerShield = this.makeBox(0.36, 0.46, 0.06, this.mopedTrimMat, false, ownedGeos);
    frontInnerShield.position.set(0, 0.56, 0.31);
    frontInnerShield.rotation.x = -0.22;
    const neckColumn = this.connectTube(
      new THREE.Vector3(0, 0.54, 0.38),
      new THREE.Vector3(0, 0.88, 0.31),
      0.07,
      this.mopedTrimMat,
      false,
      ownedGeos,
    );
    const badgePlate = this.makeBox(0.12, 0.06, 0.02, this.metalMat, false, ownedGeos);
    badgePlate.position.set(0, 0.63, 0.46);
    badgePlate.rotation.x = -0.22;
    root.add(floorboard, floorEdge, keelBeam, frontApron, frontInnerShield, neckColumn, badgePlate);

    // Rear cowling, twin shocks, vented engine cover & exhaust muffler
    const rearCenterBody = this.makeBox(0.36, 0.28, 0.68, this.mopedPaintMat, true, ownedGeos);
    rearCenterBody.position.set(0, 0.48, -0.44);
    const sidePanelL = this.makeBox(0.08, 0.24, 0.52, this.mopedTrimMat, true, ownedGeos);
    sidePanelL.position.set(-0.20, 0.46, -0.46);
    const sidePanelR = this.makeBox(0.08, 0.24, 0.52, this.mopedTrimMat, true, ownedGeos);
    sidePanelR.position.set(0.20, 0.46, -0.46);
    const rearFender = this.makeBox(0.22, 0.14, 0.16, this.mopedPaintMat, false, ownedGeos);
    rearFender.position.set(0, 0.42, -0.82);
    const tailLight = this.makeBox(0.14, 0.07, 0.04, this.tailLensMat, false, ownedGeos);
    tailLight.position.set(0, 0.54, -0.80);
    const blinkerRL = this.makeBox(0.055, 0.045, 0.04, this.blinkerLensMat, false, ownedGeos);
    blinkerRL.position.set(-0.14, 0.54, -0.79);
    const blinkerRR = this.makeBox(0.055, 0.045, 0.04, this.blinkerLensMat, false, ownedGeos);
    blinkerRR.position.set(0.14, 0.54, -0.79);
    const engine = this.makeBox(0.24, 0.18, 0.28, this.spokeMat, true, ownedGeos);
    engine.position.set(0, 0.30, -0.44);
    const shockL = this.connectTube(
      new THREE.Vector3(-0.14, 0.29, -0.62),
      new THREE.Vector3(-0.14, 0.54, -0.56),
      0.03,
      this.metalMat,
      false,
      ownedGeos,
    );
    const shockR = this.connectTube(
      new THREE.Vector3(0.14, 0.29, -0.62),
      new THREE.Vector3(0.14, 0.54, -0.56),
      0.03,
      this.metalMat,
      false,
      ownedGeos,
    );
    const exhaustPipe = this.makeBox(0.065, 0.065, 0.48, this.metalMat, false, ownedGeos);
    exhaustPipe.position.set(0.22, 0.26, -0.56);
    exhaustPipe.rotation.x = -0.06;
    const exhaustGuard = this.makeBox(0.025, 0.075, 0.24, this.seatMat, false, ownedGeos);
    exhaustGuard.position.set(0.258, 0.268, -0.52);
    exhaustGuard.rotation.x = -0.06;
    const rearRack = this.makeBox(0.32, 0.035, 0.26, this.metalMat, false, ownedGeos);
    rearRack.position.set(0, 0.67, -0.84);
    const grabRailL = this.makeBox(0.026, 0.03, 0.42, this.metalMat, false, ownedGeos);
    grabRailL.position.set(-0.17, 0.68, -0.54);
    const grabRailR = this.makeBox(0.026, 0.03, 0.42, this.metalMat, false, ownedGeos);
    grabRailR.position.set(0.17, 0.68, -0.54);
    const grabRailBack = this.makeBox(0.36, 0.03, 0.026, this.metalMat, false, ownedGeos);
    grabRailBack.position.set(0, 0.68, -0.75);
    root.add(
      rearCenterBody,
      sidePanelL,
      sidePanelR,
      rearFender,
      tailLight,
      blinkerRL,
      blinkerRR,
      engine,
      shockL,
      shockR,
      exhaustPipe,
      exhaustGuard,
      rearRack,
      grabRailL,
      grabRailR,
      grabRailBack,
    );

    // Dual-passenger quilted bench seat (seat 0 driver front, seat 1 passenger rear!)
    const seat = this.makeBox(0.31, 0.115, 0.78, this.seatMat, true, ownedGeos);
    seat.position.set(0, 0.665, -0.34);
    const seatTrim = this.makeBox(0.32, 0.024, 0.78, this.mopedTrimMat, false, ownedGeos);
    seatTrim.position.set(0, 0.612, -0.34);
    root.add(seat, seatTrim);

    // Optional cargo storage crate strapped onto the 2nd seat (toggled via b.hasCrate)
    const crateMesh = new THREE.Group();
    crateMesh.position.set(0, 0.87, -0.56);
    const crateBody = this.makeBox(0.38, 0.30, 0.38, this.crateMat, true, ownedGeos);
    const crateLid = this.makeBox(0.41, 0.05, 0.41, this.crateMat, true, ownedGeos);
    crateLid.position.set(0, 0.16, 0);
    const strapL = this.makeBox(0.045, 0.34, 0.42, this.strapMat, false, ownedGeos);
    strapL.position.set(-0.12, 0.01, 0);
    const strapR = this.makeBox(0.045, 0.34, 0.42, this.strapMat, false, ownedGeos);
    strapR.position.set(0.12, 0.01, 0);
    const latch = this.makeBox(0.07, 0.06, 0.03, this.metalMat, false, ownedGeos);
    latch.position.set(0, 0.07, -0.205);
    crateMesh.add(crateBody, crateLid, strapL, strapR, latch);
    crateMesh.visible = false;
    root.add(crateMesh);

    // Dedicated Moped Handlebar Cowl + Speedometer + Headlight + Blinkers + Mirrors
    const handlebarAssembly = new THREE.Group();
    handlebarAssembly.position.set(0, 0.90, 0.30);
    const cowl = this.makeBox(0.26, 0.12, 0.16, this.mopedPaintMat, true, ownedGeos);
    cowl.position.set(0, 0.0, 0.02);
    // Pod tilted at 0.38 rad: surface normal is (0, cos(0.38), sin(0.38)).
    // Place gaugeFace cleanly on top of pod (+0.022m along normal) so zero coplanar Z-fighting occurs.
    const gaugeTilt = 0.38;
    const gaugePod = this.makeBox(0.11, 0.028, 0.09, this.seatMat, false, ownedGeos);
    gaugePod.position.set(0, 0.068, -0.012);
    gaugePod.rotation.x = gaugeTilt;
    const gaugeFace = this.makeBox(0.086, 0.012, 0.066, this.gaugeFaceMat, false, ownedGeos);
    const dialOff = 0.022;
    gaugeFace.position.set(
      0,
      0.068 + Math.cos(gaugeTilt) * dialOff,
      -0.012 + Math.sin(gaugeTilt) * dialOff,
    );
    gaugeFace.rotation.x = gaugeTilt;
    // Inner metal bar ends inside grip collars so caps never z-fight
    const bar = this.makeBox(0.46, 0.034, 0.034, this.metalMat, false, ownedGeos);
    bar.position.set(0, -0.005, -0.02);
    const leftGrip = this.makeBox(0.135, 0.05, 0.05, this.seatMat, false, ownedGeos);
    leftGrip.position.set(-0.295, -0.005, -0.02);
    const rightGrip = this.makeBox(0.135, 0.05, 0.05, this.seatMat, false, ownedGeos);
    rightGrip.position.set(0.295, -0.005, -0.02);
    const leverL = this.makeBox(0.11, 0.014, 0.018, this.metalMat, false, ownedGeos);
    leverL.position.set(-0.25, -0.01, 0.036);
    leverL.rotation.y = 0.12;
    const leverR = this.makeBox(0.11, 0.014, 0.018, this.metalMat, false, ownedGeos);
    leverR.position.set(0.25, -0.01, 0.036);
    leverR.rotation.y = -0.12;
    // Headlight housing back face at z = 0.102 clears cowl front face (z = 0.100); lens sits outside housing
    const headlightHousing = this.makeBox(0.16, 0.115, 0.056, this.mopedTrimMat, false, ownedGeos);
    headlightHousing.position.set(0, -0.01, 0.13);
    const lens = this.makeBox(0.125, 0.086, 0.018, this.headlightLensMat, false, ownedGeos);
    lens.position.set(0, -0.01, 0.169);
    // Blinkers clear cowl left/right edges (x = ±0.13)
    const blinkerFL = this.makeBox(0.052, 0.04, 0.044, this.blinkerLensMat, false, ownedGeos);
    blinkerFL.position.set(-0.162, -0.015, 0.075);
    const blinkerFR = this.makeBox(0.052, 0.04, 0.044, this.blinkerLensMat, false, ownedGeos);
    blinkerFR.position.set(0.162, -0.015, 0.075);
    // Mirror stems start inside top bar (y = 0.01) and stop cleanly beneath mirror bottom (y = 0.1425)
    const mirrorLStem = this.makeBox(0.016, 0.132, 0.016, this.metalMat, false, ownedGeos);
    mirrorLStem.position.set(-0.23, 0.076, -0.005);
    const mirrorRStem = this.makeBox(0.016, 0.132, 0.016, this.metalMat, false, ownedGeos);
    mirrorRStem.position.set(0.23, 0.076, -0.005);
    const mirrorL = this.makeBox(0.10, 0.065, 0.024, this.seatMat, false, ownedGeos);
    mirrorL.position.set(-0.26, 0.175, -0.005);
    const mirrorR = this.makeBox(0.10, 0.065, 0.024, this.seatMat, false, ownedGeos);
    mirrorR.position.set(0.26, 0.175, -0.005);
    // Mirror glass back face at z = -0.019 clears mirror housing rear face (z = -0.017)
    const mirrorGlassL = this.makeBox(0.082, 0.048, 0.008, this.mirrorGlassMat, false, ownedGeos);
    mirrorGlassL.position.set(-0.26, 0.175, -0.023);
    const mirrorGlassR = this.makeBox(0.082, 0.048, 0.008, this.mirrorGlassMat, false, ownedGeos);
    mirrorGlassR.position.set(0.26, 0.175, -0.023);
    handlebarAssembly.add(
      cowl,
      gaugePod,
      gaugeFace,
      bar,
      leftGrip,
      rightGrip,
      leverL,
      leverR,
      headlightHousing,
      lens,
      blinkerFL,
      blinkerFR,
      mirrorLStem,
      mirrorRStem,
      mirrorL,
      mirrorR,
      mirrorGlassL,
      mirrorGlassR,
    );
    root.add(handlebarAssembly);

    // Footrest pegs (dummy pedalAssembly for interface symmetry)
    const pedalAssembly = new THREE.Group();
    const pegL = this.makeBox(0.12, 0.032, 0.044, this.seatMat, false, ownedGeos);
    pegL.position.set(-0.24, 0.31, -0.44);
    const pegR = this.makeBox(0.12, 0.032, 0.044, this.seatMat, false, ownedGeos);
    pegR.position.set(0.24, 0.31, -0.44);
    pedalAssembly.add(pegL, pegR);
    root.add(pedalAssembly);

    return { root, frontWheel, rearWheel, pedalAssembly, handlebarAssembly, seat, crateMesh, ownedGeos };
  }

  sync(bicycles: BicycleEntity[], hideHandlebarBikeId: number | null = null): void {
    this.activeIds.clear();
    for (const b of bicycles) {
      this.activeIds.add(b.id);
      const isMoped = b.kind === 'moped';
      let meshData = this.bikeMeshes.get(b.id);
      if (!meshData) {
        const built = isMoped ? this.createMopedMesh() : this.createBikeMesh();
        // Ensure all structural bike/moped meshes (except tiny spokes/lenses) cast crisp real-time shadows
        built.root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            if (m.material !== this.spokeMat && m.material !== this.headlightLensMat && m.material !== this.tailLensMat && m.material !== this.blinkerLensMat && m.material !== this.gaugeFaceMat) {
              m.castShadow = true;
            }
          }
        });
        const contactShadow = new THREE.Mesh(
          getSharedContactShadowGeo(),
          isMoped ? this.mopedShadowMat : this.bikeShadowMat,
        );
        contactShadow.scale.set(isMoped ? 0.78 : 0.56, 1, isMoped ? 2.12 : 1.88);
        contactShadow.renderOrder = -1;
        contactShadow.userData.ignoreRaycast = true;
        this.group.add(built.root);
        this.group.add(contactShadow);
        meshData = { ...built, contactShadow };
        this.bikeMeshes.set(b.id, meshData);
      }

      meshData.root.position.set(b.x, b.y, b.z);
      meshData.root.rotation.set(0, b.yaw, b.leanRoll, 'YXZ');
      // Keep contact shadow flush with ground plane independent of lean roll
      meshData.contactShadow.position.set(b.x, b.y + 0.025, b.z);
      meshData.contactShadow.rotation.set(0, b.yaw, 0);
      meshData.contactShadow.scale.set(
        (isMoped ? 0.78 : 0.56) + Math.abs(Math.sin(b.leanRoll)) * 0.28,
        1,
        isMoped ? 2.12 : 1.88,
      );

      // Hide world handlebars only for the local 1st-person driver so dedicated FP handlebars never double up!
      meshData.handlebarAssembly.visible = hideHandlebarBikeId !== b.id && (isMoped || !b.mounted);
      meshData.seat.visible = isMoped || !b.mounted;
      meshData.handlebarAssembly.rotation.y = -(b.steerInput ?? 0) * 0.28;
      if (meshData.crateMesh) {
        meshData.crateMesh.visible = Boolean(b.hasCrate);
      }

      meshData.frontWheel.rotation.x = b.spokePhase;
      meshData.rearWheel.rotation.x = b.spokePhase;
      if (!isMoped) {
        meshData.pedalAssembly.rotation.x = b.pedalPhase;
      }
    }

    // Cleanup despawned bikes
    for (const [id, m] of this.bikeMeshes.entries()) {
      if (!this.activeIds.has(id)) {
        this.group.remove(m.root);
        this.group.remove(m.contactShadow);
        disposeBatchedGroup(m.root);
        for (const g of m.ownedGeos) g.dispose();
        m.ownedGeos.length = 0;
        this.bikeMeshes.delete(id);
      }
    }
  }

  dispose(): void {
    for (const m of this.bikeMeshes.values()) {
      this.group.remove(m.root);
      this.group.remove(m.contactShadow);
      disposeBatchedGroup(m.root);
      for (const g of m.ownedGeos) g.dispose();
      m.ownedGeos.length = 0;
    }
    this.bikeMeshes.clear();
    this.activeIds.clear();
    for (const g of this.boxGeoCache.values()) g.dispose();
    this.boxGeoCache.clear();
    const sharedMats = [
      this.frameMat,
      this.mopedPaintMat,
      this.mopedTrimMat,
      this.tireMat,
      this.spokeMat,
      this.seatMat,
      this.metalMat,
      this.crateMat,
      this.strapMat,
      this.headlightLensMat,
      this.tailLensMat,
      this.blinkerLensMat,
      this.mirrorGlassMat,
      this.gaugeFaceMat,
      this.bikeShadowMat,
      this.mopedShadowMat,
    ];
    for (const mat of sharedMats) {
      if ('map' in mat && mat.map) mat.map.dispose();
      mat.dispose();
    }
    this.group.parent?.remove(this.group);
  }
}