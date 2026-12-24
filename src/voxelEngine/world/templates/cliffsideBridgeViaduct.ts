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
 * Archetype 4: Cliffside Bridge / Viaduct
 * Multi-span stone arch viaduct bridging valleys/water with deep extruded
 * piers and lantern-lit parapets.
 */
export const CLIFFSIDE_BRIDGE_VIADUCT: StructureDef = {
  id: 'cliffside_bridge_or_viaduct',
  name: 'Imperial Stone Viaduct',
  archetype: 'cliffside_bridge_or_viaduct',
  weight: 14,
  minSpacingM: 224,
  maxSlopeY: 64,
  allowWater: true,
  requireWater: false,
  maxDepth: 3,
  maxPieces: 8,
  maxRadiusM: 80,
  rootYOffset: 6,
  allowedBiomes: [BiomeId.Mountain, BiomeId.Coast, BiomeId.Plains, BiomeId.Forest, BiomeId.Snow],
  startPieceId: 'viaduct_center',
  pools: [
    {
      id: 'span_pool',
      pieceIds: ['viaduct_span'],
      terminatorPieceId: 'viaduct_abutment',
    },
  ],
  pieces: [
    {
      id: 'viaduct_center',
      sizeX: 9,
      sizeY: 16,
      sizeZ: 16,
      weight: 100,
      maxPerStructure: 1,
      minDepth: 0,
      maxDepth: 0,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardThin,
      foundationBlockId: BlockId.BridgeArch,
      sockets: [
        { id: 'n', tag: 'span', x: 4, y: 12, z: 0, face: FaceDir.NegZ, poolId: 'span_pool', required: true },
        { id: 's', tag: 'span', x: 4, y: 12, z: 15, face: FaceDir.PosZ, poolId: 'span_pool', required: true },
      ],
      build: () => buildArchSpan(9, 16, 16),
    },
    {
      id: 'viaduct_span',
      sizeX: 9,
      sizeY: 16,
      sizeZ: 16,
      weight: 100,
      maxPerStructure: 6,
      minDepth: 1,
      maxDepth: 3,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardThin,
      foundationBlockId: BlockId.BridgeArch,
      sockets: [
        { id: 'in', tag: 'span', x: 4, y: 12, z: 0, face: FaceDir.NegZ, poolId: 'span_pool', required: true },
        { id: 'out', tag: 'span', x: 4, y: 12, z: 15, face: FaceDir.PosZ, poolId: 'span_pool', required: true },
      ],
      build: () => buildArchSpan(9, 16, 16),
    },
    {
      id: 'viaduct_abutment',
      sizeX: 11,
      sizeY: 16,
      sizeZ: 6,
      weight: 100,
      maxPerStructure: 4,
      minDepth: 0,
      maxDepth: 8,
      allowRotate: true,
      allowFlipX: false,
      writeMode: WriteMode.ReplaceAll,
      adaptation: TerrainAdaptation.BeardBox,
      foundationBlockId: BlockId.StoneBrick,
      isTerminator: true,
      sockets: [
        { id: 'in', tag: 'span', x: 5, y: 12, z: 0, face: FaceDir.NegZ, poolId: 'span_pool', required: false },
      ],
      build: () => {
        const b = new SparsePieceBuilder(11, 16, 6);
        b.fillBox(0, 0, 0, 10, 12, 5, BlockId.BridgeArch);
        b.fillBox(1, 13, 0, 9, 13, 5, BlockId.StoneBrick);
        // Twin gate pylons
        b.fillBox(0, 13, 2, 2, 15, 4, BlockId.CarvedStone);
        b.fillBox(8, 13, 2, 10, 15, 4, BlockId.CarvedStone);
        b.set(1, 15, 3, BlockId.Lantern);
        b.set(9, 15, 3, BlockId.Lantern);
        return b.build();
      },
    },
  ],
};

function buildArchSpan(sx: number, sy: number, sz: number) {
  const b = new SparsePieceBuilder(sx, sy, sz);
  // Twin stone piers at ends
  b.fillBox(1, 0, 0, 7, 11, 2, BlockId.BridgeArch);
  b.fillBox(1, 0, sz - 3, 7, 11, sz - 1, BlockId.BridgeArch);
  // Arch curve
  for (let z = 0; z < sz; z++) {
    const t = (z / (sz - 1)) * 2.0 - 1.0; // -1..1
    const archY = Math.round(4 + (1.0 - t * t) * 7.0);
    b.fillBox(1, archY, z, 7, 11, z, BlockId.BridgeArch);
  }
  // Roadway deck + raised parapets + lanterns
  b.fillBox(0, 12, 0, sx - 1, 12, sz - 1, BlockId.StoneBrick);
  b.fillBox(0, 13, 0, 0, 13, sz - 1, BlockId.CarvedStone);
  b.fillBox(sx - 1, 13, 0, sx - 1, 13, sz - 1, BlockId.CarvedStone);
  b.set(0, 14, 7, BlockId.Lantern);
  b.set(sx - 1, 14, 7, BlockId.Lantern);
  return b.build();
}
