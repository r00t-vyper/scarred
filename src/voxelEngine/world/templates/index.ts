import type { StructureDef } from '../../world-contract.ts';
import { CompiledPieceLibrary } from '../structureRasterizer.ts';
import { SINGLE_MONOLITH_RUIN } from './singleMonolithRuin.ts';
import { MODULAR_VILLAGE_SETTLEMENT } from './modularVillageSettlement.ts';
import { SUBTERRANEAN_DUNGEON_COMPLEX } from './subterraneanDungeonComplex.ts';
import { CLIFFSIDE_BRIDGE_VIADUCT } from './cliffsideBridgeViaduct.ts';
import { MEGA_CITADEL_CASTLE } from './megaCitadelCastle.ts';
import { VERTICAL_SPIRE_SANCTUM } from './verticalSpireSanctum.ts';

export const ALL_STRUCTURE_TEMPLATES: readonly StructureDef[] = [
  SINGLE_MONOLITH_RUIN,
  MODULAR_VILLAGE_SETTLEMENT,
  SUBTERRANEAN_DUNGEON_COMPLEX,
  CLIFFSIDE_BRIDGE_VIADUCT,
  MEGA_CITADEL_CASTLE,
  VERTICAL_SPIRE_SANCTUM,
];

/** Pre-compile all structure pieces into flat SparsePieceVoxels lookup tables. */
export function buildCompiledTemplateLibrary(
  defs: readonly StructureDef[] = ALL_STRUCTURE_TEMPLATES,
): CompiledPieceLibrary {
  const lib = new CompiledPieceLibrary();
  for (let i = 0; i < defs.length; i++) {
    const def = defs[i]!;
    for (let pi = 0; pi < def.pieces.length; pi++) {
      lib.register(def.id, def.pieces[pi]!);
    }
  }
  return lib;
}

export {
  SINGLE_MONOLITH_RUIN,
  MODULAR_VILLAGE_SETTLEMENT,
  SUBTERRANEAN_DUNGEON_COMPLEX,
  CLIFFSIDE_BRIDGE_VIADUCT,
  MEGA_CITADEL_CASTLE,
  VERTICAL_SPIRE_SANCTUM,
};
