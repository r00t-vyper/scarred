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
 * Archetype 6: Vertical Spire / Sanctum
 * Ultra-tall slim marble & gold spire with thin overhanging roofs and a bright
 * emissive BeaconCrystal pinnacle specifically designed to verify LOD silhouette
 * and emissive retention across LOD0..LOD5.
 */
export const VERTICAL_SPIRE_SANCTUM: StructureDef = {
  id: 'vertical_spire_or_sanctum',
  name: 'Astral Spire Sanctum',
  archetype: 'vertical_spire_or_sanctum',
  weight: 14,
  minSpacingM: 192,
  maxSlopeY: 28,
  allowWater: true,
  requireWater: false,
  maxDepth: 2,
  maxPieces: 4,
  maxRadiusM: 28,
  rootYOffset: 0,
  allowedBiomes: [BiomeId.Plains, BiomeId.Forest, BiomeId.Mountain, BiomeId.Snow, BiomeId.Desert, BiomeId.Coast],
  startPieceId: 'spire_base',
  pools: [
    {
      id: 'tier_pool',
      pieceIds: ['spire_tier'],
      terminatorPieceId: 'spire_crown',
    },
  ],
  pieces: [
    {
      id: 'spire_base',
      sizeX: 13,
      sizeY: 24,
      sizeZ: 13,
      weight: 100,
      maxPerStructure: 1,
      minDepth: 0,
      maxDepth: 0,
      allowRotate: false,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardBox,
      foundationBlockId: BlockId.Marble,
      sockets: [
        { id: 'top', tag: 'tier', x: 6, y: 23, z: 6, face: FaceDir.PosY, poolId: 'tier_pool', required: true },
      ],
      spawns: [{ kind: 'loot_cache', x: 6, y: 2, z: 6, tag: 'sanctum_reliquary' }],
      build: () => {
        const b = new SparsePieceBuilder(13, 24, 13);
        b.fillBox(0, 0, 0, 12, 1, 12, BlockId.Marble);
        b.hollowBox(3, 2, 3, 9, 22, 9, BlockId.Marble, WriteMode.CarveAir);
        // Thin overhanging sanctum eaves
        b.fillBox(1, 11, 1, 11, 11, 11, BlockId.CopperRoof);
        b.fillBox(2, 23, 2, 10, 23, 10, BlockId.GoldTrim);
        // Vertical glowing window slits
        b.fillBox(6, 5, 3, 6, 19, 3, BlockId.Glass);
        b.fillBox(6, 5, 9, 6, 19, 9, BlockId.Glass);
        b.fillBox(3, 5, 6, 3, 19, 6, BlockId.Glass);
        b.fillBox(9, 5, 6, 9, 19, 6, BlockId.Glass);
        b.set(6, 10, 6, BlockId.Lantern);
        b.set(6, 18, 6, BlockId.Lantern);
        return b.build();
      },
    },
    {
      id: 'spire_tier',
      sizeX: 11,
      sizeY: 24,
      sizeZ: 11,
      weight: 100,
      maxPerStructure: 2,
      minDepth: 1,
      maxDepth: 2,
      allowRotate: false,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.None,
      foundationBlockId: BlockId.Marble,
      sockets: [
        { id: 'bot', tag: 'tier', x: 5, y: 0, z: 5, face: FaceDir.NegY, poolId: 'tier_pool', required: false },
        { id: 'top', tag: 'tier', x: 5, y: 23, z: 5, face: FaceDir.PosY, poolId: 'tier_pool', required: true },
      ],
      build: () => {
        const b = new SparsePieceBuilder(11, 24, 11);
        b.hollowBox(3, 0, 3, 7, 23, 7, BlockId.Marble, WriteMode.CarveAir);
        // Thin overhanging gold/copper cornice
        b.fillBox(1, 11, 1, 9, 11, 9, BlockId.CopperRoof);
        b.fillBox(2, 23, 2, 8, 23, 8, BlockId.GoldTrim);
        b.fillBox(5, 3, 3, 5, 20, 3, BlockId.Lantern);
        b.fillBox(5, 3, 7, 5, 20, 7, BlockId.Lantern);
        return b.build();
      },
    },
    {
      id: 'spire_crown',
      sizeX: 9,
      sizeY: 20,
      sizeZ: 9,
      weight: 100,
      maxPerStructure: 1,
      minDepth: 0,
      maxDepth: 8,
      allowRotate: false,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.None,
      foundationBlockId: BlockId.GoldTrim,
      isTerminator: true,
      sockets: [
        { id: 'bot', tag: 'tier', x: 4, y: 0, z: 4, face: FaceDir.NegY, poolId: 'tier_pool', required: false },
      ],
      build: () => {
        const b = new SparsePieceBuilder(9, 20, 9);
        // Tapered thin spire needle with blazing beacon crystal
        b.fillBox(2, 0, 2, 6, 3, 6, BlockId.Marble);
        b.fillBox(0, 3, 0, 8, 3, 8, BlockId.GoldTrim);
        b.fillBox(3, 4, 3, 5, 9, 5, BlockId.CopperRoof);
        b.fillBox(3, 10, 3, 5, 13, 5, BlockId.BeaconCrystal);
        b.fillBox(4, 14, 4, 4, 19, 4, BlockId.BeaconCrystal);
        return b.build();
      },
    },
  ],
};
