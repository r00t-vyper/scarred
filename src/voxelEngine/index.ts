/**
 * Public entry point for the deterministic voxel structure, optimized terrain,
 * and Voxy-inspired multi-tier LOD rendering & streaming engine.
 */

export * from './world-contract.ts';
export * from './math/rng.ts';
export * from './world/structureSchema.ts';
export * from './world/terrainGen.ts';
export * from './world/jigsawSolver.ts';
export * from './world/regionPlanner.ts';
export * from './world/structureRasterizer.ts';
export * from './world/templates/index.ts';
export * from './lod/mipPyramid.ts';
export * from './lod/binaryGreedyMesher.ts';
export * from './render/packedQuadShader.ts';
export * from './render/megaBuffer.ts';
export * from './render/lodRenderer.ts';
export * from './stream/chunkWorker.ts';
export * from './stream/workerPool.ts';
export * from './stream/streamingScheduler.ts';
export * from './storage/worldStorage.ts';
export * from './debug/debugOverlay.ts';
export { runAllStressTests, type StressTestResult } from './tests/stressTests.ts';
