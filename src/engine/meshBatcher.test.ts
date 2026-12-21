import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { disposeBatchedGroup, mergeStaticGroupByMaterial } from './meshBatcher';

test('mergeStaticGroupByMaterial collapses same-material meshes and preserves excluded objects', () => {
  const root = new THREE.Group();
  const matWood = new THREE.MeshStandardMaterial({ color: 0x8b623c });
  const matSteel = new THREE.MeshStandardMaterial({ color: 0x555c63 });
  const matGlow = new THREE.MeshStandardMaterial({ color: 0xff9933 });

  const boxBig = new THREE.BoxGeometry(0.8, 0.8, 0.8);
  const boxSmall = new THREE.BoxGeometry(0.08, 0.08, 0.08);

  const m1 = new THREE.Mesh(boxBig, matWood);
  m1.castShadow = true;
  m1.receiveShadow = true;
  const m2 = new THREE.Mesh(boxBig, matWood);
  m2.position.set(1, 0, 0);
  m2.castShadow = true;
  m2.receiveShadow = true;
  const m3 = new THREE.Mesh(boxSmall, matSteel);
  m3.castShadow = true;
  const m4 = new THREE.Mesh(boxSmall, matSteel);
  m4.position.set(0.2, 0, 0);
  m4.castShadow = true;
  const excluded = new THREE.Mesh(boxSmall, matGlow);
  excluded.castShadow = false;

  root.add(m1, m2, m3, m4, excluded);

  const saved = mergeStaticGroupByMaterial(root, {
    exclude: new Set([excluded]),
    minShadowExtent: 0.28,
  });

  assert.equal(saved, 2, 'should save 1 call per merged pair (wood + steel)');
  assert.equal(root.children.length, 3, 'root should contain 1 wood batch, 1 steel batch, 1 excluded glow mesh');

  const woodBatch = root.children.find((c) => c instanceof THREE.Mesh && c.material === matWood) as THREE.Mesh;
  const steelBatch = root.children.find((c) => c instanceof THREE.Mesh && c.material === matSteel) as THREE.Mesh;
  assert.ok(woodBatch && woodBatch.castShadow === true, 'large wood batch keeps castShadow');
  assert.ok(steelBatch && steelBatch.castShadow === false, 'tiny steel batch drops castShadow below threshold');
  assert.ok(root.children.includes(excluded), 'excluded mesh must remain intact');

  const woodVerts = woodBatch.geometry.attributes.position.count;
  assert.equal(woodVerts, 72, 'two non-indexed boxes should have 72 vertices');

  disposeBatchedGroup(root);
  boxBig.dispose();
  boxSmall.dispose();
  matWood.dispose();
  matSteel.dispose();
  matGlow.dispose();
});

test('mergeStaticGroupByMaterial handles mixed indexed/non-indexed geometries cleanly', () => {
  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x777777 });
  const indexed = new THREE.BoxGeometry(0.5, 0.5, 0.5);
  const nonIndexed = new THREE.BoxGeometry(0.5, 0.5, 0.5).toNonIndexed();
  const nested = new THREE.Group();
  nested.position.set(2, 1, 0);
  const m1 = new THREE.Mesh(indexed, mat);
  const m2 = new THREE.Mesh(nonIndexed, mat);
  nested.add(m2);
  root.add(m1, nested);

  const saved = mergeStaticGroupByMaterial(root);
  assert.equal(saved, 1);
  assert.equal(root.children.length, 1);
  const batch = root.children[0] as THREE.Mesh;
  assert.equal(batch.geometry.attributes.position.count, 72);

  disposeBatchedGroup(root);
  indexed.dispose();
  nonIndexed.dispose();
  mat.dispose();
});
