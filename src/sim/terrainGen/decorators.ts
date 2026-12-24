/**
 * Stage 6: Pluggable DecoratorRegistry & Deterministic ID-Scoped Placement
 *
 * Decorators are pure descriptor+callback entries referenced by string ID from
 * `BiomeDefinition.decorators`. Adding or reordering biomes NEVER scrambles
 * existing tree/boulder/shrub placement because seeding hashes
 * `(worldSeed, biomeId, decoratorId, cellX, cellZ)`.
 */

import { hashDecoratorSeed } from './noise';
import type { DecoratorRef, ResolvedBiomeBlend } from './biomes';
import type { ColumnSample } from './tectonics';

export interface DecoratorPlacementContext {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly slope: number;
  readonly curvature: number;
  readonly sample: ColumnSample;
  readonly seed: number;
  readonly blendWeight: number;
}

export interface DecoratorPlacementAction {
  readonly decoratorId: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly seed: number;
  readonly scale: number;
}

export interface DecoratorDefinition {
  readonly id: string;
  readonly cellSize: number;
  readonly kind: 'tree' | 'boulder' | 'flora' | 'prop' | 'structure';
}

export class DecoratorRegistry {
  private readonly defs = new Map<string, DecoratorDefinition>();

  register(def: DecoratorDefinition): this {
    this.defs.set(def.id, def);
    return this;
  }

  get(id: string): DecoratorDefinition | undefined {
    return this.defs.get(id);
  }

  has(id: string): boolean {
    return this.defs.has(id);
  }

  listIds(): readonly string[] {
    return [...this.defs.keys()];
  }
}

export function createDefaultDecoratorRegistry(): DecoratorRegistry {
  return new DecoratorRegistry()
    .register({ id: 'core:ground_grass', cellSize: 2, kind: 'flora' })
    .register({ id: 'core:shore_pebbles', cellSize: 3, kind: 'prop' })
    .register({ id: 'core:desert_shrub', cellSize: 4, kind: 'flora' })
    .register({ id: 'core:broadleaf_tree', cellSize: 8, kind: 'tree' })
    .register({ id: 'core:alpine_conifer', cellSize: 7, kind: 'tree' })
    .register({ id: 'core:stunted_treeline_pine', cellSize: 9, kind: 'tree' })
    .register({ id: 'core:fallen_log', cellSize: 10, kind: 'prop' })
    .register({ id: 'core:talus_boulder', cellSize: 6, kind: 'boulder' });
}

function passesRule(ref: DecoratorRef, ctx: DecoratorPlacementContext): boolean {
  if (ref.minSlope !== undefined && ctx.slope < ref.minSlope) return false;
  if (ref.maxSlope !== undefined && ctx.slope > ref.maxSlope) return false;
  if (ref.minAltitude !== undefined && ctx.y < ref.minAltitude) return false;
  if (ref.maxAltitude !== undefined && ctx.y > ref.maxAltitude) return false;
  if (ref.minHumidity !== undefined && ctx.sample.humidity < ref.minHumidity) return false;
  if (ref.maxCurvature !== undefined && ctx.curvature > ref.maxCurvature) return false;
  if (ref.minBlendWeight !== undefined && ctx.blendWeight < ref.minBlendWeight) return false;
  return true;
}

/**
 * Evaluates which registered decorators fire at surface voxel `(x, y, z)`.
 * Completely decoupled from biome names and deterministic regardless of biome load order.
 */
export function evaluateDecoratorsAt(
  registry: DecoratorRegistry,
  worldSeed: number,
  blend: ResolvedBiomeBlend,
  x: number,
  y: number,
  z: number,
  slope: number,
  curvature: number,
  sample: ColumnSample,
): readonly DecoratorPlacementAction[] {
  const actions: DecoratorPlacementAction[] = [];
  const primary = blend.primary;

  for (const ref of primary.biome.decorators) {
    const def = registry.get(ref.decoratorId);
    if (!def) continue;

    const cellX = Math.floor(x / def.cellSize);
    const cellZ = Math.floor(z / def.cellSize);
    const seed = hashDecoratorSeed(worldSeed, primary.biome.id, def.id, cellX, cellZ);
    const roll = (seed & 0xffff) / 65535;
    if (roll > ref.density * primary.weight) continue;

    const targetX = cellX * def.cellSize + (((seed >>> 16) & 0xff) % def.cellSize);
    const targetZ = cellZ * def.cellSize + (((seed >>> 24) & 0xff) % def.cellSize);
    if (Math.floor(x) !== targetX || Math.floor(z) !== targetZ) continue;

    const ctx: DecoratorPlacementContext = {
      x,
      y,
      z,
      slope,
      curvature,
      sample,
      seed,
      blendWeight: primary.weight,
    };
    if (!passesRule(ref, ctx)) continue;

    actions.push({
      decoratorId: def.id,
      x,
      y,
      z,
      seed,
      scale: 0.75 + (((seed >>> 8) & 0xff) / 255) * 0.5,
    });
  }

  return actions;
}
