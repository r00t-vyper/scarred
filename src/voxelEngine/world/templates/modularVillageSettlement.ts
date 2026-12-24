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
 * Archetype 2: Modular Village Settlement
 * Town well square expanding via jigsaw streets into cottages, smithy,
 * and market stalls, with road-end terminator posts sealing every branch.
 */
export const MODULAR_VILLAGE_SETTLEMENT: StructureDef = {
  id: 'modular_village_settlement',
  name: 'Frontier Village Settlement',
  archetype: 'modular_village_settlement',
  weight: 24,
  minSpacingM: 192,
  maxSlopeY: 12,
  allowWater: false,
  requireWater: false,
  maxDepth: 3,
  maxPieces: 18,
  maxRadiusM: 64,
  rootYOffset: 0,
  allowedBiomes: [BiomeId.Plains, BiomeId.Forest, BiomeId.Desert, BiomeId.Snow],
  startPieceId: 'village_square',
  pools: [
    {
      id: 'road_pool',
      pieceIds: ['road_segment', 'cottage_small', 'cottage_loft', 'market_stall'],
      terminatorPieceId: 'road_cap',
    },
    {
      id: 'house_pool',
      pieceIds: ['cottage_small', 'cottage_loft', 'market_stall'],
      terminatorPieceId: 'road_cap',
    },
  ],
  pieces: [
    {
      id: 'village_square',
      sizeX: 11,
      sizeY: 9,
      sizeZ: 11,
      weight: 100,
      maxPerStructure: 1,
      minDepth: 0,
      maxDepth: 0,
      allowRotate: false,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardBox,
      foundationBlockId: BlockId.Cobble,
      sockets: [
        { id: 'n', tag: 'road', x: 5, y: 0, z: 0, face: FaceDir.NegZ, poolId: 'road_pool', required: true },
        { id: 's', tag: 'road', x: 5, y: 0, z: 10, face: FaceDir.PosZ, poolId: 'road_pool', required: true },
        { id: 'e', tag: 'road', x: 10, y: 0, z: 5, face: FaceDir.PosX, poolId: 'road_pool', required: true },
        { id: 'w', tag: 'road', x: 0, y: 0, z: 5, face: FaceDir.NegX, poolId: 'road_pool', required: true },
      ],
      spawns: [{ kind: 'npc', x: 2, y: 1, z: 2, tag: 'villager_elder' }],
      build: () => {
        const b = new SparsePieceBuilder(11, 9, 11);
        b.fillBox(0, 0, 0, 10, 0, 10, BlockId.Cobble);
        b.fillBox(1, 0, 1, 9, 0, 9, BlockId.StoneBrick);
        // Central well
        b.fillBox(4, 1, 4, 6, 1, 6, BlockId.Cobble);
        b.set(5, 1, 5, BlockId.Water);
        b.fillBox(4, 2, 4, 4, 4, 4, BlockId.TimberLog);
        b.fillBox(6, 2, 4, 6, 4, 4, BlockId.TimberLog);
        b.fillBox(4, 2, 6, 4, 4, 6, BlockId.TimberLog);
        b.fillBox(6, 2, 6, 6, 4, 6, BlockId.TimberLog);
        b.fillBox(3, 5, 3, 7, 5, 7, BlockId.RoofShingle);
        b.fillBox(4, 6, 4, 6, 6, 6, BlockId.RoofShingle);
        b.set(5, 4, 5, BlockId.Lantern);
        // Corner lamp posts
        b.fillBox(1, 1, 1, 1, 3, 1, BlockId.TimberLog);
        b.set(1, 4, 1, BlockId.Lantern);
        b.fillBox(9, 1, 9, 9, 3, 9, BlockId.TimberLog);
        b.set(9, 4, 9, BlockId.Lantern);
        return b.build();
      },
    },
    {
      id: 'road_segment',
      sizeX: 5,
      sizeY: 6,
      sizeZ: 12,
      weight: 45,
      maxPerStructure: 8,
      minDepth: 1,
      maxDepth: 2,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardBox,
      foundationBlockId: BlockId.Cobble,
      sockets: [
        { id: 'back', tag: 'road', x: 2, y: 0, z: 0, face: FaceDir.NegZ, poolId: 'road_pool', required: true },
        { id: 'front', tag: 'road', x: 2, y: 0, z: 11, face: FaceDir.PosZ, poolId: 'road_pool', required: true },
        { id: 'left', tag: 'lot', x: 0, y: 0, z: 6, face: FaceDir.NegX, poolId: 'house_pool', required: true },
        { id: 'right', tag: 'lot', x: 4, y: 0, z: 6, face: FaceDir.PosX, poolId: 'house_pool', required: true },
      ],
      build: () => {
        const b = new SparsePieceBuilder(5, 6, 12);
        b.fillBox(0, 0, 0, 4, 0, 11, BlockId.Cobble);
        b.fillBox(1, 0, 0, 3, 0, 11, BlockId.Gravel);
        b.fillBox(0, 1, 5, 0, 3, 5, BlockId.TimberLog);
        b.set(0, 4, 5, BlockId.Lantern);
        return b.build();
      },
    },
    {
      id: 'cottage_small',
      sizeX: 9,
      sizeY: 9,
      sizeZ: 9,
      weight: 35,
      maxPerStructure: 6,
      minDepth: 1,
      maxDepth: 3,
      allowRotate: true,
      allowFlipX: true,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardBox,
      foundationBlockId: BlockId.Cobble,
      sockets: [
        { id: 'door', tag: 'road', x: 4, y: 0, z: 0, face: FaceDir.NegZ, poolId: 'road_pool', required: false },
      ],
      spawns: [
        { kind: 'loot_cache', x: 6, y: 1, z: 6, tag: 'cottage_chest' },
        { kind: 'npc', x: 4, y: 1, z: 4, tag: 'resident' },
      ],
      build: () => {
        const b = new SparsePieceBuilder(9, 9, 9);
        b.fillBox(0, 0, 0, 8, 0, 8, BlockId.TimberPlanks);
        b.hollowBox(1, 1, 1, 7, 4, 7, BlockId.TimberPlanks, WriteMode.CarveAir);
        // Corner timber posts
        for (const [cx, cz] of [[1, 1], [7, 1], [1, 7], [7, 7]]) {
          b.fillBox(cx!, 0, cz!, cx!, 5, cz!, BlockId.TimberLog);
        }
        // Door & windows
        b.set(4, 1, 1, BlockId.DoorWood, WriteMode.ReplaceAll, FaceDir.NegZ);
        b.set(4, 2, 1, 0, WriteMode.CarveAir);
        b.set(2, 2, 1, BlockId.Glass);
        b.set(6, 2, 1, BlockId.Glass);
        b.set(1, 2, 4, BlockId.Glass);
        b.set(7, 2, 4, BlockId.Glass);
        // Interior light
        b.set(4, 3, 4, BlockId.Lantern);
        b.set(6, 1, 6, BlockId.Crate);
        // Pitched gable roof
        for (let r = 0; r <= 3; r++) {
          b.fillBox(r, 5 + r, 0, r, 5 + r, 8, BlockId.RoofShingle);
          b.fillBox(8 - r, 5 + r, 0, 8 - r, 5 + r, 8, BlockId.RoofShingle);
        }
        b.fillBox(4, 8, 0, 4, 8, 8, BlockId.TimberLog);
        return b.build();
      },
    },
    {
      id: 'cottage_loft',
      sizeX: 11,
      sizeY: 13,
      sizeZ: 10,
      weight: 22,
      maxPerStructure: 3,
      minDepth: 1,
      maxDepth: 3,
      allowRotate: true,
      allowFlipX: true,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardBox,
      foundationBlockId: BlockId.StoneBrick,
      sockets: [
        { id: 'door', tag: 'road', x: 5, y: 0, z: 0, face: FaceDir.NegZ, poolId: 'road_pool', required: false },
      ],
      spawns: [{ kind: 'npc', x: 5, y: 1, z: 5, tag: 'innkeeper' }],
      build: () => {
        const b = new SparsePieceBuilder(11, 13, 10);
        b.fillBox(0, 0, 0, 10, 0, 9, BlockId.StoneBrick);
        b.hollowBox(1, 1, 1, 9, 4, 8, BlockId.Cobble, WriteMode.CarveAir);
        b.hollowBox(1, 5, 1, 9, 8, 8, BlockId.TimberPlanks, WriteMode.CarveAir);
        b.fillBox(1, 4, 1, 9, 4, 8, BlockId.TimberPlanks);
        b.set(5, 1, 1, BlockId.DoorWood, WriteMode.ReplaceAll, FaceDir.NegZ);
        b.set(5, 2, 1, 0, WriteMode.CarveAir);
        b.set(3, 2, 1, BlockId.Glass);
        b.set(7, 2, 1, BlockId.Glass);
        b.set(3, 6, 1, BlockId.Glass);
        b.set(7, 6, 1, BlockId.Glass);
        b.set(5, 7, 4, BlockId.Lantern);
        b.set(5, 3, 4, BlockId.Lantern);
        // Clay tile roof
        for (let r = 0; r <= 4; r++) {
          b.fillBox(r, 9 + r, 0, r, 9 + r, 9, BlockId.ClayTile);
          b.fillBox(10 - r, 9 + r, 0, 10 - r, 9 + r, 9, BlockId.ClayTile);
        }
        return b.build();
      },
    },
    {
      id: 'market_stall',
      sizeX: 7,
      sizeY: 6,
      sizeZ: 7,
      weight: 28,
      maxPerStructure: 5,
      minDepth: 1,
      maxDepth: 3,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardThin,
      foundationBlockId: BlockId.Cobble,
      sockets: [
        { id: 'front', tag: 'road', x: 3, y: 0, z: 0, face: FaceDir.NegZ, poolId: 'road_pool', required: false },
      ],
      spawns: [{ kind: 'npc', x: 3, y: 1, z: 3, tag: 'trader' }],
      build: () => {
        const b = new SparsePieceBuilder(7, 6, 7);
        b.fillBox(0, 0, 0, 6, 0, 6, BlockId.Cobble);
        b.fillBox(1, 1, 1, 1, 4, 1, BlockId.TimberLog);
        b.fillBox(5, 1, 1, 5, 4, 1, BlockId.TimberLog);
        b.fillBox(1, 1, 5, 1, 4, 5, BlockId.TimberLog);
        b.fillBox(5, 1, 5, 5, 4, 5, BlockId.TimberLog);
        b.fillBox(1, 4, 1, 5, 4, 5, BlockId.Banner);
        b.fillBox(2, 1, 4, 4, 1, 4, BlockId.Crate);
        b.set(3, 3, 2, BlockId.Lantern);
        return b.build();
      },
    },
    {
      id: 'road_cap',
      sizeX: 5,
      sizeY: 4,
      sizeZ: 2,
      weight: 100,
      maxPerStructure: 32,
      minDepth: 0,
      maxDepth: 10,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardThin,
      foundationBlockId: BlockId.Cobble,
      isTerminator: true,
      sockets: [
        { id: 'conn', tag: 'road', x: 2, y: 0, z: 0, face: FaceDir.NegZ, poolId: 'road_pool', required: false },
      ],
      build: () => {
        const b = new SparsePieceBuilder(5, 4, 2);
        b.fillBox(0, 0, 0, 4, 0, 1, BlockId.Cobble);
        b.fillBox(0, 1, 1, 0, 2, 1, BlockId.TimberLog);
        b.fillBox(4, 1, 1, 4, 2, 1, BlockId.TimberLog);
        b.set(2, 1, 1, BlockId.Lantern);
        return b.build();
      },
    },
  ],
};
