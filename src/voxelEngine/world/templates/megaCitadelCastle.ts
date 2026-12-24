import {
  BlockId,
  FaceDir,
  TerrainAdaptation,
  WriteMode,
  type StructureDef,
} from '../../world-contract.ts';
import { SparsePieceBuilder } from '../structureSchema.ts';
import { BiomeId } from '../terrainGen.ts';

/**
 * Archetype 5: Mega Citadel / Castle (> 4x4 chunks = > 128m footprint potential)
 * Central grand keep surrounded by battlement curtain walls, corner bastions,
 * and glowing gatehouse towers spanning multiple chunks cleanly.
 */
export const MEGA_CITADEL_CASTLE: StructureDef = {
  id: 'mega_citadel_or_castle',
  name: 'Highwatch Citadel',
  archetype: 'mega_citadel_or_castle',
  weight: 8,
  minSpacingM: 256,
  maxSlopeY: 22,
  allowWater: false,
  requireWater: false,
  maxDepth: 2,
  maxPieces: 12,
  maxRadiusM: 128,
  rootYOffset: 0,
  allowedBiomes: [BiomeId.Plains, BiomeId.Mountain, BiomeId.Snow, BiomeId.Forest],
  startPieceId: 'citadel_keep',
  pools: [
    {
      id: 'wall_pool',
      pieceIds: ['curtain_wall', 'bastion_tower', 'gatehouse'],
      terminatorPieceId: 'wall_cap',
    },
    {
      id: 'bastion_pool',
      pieceIds: ['bastion_tower', 'gatehouse'],
      terminatorPieceId: 'wall_cap',
    },
  ],
  pieces: [
    {
      id: 'citadel_keep',
      sizeX: 36,
      sizeY: 42,
      sizeZ: 36,
      weight: 100,
      maxPerStructure: 1,
      minDepth: 0,
      maxDepth: 0,
      allowRotate: false,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardBox,
      foundationBlockId: BlockId.StoneBrick,
      sockets: [
        { id: 'n', tag: 'wall', x: 18, y: 0, z: 0, face: FaceDir.NegZ, poolId: 'wall_pool', required: true },
        { id: 's', tag: 'wall', x: 18, y: 0, z: 35, face: FaceDir.PosZ, poolId: 'wall_pool', required: true },
        { id: 'e', tag: 'wall', x: 35, y: 0, z: 18, face: FaceDir.PosX, poolId: 'wall_pool', required: true },
        { id: 'w', tag: 'wall', x: 0, y: 0, z: 18, face: FaceDir.NegX, poolId: 'wall_pool', required: true },
      ],
      spawns: [
        { kind: 'loot_cache', x: 18, y: 2, z: 18, tag: 'citadel_vault' },
        { kind: 'boss_altar', x: 18, y: 22, z: 18, tag: 'keep_throne' },
      ],
      build: () => {
        const b = new SparsePieceBuilder(36, 42, 36);
        // Massive foundation courtyard
        b.fillBox(0, 0, 0, 35, 1, 35, BlockId.StoneBrick);
        // Outer keep walls (hollow multi-floor interior)
        b.hollowBox(6, 2, 6, 29, 26, 29, BlockId.StoneBrick, WriteMode.CarveAir);
        // Floor slabs
        b.fillBox(7, 10, 7, 28, 10, 28, BlockId.TimberPlanks);
        b.fillBox(7, 18, 7, 28, 18, 28, BlockId.StoneBrick);
        // Grand corner turrets
        for (const [tx, tz] of [[4, 4], [27, 4], [4, 27], [27, 27]]) {
          b.fillBox(tx!, 2, tz!, tx! + 4, 34, tz! + 4, BlockId.CarvedStone);
          b.fillBox(tx! - 1, 34, tz! - 1, tx! + 5, 34, tz! + 5, BlockId.Slate);
          b.fillBox(tx!, 35, tz!, tx! + 4, 38, tz! + 4, BlockId.CopperRoof);
          b.fillBox(tx! + 1, 39, tz! + 1, tx! + 3, 41, tz! + 3, BlockId.CopperRoof);
          b.set(tx! + 2, 36, tz! + 2, BlockId.BeaconCrystal);
        }
        // Central arched windows & banners
        for (let i = 11; i <= 24; i += 4) {
          b.fillBox(i, 12, 6, i + 1, 15, 6, BlockId.Glass);
          b.fillBox(i, 12, 29, i + 1, 15, 29, BlockId.Glass);
          b.fillBox(6, 12, i, 6, 15, i + 1, BlockId.Glass);
          b.fillBox(29, 12, i, 29, 15, i + 1, BlockId.Glass);
          b.fillBox(i, 20, 5, i, 24, 5, BlockId.Banner);
          b.fillBox(i, 20, 30, i, 24, 30, BlockId.Banner);
        }
        // Battlement crown
        for (let i = 6; i <= 29; i += 2) {
          b.set(i, 27, 6, BlockId.CarvedStone);
          b.set(i, 27, 29, BlockId.CarvedStone);
          b.set(6, 27, i, BlockId.CarvedStone);
          b.set(29, 27, i, BlockId.CarvedStone);
        }
        // Central high lantern skylight
        b.fillBox(15, 26, 15, 20, 26, 20, BlockId.Glass);
        b.fillBox(17, 27, 17, 18, 30, 18, BlockId.Lantern);
        return b.build();
      },
    },
    {
      id: 'curtain_wall',
      sizeX: 7,
      sizeY: 16,
      sizeZ: 34,
      weight: 50,
      maxPerStructure: 4,
      minDepth: 1,
      maxDepth: 1,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardBox,
      foundationBlockId: BlockId.StoneBrick,
      sockets: [
        { id: 'in', tag: 'wall', x: 3, y: 0, z: 0, face: FaceDir.NegZ, poolId: 'wall_pool', required: true },
        { id: 'out', tag: 'wall', x: 3, y: 0, z: 33, face: FaceDir.PosZ, poolId: 'bastion_pool', required: true },
      ],
      build: () => {
        const b = new SparsePieceBuilder(7, 16, 34);
        b.fillBox(1, 0, 0, 5, 12, 33, BlockId.StoneBrick);
        b.fillBox(0, 12, 0, 6, 12, 33, BlockId.CarvedStone);
        for (let z = 0; z < 34; z += 2) {
          b.set(0, 13, z, BlockId.CarvedStone);
          b.set(6, 13, z, BlockId.CarvedStone);
        }
        b.set(0, 14, 16, BlockId.Lantern);
        b.set(6, 14, 16, BlockId.Lantern);
        return b.build();
      },
    },
    {
      id: 'bastion_tower',
      sizeX: 13,
      sizeY: 26,
      sizeZ: 13,
      weight: 40,
      maxPerStructure: 4,
      minDepth: 1,
      maxDepth: 2,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardBox,
      foundationBlockId: BlockId.StoneBrick,
      sockets: [
        { id: 'in', tag: 'wall', x: 6, y: 0, z: 0, face: FaceDir.NegZ, poolId: 'wall_pool', required: true },
      ],
      build: () => {
        const b = new SparsePieceBuilder(13, 26, 13);
        b.hollowBox(1, 0, 1, 11, 20, 11, BlockId.StoneBrick, WriteMode.CarveAir);
        b.fillBox(0, 20, 0, 12, 20, 12, BlockId.CarvedStone);
        b.fillBox(1, 21, 1, 11, 23, 11, BlockId.CopperRoof);
        b.fillBox(3, 24, 3, 9, 25, 9, BlockId.CopperRoof);
        b.set(6, 22, 6, BlockId.BeaconCrystal);
        b.set(6, 14, 1, BlockId.Glass);
        b.set(6, 14, 11, BlockId.Glass);
        return b.build();
      },
    },
    {
      id: 'gatehouse',
      sizeX: 15,
      sizeY: 24,
      sizeZ: 12,
      weight: 30,
      maxPerStructure: 2,
      minDepth: 1,
      maxDepth: 2,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardBox,
      foundationBlockId: BlockId.StoneBrick,
      sockets: [
        { id: 'in', tag: 'wall', x: 7, y: 0, z: 0, face: FaceDir.NegZ, poolId: 'wall_pool', required: true },
      ],
      build: () => {
        const b = new SparsePieceBuilder(15, 24, 12);
        b.fillBox(0, 0, 0, 14, 18, 11, BlockId.StoneBrick);
        // Vaulted gate passage
        b.fillBox(5, 0, 0, 9, 7, 11, 0, WriteMode.CarveAir);
        b.fillBox(5, 7, 1, 9, 7, 1, BlockId.IronBars);
        b.fillBox(0, 19, 0, 4, 23, 4, BlockId.CarvedStone);
        b.fillBox(10, 19, 0, 14, 23, 4, BlockId.CarvedStone);
        b.set(2, 23, 2, BlockId.Lantern);
        b.set(12, 23, 2, BlockId.Lantern);
        return b.build();
      },
    },
    {
      id: 'wall_cap',
      sizeX: 7,
      sizeY: 14,
      sizeZ: 2,
      weight: 100,
      maxPerStructure: 16,
      minDepth: 0,
      maxDepth: 8,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardBox,
      foundationBlockId: BlockId.StoneBrick,
      isTerminator: true,
      sockets: [
        { id: 'in', tag: 'wall', x: 3, y: 0, z: 0, face: FaceDir.NegZ, poolId: 'wall_pool', required: false },
      ],
      build: () => {
        const b = new SparsePieceBuilder(7, 14, 2);
        b.fillBox(0, 0, 0, 6, 12, 1, BlockId.CarvedStone);
        b.set(3, 13, 0, BlockId.Lantern);
        return b.build();
      },
    },
  ],
};
