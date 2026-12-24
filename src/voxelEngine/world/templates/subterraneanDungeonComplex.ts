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
 * Archetype 3: Subterranean Dungeon Complex
 * Surface entrance stairwell plunging underground into carved corridors,
 * crypt chambers, and iron-barred dead-end seals.
 */
export const SUBTERRANEAN_DUNGEON_COMPLEX: StructureDef = {
  id: 'subterranean_dungeon_complex',
  name: 'Buried Vault Dungeon',
  archetype: 'subterranean_dungeon_complex',
  weight: 18,
  minSpacingM: 192,
  maxSlopeY: 18,
  allowWater: false,
  requireWater: false,
  maxDepth: 4,
  maxPieces: 16,
  maxRadiusM: 64,
  rootYOffset: -14,
  allowedBiomes: [BiomeId.Plains, BiomeId.Forest, BiomeId.Mountain, BiomeId.Snow, BiomeId.Desert],
  startPieceId: 'dungeon_hub',
  pools: [
    {
      id: 'corridor_pool',
      pieceIds: ['dungeon_hall', 'dungeon_chamber', 'dungeon_cross'],
      terminatorPieceId: 'dungeon_seal',
    },
  ],
  pieces: [
    {
      id: 'dungeon_hub',
      sizeX: 11,
      sizeY: 8,
      sizeZ: 11,
      weight: 100,
      maxPerStructure: 1,
      minDepth: 0,
      maxDepth: 0,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.Bury,
      foundationBlockId: BlockId.DungeonBrick,
      sockets: [
        { id: 'n', tag: 'corridor', x: 5, y: 1, z: 0, face: FaceDir.NegZ, poolId: 'corridor_pool', required: true },
        { id: 's', tag: 'corridor', x: 5, y: 1, z: 10, face: FaceDir.PosZ, poolId: 'corridor_pool', required: true },
        { id: 'e', tag: 'corridor', x: 10, y: 1, z: 5, face: FaceDir.PosX, poolId: 'corridor_pool', required: true },
        { id: 'w', tag: 'corridor', x: 0, y: 1, z: 5, face: FaceDir.NegX, poolId: 'corridor_pool', required: true },
      ],
      spawns: [{ kind: 'boss_altar', x: 5, y: 1, z: 5, tag: 'vault_core' }],
      build: () => {
        const b = new SparsePieceBuilder(11, 8, 11);
        b.hollowBox(0, 0, 0, 10, 7, 10, BlockId.DungeonBrick, WriteMode.CarveAir);
        // Open arched doorways
        b.fillBox(4, 1, 0, 6, 4, 0, 0, WriteMode.CarveAir);
        b.fillBox(4, 1, 10, 6, 4, 10, 0, WriteMode.CarveAir);
        b.fillBox(0, 1, 4, 0, 4, 6, 0, WriteMode.CarveAir);
        b.fillBox(10, 1, 4, 10, 4, 6, 0, WriteMode.CarveAir);
        // Central ritual brazier
        b.fillBox(4, 1, 4, 6, 1, 6, BlockId.Obsidian);
        b.set(5, 2, 5, BlockId.BeaconCrystal);
        b.set(2, 3, 2, BlockId.TorchLit);
        b.set(8, 3, 2, BlockId.TorchLit);
        b.set(2, 3, 8, BlockId.TorchLit);
        b.set(8, 3, 8, BlockId.TorchLit);
        return b.build();
      },
    },
    {
      id: 'dungeon_hall',
      sizeX: 5,
      sizeY: 6,
      sizeZ: 10,
      weight: 50,
      maxPerStructure: 8,
      minDepth: 1,
      maxDepth: 3,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.None,
      foundationBlockId: BlockId.DungeonBrick,
      sockets: [
        { id: 'in', tag: 'corridor', x: 2, y: 1, z: 0, face: FaceDir.NegZ, poolId: 'corridor_pool', required: true },
        { id: 'out', tag: 'corridor', x: 2, y: 1, z: 9, face: FaceDir.PosZ, poolId: 'corridor_pool', required: true },
      ],
      build: () => {
        const b = new SparsePieceBuilder(5, 6, 10);
        b.hollowBox(0, 0, 0, 4, 5, 9, BlockId.DungeonBrick, WriteMode.CarveAir);
        b.fillBox(1, 1, 0, 3, 4, 0, 0, WriteMode.CarveAir);
        b.fillBox(1, 1, 9, 3, 4, 9, 0, WriteMode.CarveAir);
        b.set(1, 3, 4, BlockId.TorchLit);
        b.set(3, 3, 5, BlockId.TorchLit);
        return b.build();
      },
    },
    {
      id: 'dungeon_cross',
      sizeX: 7,
      sizeY: 6,
      sizeZ: 7,
      weight: 28,
      maxPerStructure: 4,
      minDepth: 1,
      maxDepth: 3,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.None,
      foundationBlockId: BlockId.DungeonBrick,
      sockets: [
        { id: 'in', tag: 'corridor', x: 3, y: 1, z: 0, face: FaceDir.NegZ, poolId: 'corridor_pool', required: true },
        { id: 'out', tag: 'corridor', x: 3, y: 1, z: 6, face: FaceDir.PosZ, poolId: 'corridor_pool', required: true },
        { id: 'e', tag: 'corridor', x: 6, y: 1, z: 3, face: FaceDir.PosX, poolId: 'corridor_pool', required: true },
        { id: 'w', tag: 'corridor', x: 0, y: 1, z: 3, face: FaceDir.NegX, poolId: 'corridor_pool', required: true },
      ],
      build: () => {
        const b = new SparsePieceBuilder(7, 6, 7);
        b.hollowBox(0, 0, 0, 6, 5, 6, BlockId.DungeonBrick, WriteMode.CarveAir);
        b.fillBox(2, 1, 0, 4, 4, 0, 0, WriteMode.CarveAir);
        b.fillBox(2, 1, 6, 4, 4, 6, 0, WriteMode.CarveAir);
        b.fillBox(0, 1, 2, 0, 4, 4, 0, WriteMode.CarveAir);
        b.fillBox(6, 1, 2, 6, 4, 4, 0, WriteMode.CarveAir);
        b.set(3, 4, 3, BlockId.Lantern);
        return b.build();
      },
    },
    {
      id: 'dungeon_chamber',
      sizeX: 9,
      sizeY: 7,
      sizeZ: 9,
      weight: 32,
      maxPerStructure: 5,
      minDepth: 1,
      maxDepth: 4,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.None,
      foundationBlockId: BlockId.DungeonBrick,
      sockets: [
        { id: 'in', tag: 'corridor', x: 4, y: 1, z: 0, face: FaceDir.NegZ, poolId: 'corridor_pool', required: true },
      ],
      spawns: [{ kind: 'loot_cache', x: 4, y: 1, z: 6, tag: 'crypt_chest' }],
      build: () => {
        const b = new SparsePieceBuilder(9, 7, 9);
        b.hollowBox(0, 0, 0, 8, 6, 8, BlockId.MossyCobble, WriteMode.CarveAir);
        b.fillBox(3, 1, 0, 5, 4, 0, 0, WriteMode.CarveAir);
        b.fillBox(2, 1, 5, 2, 4, 5, BlockId.IronBars);
        b.fillBox(6, 1, 5, 6, 4, 5, BlockId.IronBars);
        b.set(4, 1, 6, BlockId.Crate);
        b.set(4, 4, 4, BlockId.Lantern);
        return b.build();
      },
    },
    {
      id: 'dungeon_seal',
      sizeX: 5,
      sizeY: 6,
      sizeZ: 1,
      weight: 100,
      maxPerStructure: 48,
      minDepth: 0,
      maxDepth: 10,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.None,
      foundationBlockId: BlockId.DungeonBrick,
      isTerminator: true,
      sockets: [
        { id: 'conn', tag: 'corridor', x: 2, y: 1, z: 0, face: FaceDir.NegZ, poolId: 'corridor_pool', required: false },
      ],
      build: () => {
        const b = new SparsePieceBuilder(5, 6, 1);
        b.fillBox(0, 0, 0, 4, 5, 0, BlockId.DungeonBrick);
        b.fillBox(1, 1, 0, 3, 3, 0, BlockId.IronBars);
        return b.build();
      },
    },
  ],
};
