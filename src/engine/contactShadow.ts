/**
 * Shared soft radial contact-shadow disc resources for grounded 3D characters,
 * NPCs, raiders, first-person legs, and viewmodel hand/weapon ambient occlusion.
 */

import * as THREE from 'three';

let sharedTex: THREE.CanvasTexture | null = null;
let sharedPlaneGeo: THREE.PlaneGeometry | null = null;

export function getSharedContactShadowTexture(): THREE.CanvasTexture {
  if (sharedTex) return sharedTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, size * 0.04, half, half, half);
    grad.addColorStop(0.0, 'rgba(6, 7, 9, 0.88)');
    grad.addColorStop(0.32, 'rgba(6, 7, 9, 0.56)');
    grad.addColorStop(0.68, 'rgba(6, 7, 9, 0.18)');
    grad.addColorStop(1.0, 'rgba(6, 7, 9, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedTex = tex;
  return tex;
}

export function getSharedContactShadowGeo(): THREE.PlaneGeometry {
  if (sharedPlaneGeo) return sharedPlaneGeo;
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI * 0.5);
  sharedPlaneGeo = geo;
  return geo;
}

export function createContactShadowMaterial(opacity = 0.42): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: getSharedContactShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
}

export function createContactShadowMesh(
  diameter: number,
  opacity = 0.42,
): THREE.Mesh {
  const mat = createContactShadowMaterial(opacity);
  const mesh = new THREE.Mesh(getSharedContactShadowGeo(), mat);
  mesh.scale.set(diameter, 1, diameter);
  mesh.position.set(0, 0.016, 0);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 1;
  mesh.userData.ignoreRaycast = true;
  return mesh;
}
