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
 * Archetype 1: Single Monolith Ruin
 * Standalone weathered obelisk & mossy shrine plaza with carved stone ribs
 * and a recessed lantern alcove.
 */
export const SINGLE_MONOLITH_RUIN: StructureDef = {
  id: 'single_monolith_ruin',
  name: 'Weathered Monolith Ruin',
  archetype: 'single_monolith_ruin',
  weight: 22,
  minSpacingM: 128,
  maxSlopeY: 14,
  allowWater: false,
  requireWater: false,
  maxDepth: 1,
  maxPieces: 1,
  maxRadiusM: 20,
  rootYOffset: 0,
  allowedBiomes: [BiomeId.Plains, BiomeId.Forest, BiomeId.Desert, BiomeId.Mountain, BiomeId.Snow],
  startPieceId: 'monolith_core',
  pools: [],
  pieces: [
    {
      id: 'monolith_core',
      sizeX: 11,
      sizeY: 22,
      sizeZ: 11,
      weight: 100,
      maxPerStructure: 1,
      minDepth: 0,
      maxDepth: 0,
      allowRotate: true,
      allowFlipX: true,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardBox,
      foundationBlockId: BlockId.MossyCobble,
      sockets: [],
      spawns: [
        { kind: 'loot_cache', x: 5, y: 2, z: 3, tag: 'ruin_altar' },
      ],
      build: () => {
        const b = new SparsePieceBuilder(11, 22, 11);
        // Stepped plaza base
        b.fillBox(0, 0, 0, 10, 0, 10, BlockId.MossyCobble);
        b.fillBox(1, 1, 1, 9, 1, 9, BlockId.CarvedStone);
        // Broken corner pillars
        b.fillBox(1, 2, 1, 1, 5, 1, BlockId.StoneBrick);
        b.fillBox(9, 2, 1, 9, 4, 1, BlockId.StoneBrick);
        b.fillBox(1, 2, 9, 1, 6, 9, BlockId.StoneBrick);
        b.fillBox(9, 2, 9, 9, 3, 9, BlockId.StoneBrick);
        // Central tapered obelisk
        b.fillBox(4, 2, 4, 6, 12, 6, BlockId.Basalt);
        b.fillBox(4, 13, 4, 6, 17, 6, BlockId.Obsidian);
        // Carved crown & emissive lantern core
        b.set(5, 18, 5, BlockId.Obsidian);
        b.set(5, 19, 5, BlockId.BeaconCrystal);
        b.set(5, 20, 5, BlockId.GoldTrim);
        b.set(5, 21, 5, BlockId.GoldTrim);
        // Recessed glyph lanterns on four sides
        b.set(5, 7, 4, BlockId.Lantern);
        b.set(5, 7, 6, BlockId.Lantern);
        b.set(4, 10, 5, BlockId.Lantern);
        b.set(6, 10, 5, BlockId.Lantern);
        // Decorative stairs leading up
        b.set(5, 1, 0, BlockId.StairStone, WriteMode.ReplaceAll, FaceDir.PosZ);
        b.set(5, 1, 10, BlockId.StairStone, WriteMode.ReplaceAll, FaceDir.NegZ);
        return b.build();
      },
    },
  ],
};
