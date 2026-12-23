/**
 * Highline 3D Three.js Engine & Real-Time Systemic Wyoming Open-World Orchestrator
 *
 * Complete studio-grade integration:
 * - Unlimited streaming 0.5m half-voxel Wyoming terrain with Giant 2x2 Old-Growth Pines,
 *   Dynamic 0.25m Slabs, Real Stairs, Central Watchtower Ladders + Trapdoors, and Rare Vault Bunkers
 * - Plane Crash opening (ELT alarm, skeletons, luggage, starter Crowbar + Empty Hands)
 * - Unturned/EFT split-grid drag-and-drop looting, 1-slot-per-block-type stacks (up to 64),
 *   Separate Character & World saves, Terraria progressive block breaking & canopy collapse
 * - 7 Skills, Terraria Equipables (Wristwatch clock/moon gate, 5 Backpacks, 7 Armor tiers, [L] Lights)
 * - Realistic Stealth Raiders (FOV meter + 30-block gunshot hearing), Townsfolk NPCs & Quests,
 *   Fog-of-War Discoverable Map [M], Pixel-Paper Quest/Plant Notepad [J], Scoped Optics
 * - Half-Life raw zero-lerp mouse look, zero-click menu-exit Pointer Lock re-acquire,
 *   Browser Fullscreen [F11], strict crosshair-only [F] prompts, and full first-person arms on all weapons
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import {
  ActiveProjectile,
  ExactRigHitTester,
  computeFirearmRecoil,
  computeShotAcoustics,
  spawnFirearmProjectiles,
  stepBallistics,
} from '../sim/ballistics';
import {
  StealthWitnessSample,
  computeMeleeChargeAlpha,
  computeWeaponStealthProfile,
  evaluateStealthAttackResponse,
  isHeavyMeleeCharge,
  projectRadialViewportEdge,
} from '../sim/stealthRules';
import {
  computeCarDamageOutcome,
  computeDeathCameraPose,
  computeJumpLandSlidePitch,
  computeLeanedEyeOrigin,
  computeSpatialAudioParams,
  computeSwimStrokeProfile,
} from '../sim/tacticsRules';
import { ScopeSwayController } from '../sim/scopeSway';
import { isPipScopeVisual, PIP_SCOPE_SPECS } from '../sim/gunplayMetrics';
import { PipScopeRenderer } from './pipScope';
import { findFlatMovingTruckSpot, MOVING_TRUCK_CARGO_SLOTS } from '../sim/truckSpawner';
import {
  clampBuildScale,
  computeVisibleCompassPois,
  generateDynamicPoiName,
  CAR_ALARM_FALL_HEIGHT_M,
  shouldFallTriggerCarAlarm,
} from '../sim/polishRules';
import {
  ATTACHMENT_SLOT_LABELS,
  ATTACHMENT_SLOTS,
  AttachmentSlot,
  EffectiveFirearmStats,
  WeaponAttachmentLoadout,
  computeEffectiveFirearmStats,
  createDefaultWeaponAttachments,
  getAttachmentDef,
  isAttachmentCompatible,
  sanitizeNetWeaponAttachments,
} from '../sim/attachments';
import {
  COOKWARE_REGISTRY,
  CookStationKind,
  CookwareId,
  CookingStationState,
  DONENESS_COLORS,
  DONENESS_LABELS,
  FOOD_COOK_PROFILES,
  createCookingSlotItem,
  createCookingStation,
  evaluateFoodConsumption,
  sanitizeCookingStationState,
  stepCookingStation,
} from '../sim/cooking';
import { evaluateExpansionMedicalEffect, stepFoodSpoilage } from '../sim/survivalLoops';
import { EXPANSION_BLOCK_REGISTRY, EXPANSION_ITEM_REGISTRY } from '../sim/ironAshfallRegistry';
import {
  BLOCK_IDS,
  CatalogItem,
  FirearmTrait,
  MASTER_CATALOG,
  MELEE_WEAPONS,
  MeleeWeaponId,
  ScopeType,
  WYTEX_TILES,
  getBlockBreakTimeSec,
  getBlockCatalogItem,
  getBlockTrait,
  getCatalogItemByCode,
  isWorkbenchBlock,
} from '../sim/catalog';
import {
  BlockEditEntry,
  BuildHistoryState,
  areSameJoinedTeam,
  clearBuildHistory,
  createBuildHistoryState,
  popRedoBatch,
  popUndoBatch,
  recordBuildBatch,
} from '../sim/buildHistory';
import {
  BicycleEntity,
  createBicycle,
  createMopedCrateItem,
  ensureMopedCrateSlots,
  resolveMopedMountSeat,
  spawnWorldBicycles,
  stepBicycle,
} from '../sim/bicycles';
import {
  CharacterState,
  Stance,
  applyCreativeInvincibility,
  applyMedicalTreatment,
  applyPlayerTrauma,
  createInitialCharacter,
  getAccuracyBloomFactor,
  getArmAimPenaltyFactor,
  getOverallHealthPercent,
  stepCharacterBiometrics,
  stepCharacterPhysics,
  stepCreativeFlightPhysics,
} from '../sim/character';
import {
  CRAFTING_RECIPES,
  ResourcePouch,
  WorkstationKind,
  blockIdToResourceKey,
  canAffordRecipe,
  createStartingPouch,
  deductRecipeCost,
  isStationUnlocked,
} from '../sim/crafting';
import {
  InfectedEntity,
  ScentNode,
  SoundStimulus,
  applyInfectedBallisticHit,
  applyMoonPhaseHpScaling,
  attractInfectedToAlarm,
  maintainInfiniteInfected,
  resetInfectedAiCaches,
  spawnSuburbInfected,
  spawnUndergroundGhouls,
  spawnWyomingInfected,
  spawnAlertedInfectedPack,
  stepInfectedAI,
} from '../sim/infected';
import {
  AggregatedGearStats,
  EquipmentPaneSlot,
  EquippedGearLoadout,
  cloneEquippedGear,
  computeGearStats,
  createInitialEquippedGear,
  getGearItem,
  legacyArmorTierToGearId,
  legacyBackpackTierToGearId,
  makeGearInstance,
  serializeNetGearSignature,
  syncLegacyEquipablesFromGear,
} from '../sim/gearRegistry';
import {
  InventorySlotItem,
  InventoryState,
  addItemToGrid,
  blockLeavesFootprint,
  createStarterInventory,
  pickRandomStarterMelee,
  pickRandomStarterPistol,
  equipGearFromInventorySlot,
  getBlockInventoryStacks,
  getMappedExpansionBlockId,
  makeAmmoInventoryItem,
  makeAttachmentInventoryItem,
  makeBedrollInventoryItem,
  makeBlockInventoryItem,
  makeCookwareInventoryItem,
  makeEquipableInventoryItem,
  makeExpansionInventoryItem,
  makeFoodInventoryItem,
  makeGearInventoryItem,
  makeMaterialInventoryItem,
  makeMedicalInventoryItem,
  makeMeleeInventoryItem,
  makeQuestInventoryItem,
  makeWeaponInventoryItem,
  findStackableTopUpSlotIndex,
  makeTerritoryFlagItem,
  packBackpackOnUnequip,
  quickTransferSlot,
  removeItemCodeFromGrid,
  resizeInventoryCapacity,
  resolveItemGearId,
  transferBetweenSlotGrids,
  unequipGearSlotToInventory,
  unpackBackpackOnEquip,
} from '../sim/inventory';
import {
  DOCTOR_TREATMENTS,
  FrontierNpc,
  FrontierQuest,
  SCAR_DIALOGUE_LINES,
  TownNpcOutEvents,
  applyNpcHit,
  areNpcsSameTown,
  createInitialQuests,
  getNpcStealthCover,
  resetNpcAiCaches,
  spawnFrontierTownNpcs,
  spawnFactionExplorationSquad,
  spawnTravelingTraderSurvivor,
  stepTownNpcsCombat,
  spawnWanderingSurvivorGroup,
  turnTownHostile,
} from '../sim/npcs';
import {
  computeCameraClampTarget,
  computeHeadBodyAngles,
  smoothCameraDistance,
} from '../sim/aiMind';
import {
  evaluateTownRescueState,
  type TownMetadata,
} from '../sim/townLayout';
import {
  PendingScoutWave,
  TownDefenseState,
  VehicleAlarmEntry,
  createExplosionEscalation,
  createVehicleAlarmEntry,
  evaluateTownDefenseStep,
  getVehicleMaxHp,
  getVehicleMeleeDamageScale,
  isVehiclePropKind,
  pickDefendableTownPoi,
  pickOffFovSpawnPoint,
} from '../sim/vehicleAlarmSystem';
import { raycastVehicleParts } from '../sim/vehicleGeometry';
import { FACTIONS, clampScripWallet, clampFactionRep, getFactionStandingState } from '../sim/voxelSystemsV09';
import {
  FactionTerritoryState,
  conquerConnectedFactionHexes,
  createInitialFactionTerritories,
  ensureTerritoriesAroundPlayer,
  factionColorCss,
  getFactionDef,
  getFactionHexCounts,
  getFactionSpawnMultiplier,
  getTerritoryAtWorldPos,
  maybeExpandFactionTerritories,
  pickCounterAttackFaction,
  worldToTerritoryHex,
} from '../sim/factionTerritory';
import {
  CORE_FACTION_BY_ID,
  FactionLoreState,
  createInitialFactionLoreState,
  mapLegacyFactionToCore,
  resolveSubfactionAtWorldPos,
  stepFactionEscalation,
  stepScavengerGroups,
} from '../sim/factionLore';
import {
  CORPSE_TTL_SEC,
  MAX_CORPSES,
  SHOVE_CONFIG,
  computeShoveImpulse,
  evaluateLimbDismemberment,
  getConsumeDurationSec,
  isEquippableFoodItem,
  isGoreCapableWeapon,
  isTargetInShoveCone,
  shouldPruneCorpse,
  stepEatProgress,
} from '../sim/combatRules';
import {
  getConsumableActionVerb,
  getConsumableDurationSec,
  isEquippableMedicalItem,
  resolveConsumableVisualKey,
} from '../sim/consumablesMeta';
import { ContainerKind, WorldContainer, WorldPropPlacement, buildPropAndContainerColliders, buildPropLadderZones } from '../sim/prefabs';
import {
  ARMOR_TIERS,
  BACKPACK_TIERS,
  EquipablesState,
  HANDHELD_LIGHTS,
  MoonPhaseInfo,
  SkillId,
  SkillsState,
  addSkillXp,
  createInitialEquipables,
  createInitialSkills,
  cycleOwnedLight,
  getMoonPhase,
  getPerceptionModifiers,
  grantOwnedLight,
  rollBonusMaterialDiscovery,
} from '../sim/progression';
import { VoxelPropagationSystem } from '../sim/propagation';
import {
  FireSimulation,
  findFurnitureSupportedByBlock,
  getBlockFlammability,
} from '../sim/fireSystem';
import {
  RaiderEntity,
  applyRaiderHit,
  notifyRaidersOfGunshot,
  resetRaiderAiCaches,
  spawnRaiderSquadAt,
  spawnRaidersAtCamps,
  stepRaidersAI,
} from '../sim/raiders';
import {
  BUILD_WAND_MODES,
  BuildWandMode,
  computeWandPreviewCoords,
} from '../sim/worldRules';
import {
  ActiveAirdrop,
  ActiveDistressCache,
  PdaEventPing,
  createAirdropEvent,
  createAirdropRaidersPing,
  createAmbushPing,
  createDistressCacheEvent,
  recheckAirdropSupport,
  resetWorldEventIds,
  stepAirdrops,
  stepDistressCaches,
} from '../sim/worldEvents';
import { resolveLiveMeleeAttack } from '../sim/meleeBridge';
import {
  buildDynamicSurvivorLine,
  canBoardVehicleSeat,
  computeWaterSplashIntensity,
  isGasMaskGearId,
  resolveBiomeAmbientParticleMode,
} from '../sim/worldPolish';
import { disposePbrMaterial, makePbrMaterial, makeStenciledCanvasMat } from './pbrMaterials';
import {
  SavedCharacterProfile,
  SavedWorldSlot,
  WorldVoxelDelta,
  deleteCharacterProfile,
  deleteWorldSlot,
  loadCharacterProfiles,
  loadWorldSlots,
  saveCharacterProfile,
  saveWorldSlot,
} from '../sim/saves';
import {
  isRespawnBedValid,
  resolveRespawnDecision,
  type BedRespawnPoint,
} from '../sim/respawn';
import {
  type CharacterAppearance,
  getFacePreset,
  sanitizeAppearance,
} from '../sim/appearance';
import {
  DetachedCompoundBody,
  solveStructuralCollapse,
  stepDetachedBodies,
} from '../sim/structuralPhysics';
import {
  MATERIAL_IMPACT_SPECS,
  classifyBlockMaterial,
  computeRelativeBearingDeg,
  detectBulletNearMiss,
  resolveWoodChipPalette,
} from '../sim/materialImpact';
import {
  AttackIndicator,
  ChatLogEntry,
  DEFAULT_GAME_SETTINGS,
  DifficultyMode,
  DirectionalDetectionArc,
  GameMode,
  GameSettings,
  GraphicsPreset,
  HotbarWheelItem,
  HudSnapshot,
  HudWorldMarker,
  LoadingProgress,
  LootDifficultyMode,
  MapPoiEntry,
  MapWaypoint,
  NpcDialogueState,
  OpenLootTarget,
  PerfStats,
  PlayMode,
  RaiderChatterSubtitle,
  RuntimeGraphicsInfo,
  WorldMapSnapshot,
} from '../sim/uiTypes';
import {
  CustomTeamDef,
  DISTRESS_CACHE_MARKER_CSS,
  SUPPLY_DROP_MARKER_CSS,
  TeamId,
  WAYPOINT_MARKER_CSS,
  canClaimTerritoryWithFlag,
  computeHeadingDegFromDir,
  drawEmblem16x16ToCanvas,
  formatTerrariaDeathMessage,
  getMarkerColorForRemotePlayer,
  getTeamColorHex,
  loadSavedCustomTeams,
  saveCustomTeams,
  sanitizeTeamId,
} from '../sim/teams';
import {
  detectDlss4Capability,
  getElectronChromiumFlags,
  migrateLegacySettings,
  resolveEffectivePixelRatio,
  resolveLeafConfig,
  resolvePostProcessConfig,
  resolvePresetBundle,
  resolveReflectionConfig,
  resolveShadowConfig,
  resolveTargetFrameIntervalMs,
  resolveUpscalerScale,
} from '../sim/settingsConfig';
import { registerSharedBlockAtlas } from './sharedHeldModels';
import { RainPuddleSystem } from './rainPuddles';
import { FsrSpatialUpscaler } from './fsrUpscaler';
import { disposeSharedMuzzleFlashTextures } from './muzzleFlashPool';
import {
  type BuildDragMode,
  type VoxelCoord,
  MAX_BUILD_DRAG_BLOCKS,
  computeVoxelFloor,
  computeVoxelLine,
  computeVoxelWall,
} from '../sim/buildTools';
import {
  type NativeUpscalerStatus,
  type UpscalerDownloadProgress,
  detectBackendFromRendererString,
  detectWebGLRendererString,
  getElectronBridge,
  isElectronRuntime,
  pushDisplaySettingsToElectron,
  requestElectronRelaunch,
} from './electronBridge';
import {
  CHUNKS_Y,
  HalfVoxelWorld,
  SUBCHUNK_SIZE,
  VOXEL_SIZE,
  chunkId,
  collectConnectedDoorVoxels,
  computeDoorPlacementVoxels,
  getDoorClosedItemId,
  getDoorFamily,
  packEnvField,
  unpackEnvField,
} from '../sim/voxelWorld';
import {
  ANIMAL_SPECS,
  BIRD_SPECS,
  SkyBirdEntity,
  WildlifeEntity,
  applyAnimalHit,
  maintainInfiniteWildlife,
  resetWildlifeAiCaches,
  spawnWyomingWildlife,
  spookWildlifeByNoise,
  stepWildlifeAndBirds,
} from '../sim/wildlife';
import {
  BIOME_LABELS,
  BiomeId,
  ClimateState,
  GeneratedWyomingWorld,
  WATER_LEVEL_VY,
  WallDecalPlacement,
  WeatherPreset,
  applyTimeOfDayPreset,
  applyWeatherPreset,
  generateWyomingWorld,
  getBiomeAt,
  getStructureFootprintBounds,
  isBridgeAllowedAt,
  resolveStartingTime,
  riverCenterVx,
  sampleInfiniteTerrainHeightVy,
  sampleLandmarksForLod,
  sampleLodTreeHint,
  sampleRoadAt,
  stepClimate,
} from '../sim/worldGen';
import {
  ContainerLootTier,
  CorpseLootKind,
  FIREARM_DISPLAY_LABELS,
  FIREARM_HOTBAR_LABELS,
  WorldLootItem,
  createWorldLootItem,
  generateContainerLootGrid,
  generateCorpseLootGrid,
  rollExpansionLootForContainer,
  rollInfectedCorpseLoot,
} from '../sim/worldLoot';
import { ScarredMpClient, loadMpProfile, saveMpProfile, type MpConnectionStatus } from './mpClient';
import { RemotePlayerRenderer } from './remotePlayerRenderer';
import { PlayerRig } from './playerRig';
import {
  JUMP_BOB_IMPULSE,
  computeFallFeedback,
  cycleFireMode,
  detectNewlyFracturedZone,
  formatFireModeLabel,
  getBurstRoundCount,
  getWeaponFireModes,
  isHoldToFireMode,
  resolveFireMode,
  type FireMode,
} from '../sim/fireModes';
import {
  DEFAULT_OUTFIT_HEX,
  PLAYER_OUTFIT_COLORS,
  type NetBlockFacing,
  type NetDoorState,
  type NetVoxelDelta,
  type NetWorldDrop,
  type PlayerAnimState,
} from '../sim/netProtocol';
import { DecodedWytexArchive, buildWyomingWytexBinary, decodeWytexBinary } from '../sim/wytex';
import type { StartDeploymentConfig } from '../components/TitleScreen';
import { HighlineAudio } from './audio';
import { BicycleSceneRenderer } from './bicycleRenderer';
import { KayakSceneRenderer } from './kayakRenderer';
import { KayakEntity, createKayak, spawnWorldKayaks, stepKayak } from '../sim/kayaks';
import { StuckArrowManager } from './stuckArrows';
import {
  SHOP_OFFERS,
  findShopOfferById,
  getEffectiveCost,
  getReputationTier,
  getShopOffersForNpc,
} from '../sim/shopkeeper';
import { WorldDecalManager } from './decals';
import { sampleExpansionBiomeAt } from '../sim/biomeHazards';
import { DoorSceneRenderer } from './doorRenderer';
import { FurnitureRenderer } from './furnitureRenderer';
import { InfectedSceneRenderer } from './infectedRenderer';
import { WorldLootRenderer } from './lootRenderer';
import { NpcSceneRenderer } from './npcRenderer';
import { WorldPropsRenderer } from './propsRenderer';
import { RaiderSceneRenderer } from './raiderRenderer';
import { WyomingSkyAndClouds } from './skyAndClouds';
import { FirstPersonLegsRig, HotbarSlotMode, ViewmodelRig } from './viewmodel';
import {
  PlacedWorkbench,
  WorkbenchSceneRenderer,
  blockIdToWorkbenchKind,
  computeFacingAwayFromPlayer,
  computeFacingTowardPlayer,
} from './workbenchRenderer';
import { getVehicleBoxParts } from '../sim/vehicleGeometry';
import {
  ATLAS_COLS,
  ATLAS_ROWS,
  LOD_TIER_SPECS,
  WytexGpuResources,
  buildDetachedBodyGeometry,
  buildLodFoliageAndStructures,
  buildLodTerrainRing,
  buildSubchunkGeometry,
  createWytexGpuResources,
  renderWytexTileDataUrl,
} from './voxelMesher';
import { TumbleweedRenderer } from './tumbleweedRenderer';
import { WildlifeSceneRenderer } from './wildlifeRenderer';
import { sharedControllerInput, XBOX_BTN } from './controllerInput';
import { resolveKeybindings } from '../sim/keybindings';

export type { GameSettings, HudSnapshot };
export { DEFAULT_GAME_SETTINGS };

function compareDirtyCandidates(
  a: { key: number; distSq: number },
  b: { key: number; distSq: number },
): number {
  return a.distSq - b.distSq;
}

export interface BuildOption {
  blockId: number;
  label: string;
  role: string;
  category: 'Structure' | 'Doors & Glass' | 'Workstations' | 'Tactical' | 'Nature';
}

export const BUILD_OPTIONS: readonly BuildOption[] = [
  { blockId: BLOCK_IDS.PINE_LUMBER_WALL, label: '0.5m Pine Lumber', role: 'Light framing · flammable', category: 'Structure' },
  { blockId: BLOCK_IDS.PINE_TIMBER_POST, label: 'Timber Support Post', role: 'Load-bearing column', category: 'Structure' },
  { blockId: BLOCK_IDS.PINE_STAIRS, label: 'Stepped Pine Stairs', role: 'True 3D stepped timber stairs', category: 'Structure' },
  { blockId: BLOCK_IDS.BARN_WOOD_WALL, label: 'Weathered Barn Siding', role: 'Red frontier barn planks', category: 'Structure' },
  { blockId: BLOCK_IDS.TOWN_BRICK_WALL, label: 'Frontier Brick Masonry', role: 'Fireproof sturdy masonry', category: 'Structure' },
  { blockId: BLOCK_IDS.BRICK_STAIRS, label: 'Brick Steps', role: 'Stepped town brick stairs', category: 'Structure' },
  { blockId: BLOCK_IDS.COBBLESTONE_WALL, label: 'Mortared Cobblestone', role: 'Heavy stone frontier wall', category: 'Structure' },
  { blockId: BLOCK_IDS.COBBLESTONE_STAIRS, label: 'Cobblestone Stairs', role: 'Stepped stone steps', category: 'Structure' },
  { blockId: BLOCK_IDS.CINDERBLOCK_WALL, label: 'Cinderblock Masonry', role: 'Suburban & garage wall', category: 'Structure' },
  { blockId: BLOCK_IDS.POURED_CONCRETE, label: 'Poured Concrete', role: 'Stops pistol & buckshot', category: 'Structure' },
  { blockId: BLOCK_IDS.CONCRETE_STAIRS, label: 'Concrete Bunker Stairs', role: 'Stepped reinforced stairs', category: 'Structure' },
  { blockId: BLOCK_IDS.VAULT_STEEL_WALL, label: 'Vault Steel Plate', role: 'Heavy bunker alloy bulkhead', category: 'Structure' },
  { blockId: BLOCK_IDS.SLATE_ROOF_TILE, label: 'Slate Roof Shingles', role: 'Dark fireproof steep roof', category: 'Structure' },
  { blockId: BLOCK_IDS.WIND_RIVER_GRANITE, label: 'Laramide Granite', role: 'Heavy stone · high ricochet', category: 'Structure' },
  { blockId: BLOCK_IDS.CORRUGATED_TIN_SHEET, label: 'Corrugated Steel', role: 'Metal shed & fence plating', category: 'Structure' },
  { blockId: BLOCK_IDS.PINE_DOOR_PANEL, label: 'Hinged Pine Door', role: '[F] Open/Close · slows zombies', category: 'Doors & Glass' },
  { blockId: BLOCK_IDS.IRON_DOOR_CLOSED, label: 'Iron Bunker Door', role: '[F] Open/Close · stops ALL zombies', category: 'Doors & Glass' },
  { blockId: BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED, label: 'Vault Blast Door', role: '[F] Heavy subterranean bulkhead', category: 'Doors & Glass' },
  { blockId: BLOCK_IDS.WOOD_TRAPDOOR_CLOSED, label: 'Pine Hatch Trapdoor', role: '[F] Tower floor hatch', category: 'Doors & Glass' },
  { blockId: BLOCK_IDS.VAULT_TRAPDOOR_CLOSED, label: 'Steel Bunker Hatch', role: '[F] Shed/surface vault hatch', category: 'Doors & Glass' },
  { blockId: BLOCK_IDS.WOOD_LADDER, label: 'Pine Climbing Ladder', role: 'Vertical tower climbable rungs', category: 'Doors & Glass' },
  { blockId: BLOCK_IDS.METAL_LADDER, label: 'Steel Vault Ladder', role: 'Vertical bunker climbable rungs', category: 'Doors & Glass' },
  { blockId: BLOCK_IDS.GLASS_CLEAR, label: 'Clear Window Glass', role: 'Translucent · shatters on shot', category: 'Doors & Glass' },
  { blockId: BLOCK_IDS.GLASS_AMBER, label: 'Amber Stained Glass', role: 'Warm prairie translucent tint', category: 'Doors & Glass' },
  { blockId: BLOCK_IDS.GLASS_SAGE, label: 'Sage Stained Glass', role: 'Soft forest translucent tint', category: 'Doors & Glass' },
  { blockId: BLOCK_IDS.GLASS_COBALT, label: 'Cobalt Chapel Glass', role: 'Deep cobalt stained glass', category: 'Doors & Glass' },
  { blockId: BLOCK_IDS.PINE_WINDOW_FRAME, label: 'Wood-Muntin Window', role: 'Framed cabin window glass', category: 'Doors & Glass' },
  { blockId: BLOCK_IDS.CARPENTRY_BENCH, label: 'Carpentry Workbench', role: '[F] Craft doors, ladders & hemp', category: 'Workstations' },
  { blockId: BLOCK_IDS.SMITHING_FORGE, label: 'Smithing Forge', role: '[F] Forge barbed wire & hazmat', category: 'Workstations' },
  { blockId: BLOCK_IDS.RELOADING_BENCH, label: 'Ammo Reloading Bench', role: '[F] Hand-load rifle & 12ga ammo', category: 'Workstations' },
  { blockId: BLOCK_IDS.COOKING_HERBAL_BENCH, label: 'Cooking & Herbal Bench', role: '[F] Cook venison, CBD & salves', category: 'Workstations' },
  { blockId: BLOCK_IDS.SANDBAG_BARRICADE, label: 'Sandbag Barricade', role: 'Waist-high firing cover', category: 'Tactical' },
  { blockId: BLOCK_IDS.BARBED_WIRE_TRAP, label: 'Barbed Wire Defense', role: 'Shreds & slows zombies & raiders', category: 'Tactical' },
  { blockId: BLOCK_IDS.SPIKE_TRAP, label: 'Timber Spike Trap', role: 'Impales & bleeds pursuing threats', category: 'Tactical' },
  { blockId: BLOCK_IDS.EXPLOSIVE_FUEL_BARREL, label: 'Red Fuel Barrel', role: 'Explodes when shot · ignites crops', category: 'Tactical' },
  { blockId: BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK, label: 'Bunker Tube Light', role: 'Emits cold subterranean glow', category: 'Tactical' },
  { blockId: BLOCK_IDS.LEAD_SHIELDING_BLOCK, label: 'Lead Rad Shielding', role: 'Attenuates uranium gamma flux', category: 'Tactical' },
  { blockId: BLOCK_IDS.CAMPFIRE_HEARTH, label: 'Campfire Hearth', role: 'Radiant heat & dries wetness', category: 'Tactical' },
  { blockId: BLOCK_IDS.BERRY_BUSH_RIPE, label: 'Chokecherry Bush', role: '[F] Pluck berries · stealth cover', category: 'Nature' },
  { blockId: BLOCK_IDS.HUCKLEBERRY_BUSH_RIPE, label: 'Huckleberry Shrub', role: '[F] Harvest wild huckleberries', category: 'Nature' },
  { blockId: BLOCK_IDS.CANNABIS_CROP, label: 'Wild Hemp Plant', role: '[F] Harvest hemp · flammable crop', category: 'Nature' },
  { blockId: BLOCK_IDS.LODGEPOLE_NEEDLES, label: 'Fancy Pine Foliage', role: 'See-through walk-in stealth cover', category: 'Nature' },
  { blockId: BLOCK_IDS.SNOWMELT_WATER, label: 'Flowing Creek Water', role: 'Flows downhill & spreads laterally', category: 'Nature' },
];

export type BuildShapeMode = 'single' | 'wall2x2' | 'floor3x1' | 'post3';

export const BUILD_SHAPE_LABELS: Record<BuildShapeMode, string> = {
  single: 'Single 0.5m',
  wall2x2: '2×2 Wall Panel',
  floor3x1: '3×1 Floor Deck',
  post3: '3-High Post',
};

export interface WeaponRuntimeState {
  code: string;
  name: string;
  caliber: string;
  ammoInMag: number;
  magCapacity: number;
  chambered: boolean;
  reserveAmmo: number;
  jammed: boolean;
  fouling: number;
  fireCooldown: number;
  reloadTimer: number;
  suppressed: boolean;
  subsonic: boolean;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  colorHex: number;
  aspectX?: number;
  aspectY?: number;
  aspectZ?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  spinX?: number;
  spinY?: number;
}

interface FallingLeafSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vy: number;
  phase: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  rx: number;
  ry: number;
  rz: number;
  life: number;
  maxLife: number;
  size: number;
  colorHex: number;
}

interface SubchunkMeshBundle {
  solid?: THREE.Mesh;
  cutout?: THREE.Mesh;
  glass?: THREE.Mesh;
  water?: THREE.Mesh;
  centerX: number;
  centerZ: number;
}

interface BloodMistSlot {
  sprite: THREE.Sprite;
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

const MAX_PARTICLES = 280;
const MAX_BLOOD_MIST = 24;
const MAX_FALLING_LEAVES = 96;
const SETTINGS_STORAGE_KEY = 'scarred_settings_v2';
const LEGACY_SETTINGS_STORAGE_KEY = 'highline_settings_v2';

const _v1 = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _tmpMat4 = new THREE.Matrix4();
const _tmpColor = new THREE.Color();
const _corpseBox = new THREE.Box3();
const _corpseRay = new THREE.Ray();
const _corpseHitPt = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _aimEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _s = new THREE.Vector3();
const _c = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function getWeaponAmmoKey(weaponCode: string): NonNullable<InventorySlotItem['ammoKey']> {
  if (weaponCode === 'wpn_slingshot' || weaponCode.includes('slingshot')) return 'rocks';
  if (weaponCode === 'wpn_hunting_bow' || weaponCode.includes('bow') || weaponCode === 'wpn_crossbow_tactical') return 'arrows';
  if (
    weaponCode === 'wpn_12ga_pump' ||
    weaponCode === 'wpn_dbl_12ga' ||
    weaponCode === 'wpn_trench_1897' ||
    weaponCode === 'wpn_saiga_12ga_auto' ||
    weaponCode === 'wpn_benelli_m4_12ga' ||
    weaponCode === 'wpn_ksg_12ga_bullpup' ||
    weaponCode.includes('12ga') ||
    weaponCode.includes('20ga')
  ) {
    return 'shotgun12ga';
  }
  if (weaponCode === 'wpn_22lr_trail' || weaponCode.includes('22lr') || weaponCode.includes('22_lr') || weaponCode.includes('22_revolver')) return 'rimfire22';
  if (
    weaponCode === 'wpn_9mm_pistol' ||
    weaponCode === 'wpn_mp5_smg' ||
    weaponCode === 'wpn_357_revolver' ||
    weaponCode === 'wpn_p90_pdw_57' ||
    weaponCode === 'wpn_vector_45_smg' ||
    weaponCode === 'wpn_ump45_smg' ||
    weaponCode === 'wpn_uzi_micro_9mm' ||
    weaponCode === 'wpn_1911_45_acp' ||
    weaponCode === 'wpn_mac10_9mm_machine' ||
    weaponCode.includes('9mm') ||
    weaponCode.includes('40_cal') ||
    weaponCode.includes('45_std') ||
    weaponCode.includes('45_acp') ||
    weaponCode.includes('44_mag') ||
    weaponCode.includes('357') ||
    weaponCode.includes('revolver')
  ) {
    return 'pistol9mm';
  }
  if (
    weaponCode === 'wpn_300blk_suppressed' ||
    weaponCode === 'wpn_ar15_556' ||
    weaponCode === 'wpn_aug_a3_556' ||
    weaponCode === 'wpn_famas_f1_556' ||
    weaponCode.includes('223') ||
    weaponCode.includes('556')
  ) {
    return 'carbine300blk';
  }
  // Full-power rifle/magnum/AMR rounds (.308, 7.62, .50 BMG, .50 AE, .30-06)
  return 'rifle3006';
}

function getWeaponViewmodelMode(weaponCode: string): HotbarSlotMode {
  const map: Record<string, HotbarSlotMode> = {
    wpn_ranch_3006_bolt: 'rifle_3006',
    wpn_300blk_suppressed: 'carbine_300blk',
    wpn_12ga_pump: 'shotgun_12ga',
    wpn_3030_lever: 'lever_3030',
    wpn_357_revolver: 'revolver_357',
    wpn_ar15_556: 'carbine_556',
    wpn_9mm_pistol: 'pistol_9mm',
    wpn_mp5_smg: 'mp5_smg',
    wpn_dbl_12ga: 'dbl_12ga',
    wpn_22lr_trail: 'trail_22lr',
    wpn_trench_1897: 'trench_1897',
    wpn_akm_762: 'akm_762',
    wpn_hunting_bow: 'hunting_bow',
    wpn_slingshot: 'slingshot',
    wpn_slingshot_pro: 'slingshot_pro',
    // 20 new high-detail firearms
    wpn_m24_sniper_308: 'm24_sniper',
    wpn_barrett_50_amr: 'barrett_50',
    wpn_svd_dragunov_762: 'svd_dragunov',
    wpn_mk14_ebr_762: 'mk14_ebr',
    wpn_scar_h_308: 'scar_h',
    wpn_aug_a3_556: 'aug_a3',
    wpn_famas_f1_556: 'famas_f1',
    wpn_galil_ace_762: 'galil_ace',
    wpn_sks_classic_762: 'sks_classic',
    wpn_p90_pdw_57: 'p90_pdw',
    wpn_vector_45_smg: 'vector_45',
    wpn_ump45_smg: 'ump45_smg',
    wpn_uzi_micro_9mm: 'uzi_micro',
    wpn_saiga_12ga_auto: 'saiga_12',
    wpn_benelli_m4_12ga: 'benelli_m4',
    wpn_ksg_12ga_bullpup: 'ksg_12',
    wpn_1911_45_acp: 'pistol_1911',
    wpn_deagle_50_ae: 'deagle_50',
    wpn_mac10_9mm_machine: 'mac10_9mm',
    wpn_crossbow_tactical: 'crossbow_tac',
    // Pipe & vault firearms + explicit standard catalog firearms
    wpn_pipe_shotgun: 'pipe_shotgun',
    wpn_pipe_smg: 'pipe_smg',
    wpn_pipe_pistol: 'pipe_pistol',
    wpn_pipe_revolver: 'pipe_revolver',
    wpn_pipe_rifle: 'pipe_rifle',
    wpn_pipe_auto_carbine: 'pipe_auto_carbine',
    wpn_black_powder_musket: 'black_powder_musket',
    wpn_22lr_plinking_pistol: 'trail_22lr',
    wpn_semi_field_shotgun: 'benelli_m4',
    wpn_bolt_308_rifle: 'm24_sniper',
    wpn_dmr_marksman_rifle: 'mk14_ebr',
    wpn_vault_carbine: 'carbine_556',
    wpn_vault_pdw: 'p90_pdw',
    wpn_ridgeback_700_270_std: 'rifle_3006',
    wpn_creekline_243_bolt_std: 'rifle_3006',
    wpn_apex_t3_308_bolt_std: 'm24_sniper',
    wpn_summit_mk5_300_mag_std: 'm24_sniper',
    wpn_timber_110_6_5mm_std: 'rifle_3006',
    wpn_ironwood_45_70_lever_std: 'lever_3030',
    wpn_ranch_boss_44_mag_std: 'lever_3030',
    wpn_drifter_1873_357_std: 'lever_3030',
    wpn_fieldmaster_12ga_pump_std: 'shotgun_12ga',
    wpn_upland_20ga_pump_std: 'shotgun_12ga',
    wpn_stage_coach_12ga_sxs_std: 'dbl_12ga',
    wpn_timberline_22_lr_ranch_std: 'trail_22lr',
    wpn_ranch_carbine_223_std: 'carbine_556',
    wpn_scout_m14_308_std: 'mk14_ebr',
    wpn_marshal_12ga_riot_std: 'trench_1897',
    wpn_deputy_p17_9mm_std: 'pistol_9mm',
    wpn_sheriff_p22_40_cal_std: 'pistol_9mm',
    wpn_trailhawk_44_mag_std: 'revolver_44mag',
    wpn_frontier_wheelgun_45_std: 'revolver_45_wheelgun',
    wpn_trail_kit_22_revolver_std: 'revolver_22_kit',
    wpn_guard_dmr_7_62_std: 'mk14_ebr',
    wpn_guard_sidearm_9mm_std: 'pistol_9mm',
  };
  if (map[weaponCode]) return map[weaponCode];
  if (weaponCode.includes('sxs')) return 'dbl_12ga';
  if (weaponCode.includes('riot')) return 'trench_1897';
  if (weaponCode.includes('12ga') || weaponCode.includes('20ga')) return 'shotgun_12ga';
  if (weaponCode.includes('lever')) return 'lever_3030';
  if (weaponCode.includes('revolver') || weaponCode.includes('wheelgun') || weaponCode.includes('trailhawk')) {
    if (weaponCode.includes('trailhawk') || weaponCode.includes('44')) return 'revolver_44mag';
    if (weaponCode.includes('wheelgun') || weaponCode.includes('45')) return 'revolver_45_wheelgun';
    if (weaponCode.includes('22')) return 'revolver_22_kit';
    return 'revolver_357';
  }
  if (weaponCode.includes('p17') || weaponCode.includes('p22') || weaponCode.includes('sidearm') || weaponCode.includes('pistol')) return 'pistol_9mm';
  if (weaponCode.includes('22_lr')) return 'trail_22lr';
  if (weaponCode.includes('dmr') || weaponCode.includes('m14')) return 'mk14_ebr';
  if (weaponCode.includes('223')) return 'carbine_556';
  return 'rifle_3006';
}

function mapContainerToLootTier(c: WorldContainer): ContainerLootTier {
  if (c.lootTier === 'car_pickup') return 'car_pickup';
  if (c.lootTier === 'car_sedan') return 'car_sedan';
  if (c.lootTier === 'car_ambulance') return 'car_ambulance';
  if (c.kind === 'luggage' || c.kind === 'duffle_bag' || c.kind === 'backpack_loot') return 'crash_luggage';
  if (c.kind === 'bird_nest') return 'campsite_pack';
  if (c.kind === 'ambulance_med') return 'ambulance_med';
  if (c.kind === 'grocery_shelf') return 'grocery_shelf';
  if (c.kind === 'gun_case') return 'gun_shop';
  if (c.kind === 'dresser') return 'house_dresser';
  if (c.kind === 'footlocker') return c.lootTier === 'crash' ? 'crash_luggage' : 'raider_cache';
  if (c.kind === 'vault_locker') return 'vault_locker';
  if (c.kind === 'airdrop_pallet' || c.lootTier === 'airdrop') return 'airdrop_supply';
  if (c.kind === 'distress_cache' || c.lootTier === 'distress') return 'distress_beacon';
  if (c.kind === 'rad_barrel') return 'rad_barrel';
  const lbl = c.label.toLowerCase();
  if (lbl.includes('weed') || lbl.includes('hemp') || lbl.includes('stash')) return 'weed_stash';
  if (lbl.includes('camp') || lbl.includes('pack') || lbl.includes('tent')) return 'campsite_pack';
  if (lbl.includes('fridge') || lbl.includes('cooler') || lbl.includes('kitchen')) return 'kitchen_fridge';
  if (c.lootTier === 'gunshop') return 'gun_shop';
  if (c.lootTier === 'vault') return 'vault_locker';
  if (c.lootTier === 'medical') return 'ambulance_med';
  if (c.lootTier === 'grocery') return 'grocery_shelf';
  if (c.lootTier === 'military') return 'raider_cache';
  if (c.lootTier === 'crash') return 'crash_luggage';
  if (c.lootTier === 'civilian') return 'house_dresser';
  return 'silo_crate';
}

export class HighlineGameEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snap: HudSnapshot) => void;
  private readonly onModalAction?: (
    action: 'toggle_map' | 'toggle_notepad' | 'toggle_drawer' | 'toggle_blocks' | 'close_modals',
  ) => void;
  private readonly onLoadingProgress?: (p: LoadingProgress) => void;
  private readonly onPerfStats?: (s: PerfStats) => void;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.FogExp2;
  private readonly skyAndClouds: WyomingSkyAndClouds;
  private readonly decalManager: WorldDecalManager;
  private readonly stuckArrows: StuckArrowManager;
  private readonly playerLight: THREE.PointLight;
  private readonly weaponSpotLight: THREE.SpotLight;
  private readonly weaponSpotTarget: THREE.Object3D;

  private readonly wytexArchive: DecodedWytexArchive;
  private readonly wytexGpu: WytexGpuResources;
  private readonly tilePreviews: string[] = [];
  private readonly audio = new HighlineAudio();
  private readonly viewmodel = new ViewmodelRig();
  private readonly firstPersonLegs: FirstPersonLegsRig;
  private readonly infectedRenderer: InfectedSceneRenderer;
  private readonly wildlifeRenderer: WildlifeSceneRenderer;
  private readonly lootRenderer: WorldLootRenderer;
  private readonly furnitureRenderer: FurnitureRenderer;
  private readonly propsRenderer: WorldPropsRenderer;
  private readonly raiderRenderer: RaiderSceneRenderer;
  private readonly npcRenderer: NpcSceneRenderer;
  private readonly doorRenderer: DoorSceneRenderer;
  private readonly workbenchRenderer: WorkbenchSceneRenderer;
  private readonly bicycleRenderer: BicycleSceneRenderer;
  private readonly kayakRenderer: KayakSceneRenderer;
  private readonly tumbleweedRenderer: TumbleweedRenderer;
  private kayaks: KayakEntity[] = [];
  private mountedKayakId: number | null = null;
  private kayakSteerInput = 0;
  private placedWorkbenches: PlacedWorkbench[] = [];
  private workbenchScanAccum = 0;
  private lastWorkbenchSig = '';
  private nightCeilingLights: Array<{ x: number; y: number; z: number }> = [];

  private readonly terrainGroup = new THREE.Group();
  private readonly lodGroup = new THREE.Group();
  private readonly debrisGroup = new THREE.Group();
  private readonly subchunkMeshes = new Map<number, SubchunkMeshBundle>();
  private readonly debrisMeshes = new Map<number, THREE.Group>();
  private readonly debrisBoxGeoCache = new Map<number, THREE.BoxGeometry>();
  private readonly buildWireframe: THREE.LineSegments;
  private readonly buildGhostGroup = new THREE.Group();
  private readonly buildGhostMeshes: THREE.Mesh[] = [];
  private readonly buildGhostMatValid: THREE.MeshBasicMaterial;
  private readonly buildGhostMatBlocked: THREE.MeshBasicMaterial;
  private readonly buildGhostInstanceMat: THREE.MeshBasicMaterial;
  private readonly buildGhostInstanced: THREE.InstancedMesh;
  private buildDragMode: BuildDragMode = 'none';
  private buildDragStart: VoxelCoord | null = null;
  private buildDragNormal: VoxelCoord = [0, 1, 0];
  private buildDragBlockId = 0;
  private buildDragPreviewCoords: VoxelCoord[] = [];
  private buildPlaceRepeatTimer = 0;
  private buildLastPlacedKey = '';
  private buildLastDragBanner = '';
  private buildWandMode: BuildWandMode = 'single';
  private buildWallScale = 3;
  private buildRadialOpen = false;
  private buildRadialHoverIndex = 0;
  private buildRadialCursorX = 0;
  private buildRadialCursorY = 0;
  private buildRadialListener: ((state: { open: boolean; mode: BuildWandMode; hoverIndex: number; wallScale: number }) => void) | null = null;
  private buildWandPreviewCoords: VoxelCoord[] = [];
  private buildHistory: BuildHistoryState = createBuildHistoryState();
  private readonly voxelDeltaByKey = new Map<string, WorldVoxelDelta>();
  private readonly pvpMeshScratch: THREE.Object3D[] = [];
  private reloadFoleyFiredMask = 0;
  private lastReloadCode = '';
  private cachedShadowCfgKey = '';
  private cachedShadowCfg: ReturnType<typeof resolveShadowConfig> | null = null;
  private cachedLeafCfgKey = '';
  private cachedLeafCfg: ReturnType<typeof resolveLeafConfig> | null = null;
  private lastMapCacheRefreshMs = 0;
  private cachedMapNpcs: WorldMapSnapshot['npcs'] = [];
  private cachedMapEventPings: NonNullable<WorldMapSnapshot['eventPings']> = [];
  private cachedMapFactionHexes: NonNullable<WorldMapSnapshot['factionHexes']> = [];
  private cachedMapFactionLegend: NonNullable<WorldMapSnapshot['factionLegend']> = [];
  private readonly crackOverlayTextures: THREE.CanvasTexture[] = [];
  private readonly crackOverlayMat: THREE.MeshBasicMaterial;
  private readonly crackOverlayMesh: THREE.Mesh;
  private readonly worldLightPool: THREE.PointLight[] = [];
  private worldLightAccum = 0;
  private activeWorldLightCount = 0;
  private readonly dirtySortScratch: Array<{ key: number; distSq: number }> = [];
  private readonly dirtyCandidatePool: Array<{ key: number; distSq: number }> = [];
  private readonly campfireCache: Array<{ key: string; x: number; y: number; z: number }> = [];
  private activeCampfireKitPos: { vx: number; vy: number; vz: number } | null = null;
  private campfireCacheAccum = 0;
  private lastCampfireCount = -1;

  private readonly particles: ParticleSlot[] = [];
  private readonly particleMesh: THREE.InstancedMesh;
  private particleCursor = 0;

  private readonly bloodMistSlots: BloodMistSlot[] = [];
  private readonly bloodMistTex: THREE.CanvasTexture;
  private bloodMistCursor = 0;

  private readonly fireSim = new FireSimulation();
  private fireParticleAccum = 0;
  private prevPlayerInWater = false;
  private readonly splashRings: Array<{
    active: boolean;
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    life: number;
    maxLife: number;
    maxRadius: number;
  }> = [];
  private readonly splashRingGeo: THREE.PlaneGeometry;
  private pixelSplashTex: THREE.CanvasTexture | null = null;
  private entityWaterPrev = new Map<string, boolean>();
  private entityWaterCooldown = new Map<string, number>();
  private swimWakeAccum = 0;
  private roamingEncounterTimer = 32;
  private splashRingCursor = 0;

  private readonly fallingLeaves: FallingLeafSlot[] = [];
  private readonly fallingLeafMesh: THREE.InstancedMesh;
  private leafCursor = 0;
  private leafSpawnAccum = 0;
  private streamAccum = 0;
  private aiMaintainAccum = 0;
  private doorScanAccum = 1.0;
  private shadowCullAccum = 1.2;
  private lastShadowCullX = NaN;
  private lastShadowCullZ = NaN;
  private lastShadowCullOn: boolean | null = null;
  private cachedMapPois: MapPoiEntry[] = [];
  private cachedNearestPoi = 'Wilderness';
  private lastMapPoiTime = -10;
  private lastMapPoiX = NaN;
  private lastMapPoiZ = NaN;
  private lastMapPoiDiscCount = -1;
  private lastMapPoiTagCount = -1;
  private dirtyCacheCursor = 0;
  private lastDirtyCacheTime = -10;
  private lastDirtyCacheSize = -1;
  private lastDirtyCacheX = NaN;
  private lastDirtyCacheZ = NaN;
  private readonly dirtySortedCache: Array<{ key: number; distSq: number }> = [];
  private readonly worldLightCandidatesScratch: Array<{ x: number; y: number; z: number; color: number; intensity: number; dist: number; dSq: number }> = [];
  private readonly dirtyKeysScratch: number[] = [];
  private lastHudScalars: {
    px: number; py: number; pz: number; yaw: number; stm: number; hb: number; mr: number;
    wpn: string; loot: string; banner: string; hmT: number; hmK: string; dfT: number;
    svT: number; adsV: number; rf: number; wc: number; ckKey: string; ckSig: string;
    srKey: string; srPct: number; chatLen: number; detLen: number; chtLen: number;
    mode: string; fly: number; bike: number; kayak: number; f1: number;
    mpSt: string; mpCnt: number; mpPing: number; mpOwn: number; slS: number; slT: number;
  } | null = null;
  private workbenchCheckAccum = 0.25;
  private lastWorkbenchCheckX = NaN;
  private lastWorkbenchCheckY = NaN;
  private lastWorkbenchCheckZ = NaN;
  private discoveryCheckAccum = 0.6;
  private lastDiscoveryX = NaN;
  private lastDiscoveryZ = NaN;
  private zombieRaspAccum = 5.5;
  private eltBeepAccum = 1.8;
  private fireAudioAccum = 1.2;
  private distantScreamAccum = 18;
  private distantWolfAccum = 72;
  private breathExhaleAccum = 1.6;

  private readonly precipPoints: THREE.Points;
  private readonly precipPositions: Float32Array;
  private readonly ambientBiomePoints: THREE.Points;
  private readonly ambientBiomePositions: Float32Array;
  private ambientBiomeMode: 'none' | 'dust' | 'snow' = 'none';
  private mountedVehicleSeat: 0 | 1 = 0;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private fxaaComposer: EffectComposer | null = null;
  private ssaoPass: SSAOPass | null = null;
  private rtgiPass: ShaderPass | null = null;
  private ssrPass: ShaderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private celShadePass: ShaderPass | null = null;
  private smaaPass: SMAAPass | null = null;
  private readonly rtProjScratch = new THREE.Vector3();
  private rainPuddles: RainPuddleSystem | null = null;
  private lightningFlashBoost = 0;
  private fsrUpscaler: FsrSpatialUpscaler | null = null;
  private nativeUpscalerStatus: NativeUpscalerStatus | null = null;
  private upscalerDownloadProgress: UpscalerDownloadProgress | null = null;
  private unsubUpscalerProgress?: () => void;
  private onRuntimeInfo?: (info: RuntimeGraphicsInfo) => void;
  private fsrFgSubFrame = 0;
  private lastCrackStageIdx = -1;
  private readonly fsrBufSizeScratch = new THREE.Vector2();
  private lastUpscalerInW = 0;
  private lastUpscalerInH = 0;
  private fxaaPass: ShaderPass | null = null;
  private bootGraphicsBackend: GameSettings['graphicsBackend'] = 'auto';
  private bootMsaaEnabled = true;
  private detectedRendererName = 'WebGL Renderer';
  private detectedBackendApi: GameSettings['graphicsBackend'] = 'auto';
  private electronFullscreen = false;
  private cleanupElectronFullscreen: (() => void) | null = null;
  private nextFrameTargetMs = 0;
  private frameLimitTimer = 0;
  private softwareGlPacingTimer = 0;
  private idlePacingTimer = 0;
  private pageHidden = false;
  private forceRenderOnce = true;
  private lastRenderedMode: GameMode | null = null;

  // Core simulation state
  private settings: GameSettings = { ...DEFAULT_GAME_SETTINGS };
  private ctrlPrevRtDown = false;
  private ctrlPrevLtDown = false;
  private ctrlSprintToggled = false;
  private ctrlLastAPressMs = 0;
  private ctrlYHoldSec = 0;
  private ctrlYHoldTriggered = false;
  private mode: GameMode = 'title';
  private playMode: PlayMode = 'survival';
  private difficulty: DifficultyMode = 'frontier';
  private lootDifficulty: LootDifficultyMode = 'balanced';
  private weaponAttachments: Record<string, WeaponAttachmentLoadout> = {};
  private weaponLightOn = true;
  private nvgOn = false;
  private weaponCustomizerOpen = false;
  private weaponAttachmentDurability: Record<string, number> = {};
  private cookingStations = new Map<string, CookingStationState>();
  private activeCookingStationKey: string | null = null;
  private cookingParticleAccum = 0;
  private spoilageAccum = 0;
  private lookDeltaYawAccum = 0;
  private lookDeltaPitchAccum = 0;
  private landingDip = 0;
  private jumpBobY = 0;
  private jumpBobVel = 0;
  private jumpLandFovPulse = 0;
  private slideJustPressed = false;
  private slideToPronePending = false;
  private lastStanceForBob: Stance = 'stand';
  private scopeSwayX = 0;
  private scopeSwayY = 0;
  private scopeSwayYawRad = 0;
  private scopeSwayPitchRad = 0;
  private readonly scopeSwayCtrl = new ScopeSwayController();
  private pipScope: PipScopeRenderer | null = null;
  private pipScopeActive = false;
  private lastScopeVisual: string = 'none';
  private lastStrafeInput = 0;
  private thermalOverlayActive = false;
  private savedThermalMats = new Map<THREE.MeshStandardMaterial, { hex: number; intensity: number }>();
  private prevGrounded = true;
  private lastAirVy = 0;
  private peakAirY = -Infinity;
  private discoveryBannerState: { title: string; role: string; kind: string; timer: number; maxTimer: number } | null = null;
  private chromaticAberrationTimer = 0;
  private chromaticAberrationDuration = 1.0;
  private chromaticAberrationPeak = 0;
  private lastZoneFracturedSnapshot: Record<string, boolean> = {};
  private fireModeByWeapon: Record<string, FireMode> = {};
  private burstRemaining = 0;
  private burstNextShotCooldown = 0;
  private shootAnimTimer = 0;
  private interactAnimTimer = 0;
  private cameraMode: 'first' | 'third' | 'free' = 'first';
  private deathAnimTimer = 0;
  private freeCamYaw = 0;
  private freeCamPitch = 0.22;
  private freeCamDist = 3.6;
  private freeCamPos = new THREE.Vector3();
  private freeCamInitialized = false;
  private localStridePhase = 0;
  private localBodyYaw = 0;
  private localHeadYaw = 0;
  private localLandTimer = 0;
  private localLandStrength = 0;
  private localHitTwitchTimer = 0;
  private wasGroundedPrev = true;
  private thirdCamDistSmoothed = 2.85;
  private thirdCrosshairOffX = 0;
  private thirdCrosshairOffY = 0;
  private localPlayerRig!: PlayerRig;
  private hitMarkerKind: 'hit' | 'kill' | 'headshot' | 'armor' = 'hit';
  private shotVignetteTimer = 0;
  private shotVignetteIntensity = 0;
  private adsFireVignette = 0;
  private activeSwayFactor = 1.0;
  private rangefinderDistM: number | null = null;
  private rangefinderAccum = 0;
  private swingAnimTimer = 0;
  private swingCamTimer = 0;
  private swingCamDuration = 0.38;
  private swingCamHeavy = false;
  private swingCamDir = 1;
  private hitJoltPitch = 0;
  private hitJoltYaw = 0;
  private hitJoltRoll = 0;
  private readonly chatLog: ChatLogEntry[] = [];
  private nextChatId = 1;
  private readonly pvpRaycaster = new THREE.Raycaster();
  private externalModalOpen = false;
  private inspectedNote: WallDecalPlacement | null = null;

  private genWorld!: GeneratedWyomingWorld;
  private world!: HalfVoxelWorld;
  private climate!: ClimateState;
  private player!: CharacterState;
  private skills: SkillsState = createInitialSkills();
  private equipables: EquipablesState = createInitialEquipables();
  private equippedGear: EquippedGearLoadout = createInitialEquippedGear();
  private playerOutfitHex: number = loadMpProfile().outfitHex || DEFAULT_OUTFIT_HEX;
  private playerAppearance: CharacterAppearance = sanitizeAppearance(loadMpProfile().appearance);
  private playerTeam: TeamId | null = (() => {
    try {
      return sanitizeTeamId(localStorage.getItem('scarred_team_v1'));
    } catch {
      return null;
    }
  })();
  private runFootBobPhase = 0;
  private titlePreviewSeq = 0;
  private titlePreviewBiome: BiomeId = 'sage_plains';
  private titlePreviewWeather: WeatherPreset = 'clear';
  private inventory: InventoryState = createStarterInventory(12);
  private pouch: ResourcePouch = createStartingPouch();

  private infected: InfectedEntity[] = [];
  private raiders: RaiderEntity[] = [];
  private npcs: FrontierNpc[] = [];
  private quests: FrontierQuest[] = createInitialQuests();
  private wildlife: WildlifeEntity[] = [];
  private birds: SkyBirdEntity[] = [];
  private worldLoot: WorldLootItem[] = [];
  private containers: WorldContainer[] = [];
  private props: WorldPropPlacement[] = [];
  private readonly propagation = new VoxelPropagationSystem();
  private readonly projectiles: ActiveProjectile[] = [];
  private readonly detachedBodies: DetachedCompoundBody[] = [];
  private readonly soundStimuli: SoundStimulus[] = [];
  private readonly scentNodes: ScentNode[] = [];

  // Map, Saves, Quests, Loot Modal State
  private discoveredCells = new Set<string>();
  private discoveredPoiIds = new Set<string>();
  private taggedPoiIds = new Set<string>();
  private townReputation = 0;
  private knownTowns: TownMetadata[] = [];
  private spawnedAbandonedRaiderTowns = new Set<string>();
  private spawnedNpcTownIds = new Set<string>();
  private lodLandmarkCache: { vx: number; vz: number; radius: number; seed: number; items: ReturnType<typeof sampleLandmarksForLod> } | null = null;
  private townRescuePrevAllTrapped = new Map<string, boolean>();
  private hudDirty = false;
  private mapModalOpen = false;
  private cachedDiscoveredCells: string[] = [];
  private cachedDiscoveredCellsCount = -1;
  private cachedEquippedGearHud: EquippedGearLoadout | null = null;
  private cachedGearStatsHud: ReturnType<typeof computeGearStats> | null = null;
  private cachedActiveTrinketsHud: Array<{ id: string; shortTag: string; name: string; color: string; summary: string }> = [];
  private cachedGearHudVersion = -1;
  private cachedGearEnduranceLevel = -1;
  private cachedGearHudKey = '';
  private gearHudVersion = 0;
  private cachedInvSlotsHud: Array<InventorySlotItem | null> = [];
  private cachedInvVersion = -1;
  private invHudVersion = 0;
  private cachedActiveAttKey = '';
  private cachedActiveAttHud: Record<string, string> | undefined = undefined;
  private cachedMpGearKey = '';
  private cachedMpGearSig: ReturnType<typeof serializeNetGearSignature> | undefined = undefined;
  private cachedMpAttKey = '';
  private cachedMpAtt: Record<string, string> | undefined = undefined;
  private readonly cookingSnapCache = new Map<string, { snap: CookingStationState; tick: number }>();
  private cookingSnapTick = 0;
  private cachedHighestCanopyY = 0;
  private waypoint: MapWaypoint | null = null;
  private voxelDeltas: WorldVoxelDelta[] = [];
  private characterProfileId = `char_${Date.now().toString(36)}`;
  private characterName = 'Crash Survivor';
  private worldSlotId = `world_${Date.now().toString(36)}`;
  private worldName = 'Scarred Basin';
  private startingBiome: BiomeId = 'sage_plains';

  private openLootTarget: OpenLootTarget | null = null;
  private openLootRef: { grid: Array<InventorySlotItem | null>; container?: WorldContainer } | null = null;
  private activeNpcDialogue: NpcDialogueState | null = null;
  private seatedOnCouch: { x: number; y: number; z: number; yaw: number } | null = null;

  // Hotbar, Weapons, Tools, Mining & Combat
  private hotbarWheel: HotbarWheelItem[] = [];
  private activeHotbarIndex = 0;
  private selectedBuildBlockId: number = BLOCK_IDS.PINE_LUMBER_WALL;
  private buildShape: BuildShapeMode = 'single';
  private ownedWeaponCodes: string[] = [];
  private ammoReserves: Record<string, number> = {
    rifle3006: 0,
    carbine300blk: 0,
    shotgun12ga: 0,
    pistol9mm: 0,
    rimfire22: 0,
    arrows: 0,
  };
  private weaponsByCode: Record<string, WeaponRuntimeState> = {};

  private kills = 0;
  private collidesWithLootPrompt: string | null = null;
  private bannerMsg: string | null = null;
  private bannerTimer = 0;
  private readonly feedLog: string[] = [];
  private hitstopTimer = 0;
  private trauma = 0;
  private damageFlashTimer = 0;
  private hitMarkerTimer = 0;
  private meleeCooldown = 0;
  private meleeChargeTime = 0;
  private isChargingMelee = false;
  private bowDrawTime = 0;
  private lastSlingshotDrawFactor = 0.85;
  private isDrawingBow = false;
  private miningTargetKey: string | null = null;
  private miningElapsed = 0;
  private miningTotalSec = 0;
  private miningBlockName: string | null = null;
  private sawingAudioAccum = 0;
  private miningAudioAccum = 0;
  private shoveCooldownTimer = 0;
  private shoveAnimTimer = 0;
  private equippedFoodSlotIdx: number | null = null;
  private eatElapsedSec = 0;
  private eatDurationSec = 1.75;
  private corpseCleanupTimer = 0;

  private raiderDetection = 0;
  private raiderAlerted = false;
  private detectionArcs: DirectionalDetectionArc[] = [];
  private attackIndicators: Array<AttackIndicator & { ttl: number; maxTtl: number }> = [];
  private nextAttackIndicatorId = 1;
  private chatterLines: Array<RaiderChatterSubtitle & { ttl: number; maxTtl: number }> = [];
  private bicycles: BicycleEntity[] = [];
  private mountedBikeId: number | null = null;
  private bikeHeadYawOffset = 0;
  private bikeSteerInput = 0;
  private bikeSyncAccum = 0;
  private factionTerritoryState: FactionTerritoryState = createInitialFactionTerritories([], 1337, 0, 0);
  private factionLoreState: FactionLoreState = createInitialFactionLoreState(1337);
  private lastFrontierRegionKey = '';
  private factionLoreTickAccum = 0;
  private factionSquadSpawnAccum = 8;
  private adminGodMode = false;
  private adminInvisible = false;
  private recoilPitchOffset = 0;
  private recoilYawOffset = 0;
  private airdrops: ActiveAirdrop[] = [];
  private distressCaches: ActiveDistressCache[] = [];
  private pdaEventPings: PdaEventPing[] = [];
  private worldEventTimer = 175;
  private readonly airdropMeshes = new Map<
    number,
    { grp: THREE.Group; chuteGrp: THREE.Group; beaconMat: THREE.MeshStandardMaterial }
  >();
  private readonly distressCacheMeshes = new Map<
    number,
    { grp: THREE.Group; beaconMat: THREE.MeshStandardMaterial }
  >();
  private readonly plantedFlags: Array<{
    id: string;
    x: number;
    y: number;
    z: number;
    group: THREE.Group;
    clothMesh: THREE.Mesh;
    texture: THREE.CanvasTexture;
    mat: THREE.MeshStandardMaterial;
  }> = [];
  private airdropCrateGeo: THREE.BoxGeometry | null = null;
  private airdropStrapGeo: THREE.BoxGeometry | null = null;
  private airdropChuteGeo: THREE.SphereGeometry | null = null;
  private airdropCrateMat: THREE.MeshStandardMaterial | null = null;
  private airdropStrapMat: THREE.MeshStandardMaterial | null = null;
  private airdropChuteMat: THREE.MeshStandardMaterial | null = null;
  private airdropSteelMat: THREE.MeshStandardMaterial | null = null;
  private airdropWoodMat: THREE.MeshStandardMaterial | null = null;
  private airdropFlareMat: THREE.MeshStandardMaterial | null = null;
  private tracerSegments: THREE.LineSegments | null = null;
  private readonly tracerPositions = new Float32Array(24 * 2 * 3);
  private readonly tracerColors = new Float32Array(24 * 2 * 3);
  private readonly tracerSlots: Array<{
    active: boolean;
    ttl: number;
    maxTtl: number;
    r: number;
    g: number;
    b: number;
  }> = Array.from({ length: 24 }, () => ({ active: false, ttl: 0, maxTtl: 0.085, r: 1, g: 0.87, b: 0.58 }));
  private tracerCursor = 0;
  private readonly activeGoreGibs: Array<{
    mesh: THREE.Mesh;
    kind: 'head' | 'arm' | 'leg';
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    ry: number;
    ttl: number;
    settled?: boolean;
  }> = [];
  private readonly goreGibPool: Record<'head' | 'arm' | 'leg', THREE.Mesh[]> = {
    head: [],
    arm: [],
    leg: [],
  };
  private readonly goreGibMat = new THREE.MeshStandardMaterial({ color: 0x8a1c17, roughness: 0.62, metalness: 0.06 });
  private readonly goreBoneMat = new THREE.MeshStandardMaterial({ color: 0xd0c6ae, roughness: 0.86 });
  private goreTexturesReady = false;
  private goreFleshTex: THREE.CanvasTexture | null = null;
  private goreBoneTex: THREE.CanvasTexture | null = null;
  private readonly goreHeadGeo = new THREE.BoxGeometry(0.11, 0.09, 0.10);
  private readonly goreArmGeo = new THREE.BoxGeometry(0.085, 0.075, 0.095);
  private readonly goreLegGeo = new THREE.BoxGeometry(0.06, 0.055, 0.10);
  private lastSpacePressMs = 0;
  private activeSearch: {
    key: string;
    label: string;
    durationSec: number;
    elapsedSec: number;
    x: number;
    z: number;
    nextAudioAt: number;
    onComplete: () => void;
  } | null = null;
  private readonly vehicleContainers = new Map<string, WorldContainer>();
  private readonly openedSearchKeys = new Set<string>();
  private inCave = false;
  private caveDripAccum = 1.8;
  private sleepTimer = 0;
  private sleepDuration = 3.2;
  private sleepFadeAlpha = 0;
  private sleepAdvanced = false;
  private respawnBed: BedRespawnPoint | null = null;
  private respawnBedDestroyed = false;
  private mantleTimer = 0;
  private mantleDuration = 0.28;
  private mantleStartX = 0;
  private mantleStartY = 0;
  private mantleStartZ = 0;
  private mantleTargetX = 0;
  private mantleTargetY = 0;
  private mantleTargetZ = 0;
  private npcFootprintAccum = 0;
  private lastLodVx = Number.NaN;
  private lastLodVz = Number.NaN;
  private activeReloadTotal = 1.28;
  private nearBench: WorkstationKind | null = null;
  private preferredDrawerTab: 'equipment' | 'skills' | 'crafting' | 'medical' = 'equipment';
  private interactedBench: { kind: WorkstationKind; x: number; y: number; z: number } | null = null;
  private footstepSoundAccum = 0;
  private geigerAccum = 0;
  private scentAccum = 0;
  private hudAccum = 0;
  private lastHudSig = '';
  private simAccum = 0;
  private sprintToggled = false;
  private uiToggleCallbacks: {
    toggleInventory?: () => void;
    toggleCraft?: () => void;
    toggleMap?: () => void;
    toggleChat?: () => void;
    togglePause?: () => void;
  } | null = null;
  private shadowUpdateAccum = 0;
  private lastShadowPx = Number.NaN;
  private lastShadowPz = Number.NaN;
  private lastShadowYaw = Number.NaN;
  private lastShadowSunSlot = -1;
  private shadowAnchorPos = new THREE.Vector3(Number.NaN, 0, 0);
  private dirtyShadow = true;
  private lastViewportAspect = -1;
  private readonly _sampleGroundYCb = (wx: number, wz: number): number | null =>
    this.world ? this.world.getGroundHeightAt(wx, wz) : null;
  private readonly _sampleWaterYCb = (wx: number, wz: number): number | null => {
    if (!this.world || !this.player) return null;
    const wy = this.world.getWaterSurfaceY(wx, Math.max(this.player.y + 1.5, WATER_LEVEL_VY * VOXEL_SIZE + 2.0), wz, 4.0, true);
    return wy > 0 && Number.isFinite(wy) ? wy : null;
  };
  private swimStrokeTargetSec = 0.56;
  private carHealth = new Map<string, number>();
  private carHitCounts = new Map<string, number>();
  private carAlarms = new Map<string, VehicleAlarmEntry>();
  private explodedCarIds = new Set<string>();
  private pendingScoutWaves: PendingScoutWave[] = [];
  private nextScoutWaveId = 1;
  private activeTownDefense: TownDefenseState | null = null;
  private townInitialNpcCounts = new Map<string, number>();
  private factionTownRep = 0;
  private scripWallet = 40;
  private deathPack: { x: number; y: number; z: number; containerId: string } | null = null;
  private handledDeathPack = false;
  private customTeams: CustomTeamDef[] = loadSavedCustomTeams();
  private activeCustomTeamId: string | null = (() => {
    try {
      return localStorage.getItem('scarred_active_custom_team_v1');
    } catch {
      return null;
    }
  })();
  private deathMessage: string | null = null;
  private deathCamDrop = 0;
  private propsVisDirty = false;
  private propsVisAccum = 0;
  private caveCheckAccum = 0;
  private cachedUnderRoof = false;
  private fpLegsGroundAccum = 0;
  private cachedFpGroundY = 0;
  private lastFpGroundX = Number.NaN;
  private lastFpGroundZ = Number.NaN;
  private lodDirtyFromStream = false;
  private lodRebuildCooldown = 0;
  private streamedColsSinceLodRebuild = 0;
  private lodPendingCtx: {
    cvx: number;
    cvz: number;
    innerR: number;
    nextTier: number;
    maxTierCount: number;
    tierScale: number;
    shadowsEnabled: boolean;
    landmarks: ReturnType<typeof sampleLandmarksForLod>;
  } | null = null;
  private readonly lodTierMeshes: Array<{ ring: THREE.Mesh | null; props: THREE.Mesh | null }> = [];
  private viewmodelFillLight: THREE.PointLight | null = null;
  private parachuteActive = false;
  private parachuteGroup: THREE.Group | null = null;
  private parachuteSwayPhase = 0;
  private parachuteLastBannerAlt = -1;
  private mpStagingActive = false;
  private mpPauseOpen = false;
  private mpStagingWorldName = '';
  private mpStagingOrbitAngle = 0;
  private mpStagingAnchor = { x: 0, y: 60, z: 0 };
  private mountedHitCount = 0;
  private mountedHitDecayTimer = 0;
  private kayakShakeTimer = 0;
  private swimAudioAccum = 0;
  private readonly _muzzleWorldPos = new THREE.Vector3();
  private hudMinimalF1 = false;
  private bootCancelled = false;
  private fpsAvg = 60;
  private frameMsAvg = 16.6;
  private chunkRebuildsThisFrame = 0;
  private lastChunkRebuilds = 0;
  private perfOverlayVisible = false;
  private perfEmitAccum = 0;
  private perfLogAccum = 0;
  private contextLost = false;
  private worldReady = false;
  private simTime = 0;
  private psilocybinPermanentBonus = 0;
  private lastRemeshWeather = { wet: 0, snow: 0 };

  // Input & Half-Life raw look state
  private readonly keys = new Set<string>();
  private jumpJustPressed = false;
  private mouseLeftDown = false;
  private mouseRightDown = false;
  private creativeBreakCooldown = 0;
  private underwaterOverlayMesh!: THREE.Mesh;
  private underwaterShaderMat!: THREE.ShaderMaterial;
  private pointerLocked = false;
  private pointerLockGraceUntil = 0;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private crouchToggled = false;
  private proneToggled = false;
  private currentFov = 76;
  private binocularsActive = false;
  private binocularsZoom = 4;
  private lastWallDist = 5;

  private frameId = 0;
  private disposed = false;
  private lastFrameMs = 0;
  private resizeObserver: ResizeObserver | null = null;

  // Multiplayer client & remote third-person player rigs (unused/null in singleplayer)
  private mpClient: ScarredMpClient | null = null;
  private remotePlayerRenderer!: RemotePlayerRenderer;
  private mpInputAccum = 0;
  private mpSleepRequested = false;
  private mpContainerId: string | null = null;
  private mpPendingJoinLabel = '';
  private mpSuppressNetEmit = false;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    onModalAction?: (
      action: 'toggle_map' | 'toggle_notepad' | 'toggle_drawer' | 'toggle_blocks' | 'close_modals',
    ) => void,
    autostart = false,
    onLoadingProgress?: (p: LoadingProgress) => void,
    onPerfStats?: (s: PerfStats) => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onModalAction = onModalAction;
    this.onLoadingProgress = onLoadingProgress;
    this.onPerfStats = onPerfStats;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.loadSavedSettings();

    this.reportLoading('Engine & shaders', 'Initializing WebGL renderer...', 12);

    const pCfg = this.getPresetConfig(this.settings.graphicsPreset);
    const msaaOn =
      !this.isSoftwareGl &&
      this.settings.antiAliasingMode === 'msaa' &&
      this.settings.upscalerMode === 'off';
    this.bootMsaaEnabled = msaaOn;
    this.bootGraphicsBackend = this.settings.graphicsBackend;
    this.renderer = new THREE.WebGLRenderer({
      antialias: msaaOn,
      powerPreference: this.settings.nvidiaReflex === 'off' ? 'default' : 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    const glCtx = this.renderer.getContext();
    this.detectedRendererName = detectWebGLRendererString(glCtx);
    this.detectedBackendApi = detectBackendFromRendererString(this.detectedRendererName);
    const bridgeForUpscale = getElectronBridge();
    if (bridgeForUpscale?.onUpscalerDownloadProgress) {
      this.unsubUpscalerProgress = bridgeForUpscale.onUpscalerDownloadProgress((progress) => {
        if (this.disposed || !progress) return;
        this.upscalerDownloadProgress = progress;
        if (progress.status) {
          this.nativeUpscalerStatus = progress.status;
        }
        this.onRuntimeInfo?.(this.getRuntimeGraphicsInfo());
      });
    }
    if (bridgeForUpscale?.getUpscalerStatus) {
      void bridgeForUpscale
        .getUpscalerStatus()
        .then((status) => {
          if (!this.disposed && status) {
            this.nativeUpscalerStatus = status;
            this.onRuntimeInfo?.(this.getRuntimeGraphicsInfo());
            this.emitHud();
          }
        })
        .catch(() => {
          // ignore IPC errors in older desktop hosts
        });
    }
    const shadowCfg = resolveShadowConfig(this.settings.shadowQuality, this.settings.shadowDistance);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && shadowCfg.enabled;
    this.renderer.shadowMap.type =
      shadowCfg.type === 'basic'
        ? THREE.BasicShadowMap
        : shadowCfg.type === 'pcf'
          ? THREE.PCFShadowMap
          : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.applyResolutionAndPixelRatio(pCfg.pixelRatioCap);
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.style.outline = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x3b312c);
    this.scene.background = skyColor;
    this.fog = new THREE.FogExp2(0x3b312c, 0.0085);
    this.scene.fog = this.fog;

    // Procedural PBR Image-Based Lighting (PMREM RoomEnvironment) for stable metallic & stone reflections
    const isLowPreset = this.settings.graphicsPreset === 'low';
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = isLowPreset ? null : this.envRenderTarget.texture;
    this.scene.environmentIntensity = isLowPreset ? 0 : 0.18;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      this.settings.fov,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.04,
      520,
    );
    const viewmodelFill = new THREE.PointLight(0xe4be8d, isLowPreset ? 0 : 0.72, 2.3, 1.6);
    viewmodelFill.position.set(0.24, 0.16, -0.08);
    viewmodelFill.visible = !isLowPreset;
    this.viewmodelFillLight = viewmodelFill;
    this.camera.add(viewmodelFill);

    this.playerLight = new THREE.PointLight(0xfff5dc, 0, 18, 1.6);
    this.playerLight.position.set(0.18, -0.1, -0.25);
    this.playerLight.visible = !isLowPreset;
    this.camera.add(this.playerLight);

    this.weaponSpotLight = new THREE.SpotLight(0xfff4d6, 0, 34, Math.PI * 0.21, 0.48, 1.35);
    this.weaponSpotLight.position.set(0.16, -0.06, -0.2);
    this.weaponSpotLight.visible = !isLowPreset;
    this.weaponSpotTarget = new THREE.Object3D();
    this.weaponSpotTarget.position.set(0, -0.02, -12);
    this.camera.add(this.weaponSpotLight);
    this.camera.add(this.weaponSpotTarget);
    this.weaponSpotLight.target = this.weaponSpotTarget;

    this.camera.add(this.viewmodel.root);
    this.pipScope = new PipScopeRenderer(this.isSoftwareGl ? 224 : 384);
    this.viewmodel.setPipLensMaterial(this.pipScope.lensMat);
    // Depth-aware GLSL underwater shader quad attached tightly to camera near plane (strictly visible ONLY below water surface!)
    this.underwaterShaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDepthNorm: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uDepthNorm;
        varying vec2 vUv;
        void main() {
          float depth = clamp(uDepthNorm, 0.0, 1.0);
          vec3 shallowCol = vec3(0.08, 0.38, 0.52);
          vec3 deepCol = vec3(0.015, 0.09, 0.16);
          vec3 baseCol = mix(shallowCol, deepCol, depth);
          // Subtle animated caustic shimmer near top of viewport looking up toward surface
          float wave = sin(vUv.x * 16.0 + uTime * 1.45 + vUv.y * 5.0) * sin(vUv.x * 9.0 - uTime * 1.05);
          float caustic = smoothstep(0.35, 1.0, wave) * smoothstep(0.25, 0.95, vUv.y) * (1.0 - depth * 0.72) * 0.14;
          vec2 c = vUv - 0.5;
          float vig = smoothstep(0.25, 0.92, length(c) * 1.25);
          float alpha = clamp(0.26 + depth * 0.44 + vig * 0.18, 0.0, 0.84);
          vec3 col = baseCol * (1.0 - vig * (0.28 + depth * 0.2)) + vec3(0.22, 0.65, 0.78) * caustic;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const uwGeo = new THREE.PlaneGeometry(0.4, 0.4);
    this.underwaterOverlayMesh = new THREE.Mesh(uwGeo, this.underwaterShaderMat);
    this.underwaterOverlayMesh.position.set(0, 0, -0.075);
    this.underwaterOverlayMesh.renderOrder = 998;
    this.underwaterOverlayMesh.visible = false;
    this.underwaterOverlayMesh.frustumCulled = false;
    this.camera.add(this.underwaterOverlayMesh);

    this.firstPersonLegs = new FirstPersonLegsRig(this.scene);
    this.firstPersonLegs.group.visible = false;
    this.scene.add(this.camera);

    this.hemiLight = new THREE.HemisphereLight(0x92a8b8, 0x4c473d, 0.96);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xf2ead9, 2.55);
    this.sunLight.position.set(110, 42, -48);
    const initShadows = !this.isSoftwareGl && this.settings.shadowsEnabled && pCfg.shadowsDefault;
    this.sunLight.castShadow = initShadows;
    this.sunLight.shadow.mapSize.set(pCfg.shadowRes, pCfg.shadowRes);
    const halfSpan = pCfg.shadowSpan * 0.5;
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.camera.left = -halfSpan;
    this.sunLight.shadow.camera.right = halfSpan;
    this.sunLight.shadow.camera.top = halfSpan;
    this.sunLight.shadow.camera.bottom = -halfSpan;
    this.sunLight.shadow.radius = 1.85;
    this.sunLight.shadow.bias = -0.00028;
    this.sunLight.shadow.normalBias = 0.024;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Fixed pool of 4 reusable world PointLights (replaces 18 always-on lights -> 3x lower PBR fragment cost, zero shader recompiles!)
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xf5a24a, 0, 14, 1.7);
      pl.position.set(0, -200, 0);
      this.scene.add(pl);
      this.worldLightPool.push(pl);
    }

    this.skyAndClouds = new WyomingSkyAndClouds(this.scene);
    this.skyAndClouds.setCloudQuality(this.settings.cloudQuality);

    // 112-tile .wytex RGBA texture atlas + icon previews
    const bin = buildWyomingWytexBinary();
    this.wytexArchive = decodeWytexBinary(bin);
    this.wytexGpu = createWytexGpuResources(this.renderer.capabilities.getMaxAnisotropy());
    registerSharedBlockAtlas({
      albedoTexture: this.wytexGpu.albedoTexture,
      normalTexture: this.wytexGpu.normalTexture,
      roughnessTexture: this.wytexGpu.roughnessTexture,
      atlasCols: ATLAS_COLS,
      atlasRows: ATLAS_ROWS,
      resolveBlockTile: (bid) => ({
        tileId: getBlockCatalogItem(bid)?.voxelBlock?.wytexTileId ?? 0,
        isGlass: Boolean(getBlockTrait(bid)?.isGlass),
      }),
    });
    this.rainPuddles = new RainPuddleSystem(this.scene);
    this.rainPuddles.setConfig(
      this.settings.rainPuddlesEnabled !== false,
      this.settings.weatherQuality ?? 'high',
    );
    this.applyReflectionSettings();
    this.applyLeafMaterialSettings();
    this.wytexGpu.applyTextureFiltering(
      this.settings.textureFiltering,
      this.renderer.capabilities.getMaxAnisotropy(),
    );
    this.syncFxaaPipeline();
    pushDisplaySettingsToElectron(this.settings);
    const eBridge = getElectronBridge();
    if (eBridge) {
      eBridge.isFullscreen?.().then((fs) => {
        this.electronFullscreen = Boolean(fs);
        this.settings.fullscreen = this.electronFullscreen;
        this.emitHud();
      }).catch(() => {});
      this.cleanupElectronFullscreen = eBridge.onFullscreenChange?.((fs) => {
        this.electronFullscreen = Boolean(fs);
        this.settings.fullscreen = this.electronFullscreen;
        this.emitHud();
      }) ?? null;
    }
    for (let t = 0; t < this.wytexArchive.header.tileCount; t++) {
      this.tilePreviews.push(renderWytexTileDataUrl(this.wytexArchive, t, 40));
    }

    this.scene.add(this.terrainGroup);
    this.scene.add(this.lodGroup);
    this.scene.add(this.debrisGroup);

    this.infectedRenderer = new InfectedSceneRenderer(this.scene);
    this.wildlifeRenderer = new WildlifeSceneRenderer(this.scene);
    this.lootRenderer = new WorldLootRenderer(this.scene);
    this.furnitureRenderer = new FurnitureRenderer();
    this.scene.add(this.furnitureRenderer.group);
    this.propsRenderer = new WorldPropsRenderer();
    this.scene.add(this.propsRenderer.group);
    this.raiderRenderer = new RaiderSceneRenderer(this.scene);
    this.npcRenderer = new NpcSceneRenderer(this.scene);
    this.doorRenderer = new DoorSceneRenderer(this.scene);
    this.workbenchRenderer = new WorkbenchSceneRenderer();
    this.scene.add(this.workbenchRenderer.group);
    this.bicycleRenderer = new BicycleSceneRenderer(this.scene);
    this.kayakRenderer = new KayakSceneRenderer(this.scene);
    this.tumbleweedRenderer = new TumbleweedRenderer(this.scene);
    this.remotePlayerRenderer = new RemotePlayerRenderer(this.scene);
    this.localPlayerRig = new PlayerRig({
      seed: 137,
      outfitHex: this.playerOutfitHex,
      appearance: this.playerAppearance,
      gear: null,
      showShadow: true,
    });
    this.localPlayerRig.root.visible = false;
    this.scene.add(this.localPlayerRig.root);
    this.decalManager = new WorldDecalManager(this.scene);
    this.stuckArrows = new StuckArrowManager(this.scene, 96);

    // Builder wireframe & ghost silhouette
    const wireBoxGeo = new THREE.BoxGeometry(VOXEL_SIZE + 0.01, VOXEL_SIZE + 0.01, VOXEL_SIZE + 0.01);
    const wireGeo = new THREE.EdgesGeometry(wireBoxGeo);
    wireBoxGeo.dispose();
    this.buildWireframe = new THREE.LineSegments(
      wireGeo,
      new THREE.LineBasicMaterial({ color: 0xe3b974, transparent: true, opacity: 0.72 }),
    );
    this.buildWireframe.visible = false;
    this.scene.add(this.buildWireframe);

    const ghostGeo = new THREE.BoxGeometry(VOXEL_SIZE - 0.02, VOXEL_SIZE - 0.02, VOXEL_SIZE - 0.02);
    this.buildGhostMatValid = new THREE.MeshBasicMaterial({ color: 0x7bc96f, transparent: true, opacity: 0.28, depthWrite: false });
    this.buildGhostMatBlocked = new THREE.MeshBasicMaterial({ color: 0xd95b52, transparent: true, opacity: 0.34, depthWrite: false });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(ghostGeo, this.buildGhostMatValid);
      m.visible = false;
      this.buildGhostMeshes.push(m);
      this.buildGhostGroup.add(m);
    }
    this.buildGhostGroup.visible = false;
    this.scene.add(this.buildGhostGroup);

    this.buildGhostInstanceMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.buildGhostInstanced = new THREE.InstancedMesh(
      ghostGeo,
      this.buildGhostInstanceMat,
      MAX_BUILD_DRAG_BLOCKS,
    );
    this.buildGhostInstanced.count = 0;
    this.buildGhostInstanced.frustumCulled = false;
    this.buildGhostInstanced.visible = false;
    this.scene.add(this.buildGhostInstanced);

    // Pooled 4-stage pixel-art crack overlay (16x16 NearestFilter, offset along hit face normal, skipped in Creative)
    const crackPatterns: Array<Array<[number, number, number, number]>> = [
      // Stage 1: light hairline fractures
      [[7, 7, 2, 1], [6, 8, 1, 2], [9, 6, 1, 2]],
      // Stage 2: branching cracks
      [[7, 6, 2, 2], [5, 8, 2, 1], [9, 5, 1, 3], [8, 9, 2, 1], [4, 10, 1, 2], [11, 4, 1, 2]],
      // Stage 3: heavy fracture network
      [[6, 6, 3, 2], [4, 7, 2, 2], [9, 4, 2, 3], [8, 9, 2, 3], [3, 10, 2, 2], [11, 3, 2, 2], [6, 11, 2, 2], [11, 10, 2, 2], [2, 3, 2, 1], [12, 7, 2, 1]],
      // Stage 4: near-shatter web
      [[5, 5, 5, 2], [3, 7, 3, 2], [9, 3, 2, 4], [7, 8, 3, 4], [2, 10, 3, 2], [11, 2, 3, 3], [5, 11, 3, 3], [10, 10, 4, 2], [1, 2, 3, 2], [12, 6, 3, 2], [2, 13, 2, 2], [13, 12, 2, 2], [6, 1, 2, 3]],
    ];
    for (let stage = 0; stage < 4; stage++) {
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 16;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, 16, 16);
        for (const [rx, ry, rw, rh] of crackPatterns[stage]) {
          ctx.fillStyle = 'rgba(18, 16, 14, 0.88)';
          ctx.fillRect(rx, ry, rw, rh);
          ctx.fillStyle = 'rgba(240, 232, 214, 0.22)';
          if (rx + 1 < 16 && ry + 1 < 16) ctx.fillRect(rx + 1, ry + 1, Math.max(1, rw - 1), 1);
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      this.crackOverlayTextures.push(tex);
    }
    this.crackOverlayMat = new THREE.MeshBasicMaterial({
      map: this.crackOverlayTextures[0],
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.crackOverlayMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(VOXEL_SIZE + 0.004, VOXEL_SIZE + 0.004),
      this.crackOverlayMat,
    );
    this.crackOverlayMesh.visible = false;
    this.crackOverlayMesh.renderOrder = 3;
    this.scene.add(this.crackOverlayMesh);

    // Instanced particle pool
    const pGeo = new THREE.BoxGeometry(1, 1, 1);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 0.05, gravity: 9.8, colorHex: 0xffffff });
      _m4.makeTranslation(0, -999, 0);
      this.particleMesh.setMatrixAt(i, _m4);
      this.particleMesh.setColorAt(i, _c.setHex(0xffffff));
    }
    this.scene.add(this.particleMesh);

    // Pooled expanding pixel-art water splash foam rings (16x16 NearestFilter hollow square-pixel ring!)
    const ringCanvas = document.createElement('canvas');
    ringCanvas.width = 16;
    ringCanvas.height = 16;
    const rCtx = ringCanvas.getContext('2d');
    if (rCtx) {
      rCtx.clearRect(0, 0, 16, 16);
      rCtx.fillStyle = '#ffffff';
      for (let py = 0; py < 16; py++) {
        for (let px = 0; px < 16; px++) {
          const dx = px - 7.5;
          const dy = py - 7.5;
          const d = Math.hypot(dx, dy);
          if (d >= 5.2 && d <= 7.2) {
            rCtx.fillStyle = d >= 6.1 ? '#ffffff' : 'rgba(220,244,255,0.72)';
            rCtx.fillRect(px, py, 1, 1);
          }
        }
      }
    }
    this.pixelSplashTex = new THREE.CanvasTexture(ringCanvas);
    this.pixelSplashTex.magFilter = THREE.NearestFilter;
    this.pixelSplashTex.minFilter = THREE.NearestFilter;
    this.pixelSplashTex.generateMipmaps = false;
    this.pixelSplashTex.needsUpdate = true;

    this.splashRingGeo = new THREE.PlaneGeometry(0.9, 0.9);
    this.splashRingGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xd9eef7,
        map: this.pixelSplashTex,
        transparent: true,
        opacity: 0,
        alphaTest: 0.08,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.splashRingGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      this.splashRings.push({ active: false, mesh, mat, life: 0, maxLife: 0.65, maxRadius: 1.8 });
    }

    // Capped dark-red pixel-matched blood mist puff pool
    const mistCanvas = document.createElement('canvas');
    mistCanvas.width = 16;
    mistCanvas.height = 16;
    const mCtx = mistCanvas.getContext('2d');
    if (mCtx) {
      mCtx.clearRect(0, 0, 16, 16);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = Math.hypot((x - 7.5) / 7.2, (y - 7.5) / 7.2);
          if (d < 1.0) {
            const hash = (((x * 73 + y * 151) & 15) / 15) * 0.25;
            const alpha = Math.max(0, (1 - d) * (1 - d) * 0.72 + hash * (1 - d));
            mCtx.fillStyle = `rgba(116, 14, 16, ${alpha.toFixed(2)})`;
            mCtx.fillRect(x, y, 1, 1);
          }
        }
      }
    }
    this.bloodMistTex = new THREE.CanvasTexture(mistCanvas);
    this.bloodMistTex.colorSpace = THREE.SRGBColorSpace;
    this.bloodMistTex.magFilter = THREE.NearestFilter;
    this.bloodMistTex.minFilter = THREE.NearestFilter;
    this.bloodMistTex.generateMipmaps = false;
    this.bloodMistTex.needsUpdate = true;
    for (let i = 0; i < MAX_BLOOD_MIST; i++) {
      const mMat = new THREE.SpriteMaterial({
        map: this.bloodMistTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mMat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.bloodMistSlots.push({
        sprite,
        active: false,
        x: 0, y: -999, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 0.4, baseScale: 0.4,
      });
    }

    // Falling conifer needles & textured species-tinted leaf sprites
    const leafCanvas = document.createElement('canvas');
    leafCanvas.width = 16;
    leafCanvas.height = 16;
    const lCtx = leafCanvas.getContext('2d');
    if (lCtx) {
      lCtx.clearRect(0, 0, 16, 16);
      // Crisp pixel-art leaf blade silhouette in white/silver so instanceColor tints cleanly per tree species
      const mask = [
        '0000000010000000',
        '0000001222000000',
        '0000022332200000',
        '0000223233220000',
        '0002233133222000',
        '0002332123322000',
        '0022333133322000',
        '0023321123332000',
        '0023332133322000',
        '0002333133220000',
        '0002232123200000',
        '0000223122000000',
        '0000022120000000',
        '0000001100000000',
        '0000000100000000',
        '0000000000000000',
      ];
      const shades: Record<string, string> = {
        '1': '#b6b6b6',
        '2': '#dedede',
        '3': '#ffffff',
      };
      for (let py = 0; py < 16; py++) {
        const row = mask[py];
        for (let px = 0; px < 16; px++) {
          const ch = row[px];
          if (ch !== '0') {
            lCtx.fillStyle = shades[ch] ?? '#ffffff';
            lCtx.fillRect(px, py, 1, 1);
          }
        }
      }
    }
    const leafTex = new THREE.CanvasTexture(leafCanvas);
    leafTex.magFilter = THREE.NearestFilter;
    leafTex.minFilter = THREE.NearestFilter;
    leafTex.generateMipmaps = false;
    leafTex.colorSpace = THREE.SRGBColorSpace;
    const leafGeo = new THREE.PlaneGeometry(0.16, 0.16);
    const leafMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: leafTex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    this.fallingLeafMesh = new THREE.InstancedMesh(leafGeo, leafMat, MAX_FALLING_LEAVES);
    this.fallingLeafMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fallingLeafMesh.frustumCulled = false;
    for (let i = 0; i < MAX_FALLING_LEAVES; i++) {
      this.fallingLeaves.push({
        active: false, x: 0, y: -999, z: 0, vy: -0.6, phase: 0,
        spinX: 0, spinY: 0, spinZ: 0, rx: 0, ry: 0, rz: 0,
        life: 0, maxLife: 6, size: 1, colorHex: 0x5c7548,
      });
      _m4.makeTranslation(0, -999, 0);
      this.fallingLeafMesh.setMatrixAt(i, _m4);
      this.fallingLeafMesh.setColorAt(i, _c.setHex(0x5c7548));
    }
    this.scene.add(this.fallingLeafMesh);

    // Rain / snow particles
    const precipCount = this.isSoftwareGl ? 320 : 880;
    this.precipPositions = new Float32Array(precipCount * 3);
    for (let i = 0; i < precipCount; i++) {
      this.precipPositions[i * 3] = (Math.random() - 0.5) * 44;
      this.precipPositions[i * 3 + 1] = Math.random() * 18;
      this.precipPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const precipGeo = new THREE.BufferGeometry();
    precipGeo.setAttribute('position', new THREE.BufferAttribute(this.precipPositions, 3));
    const precipMat = new THREE.PointsMaterial({ color: 0xdbe3ea, size: 0.11, transparent: true, opacity: 0.55 });
    this.precipPoints = new THREE.Points(precipGeo, precipMat);
    this.precipPoints.frustumCulled = false;
    this.scene.add(this.precipPoints);

    // Subtle ambient biome wind-borne dust / alpine snow motes
    const ambCount = this.isSoftwareGl ? 64 : 150;
    this.ambientBiomePositions = new Float32Array(ambCount * 3);
    for (let i = 0; i < ambCount; i++) {
      this.ambientBiomePositions[i * 3] = (Math.random() - 0.5) * 32;
      this.ambientBiomePositions[i * 3 + 1] = Math.random() * 10;
      this.ambientBiomePositions[i * 3 + 2] = (Math.random() - 0.5) * 32;
    }
    const ambGeo = new THREE.BufferGeometry();
    ambGeo.setAttribute('position', new THREE.BufferAttribute(this.ambientBiomePositions, 3));
    const ambMat = new THREE.PointsMaterial({
      color: 0xd9b892,
      size: 0.14,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.ambientBiomePoints = new THREE.Points(ambGeo, ambMat);
    this.ambientBiomePoints.frustumCulled = false;
    this.ambientBiomePoints.visible = false;
    this.scene.add(this.ambientBiomePoints);

    this.bindEvents();
    this.audio.setMasterVolume(this.settings.masterVolume);

    // Boot initial world across real progress stages so the loading bar paints smoothly before first frame
    void this.bootInitialWorldStaged(autostart);
  }

  private reportLoading(stage: string, detail: string, progress: number, done = false): void {
    this.onLoadingProgress?.({ stage, detail, progress: Math.max(0, Math.min(100, progress)), done });
  }

  private nextPaintTick(): Promise<void> {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => window.setTimeout(resolve, 0));
      } else {
        window.setTimeout(resolve, 0);
      }
    });
  }

  cancelLoadingToTitle(): void {
    this.bootCancelled = true;
    this.worldReady = true;
    this.mode = 'title';
    this.reportLoading('Cancelled', '', 100, true);
    this.emitHud();
  }

  private async bootInitialWorldStaged(autostart: boolean): Promise<void> {
    try {
      this.reportLoading('Textures & atmosphere', 'Building terrain material atlas...', 26);
      await this.nextPaintTick();
      if (this.disposed || this.bootCancelled) return;

      this.reportLoading('World & landmarks', 'Generating terrain, rivers & dry sites...', 48);
      await this.nextPaintTick();
      if (this.disposed || this.bootCancelled) return;

      this.setupWorldSession(
        {
          seed: 430720,
          weatherPreset: 'clear',
          startingBiome: 'sage_plains',
          playMode: 'survival',
          characterName: 'Survivor',
          worldName: 'Ashfall Sector',
        },
        true,
      );
      if (this.disposed || this.bootCancelled) return;

      this.reportLoading('Nearby chunks', 'Meshing spawn area & horizon rings...', 74);
      await this.nextPaintTick();
      if (this.disposed || this.bootCancelled) return;

      // Fast playable radius first; outer ring streams in background while playing
      this.remeshNearbyPlayableChunks(this.isSoftwareGl ? 34 : 46);
      this.updateDistantLodRings(true);
      this.syncWorldPointLights(true);
      this.syncCampfireMeshes(true);
      this.furnitureRenderer.updateVisibility(this.isSubchunkReadyForProps);
      this.propsRenderer.updateVisibility(this.isSubchunkReadyForProps);

      this.reportLoading('Shader warmup', 'Precompiling materials for smooth FPS...', 92);
      await this.nextPaintTick();
      if (this.disposed || this.bootCancelled) return;

      if (!this.isSoftwareGl) {
        try {
          this.renderer.compile(this.scene, this.camera);
        } catch {
          // Ignore headless compile errors
        }
      }

      if (autostart && !this.bootCancelled) {
        this.mode = 'playing';
        this.audio.stopTitleMusic();
      }
      this.worldReady = true;
      this.emitHud();
      this.reportLoading('Ready', 'Entering SCARRED', 100, true);
      this.lastFrameMs = performance.now();
      this.loop(this.lastFrameMs);
    } catch (err) {
      console.error('[BOOT ERROR]', err);
      this.worldReady = true;
      this.emitHud();
      this.reportLoading('Ready', '', 100, true);
    }
  }

  async previewTitleEnvironment(
    biome: BiomeId,
    weatherPreset: WeatherPreset,
    onProgress?: (pct: number, label: string) => void,
  ): Promise<void> {
    if (this.disposed || this.mode !== 'title') return;
    if (this.titlePreviewBiome === biome && this.titlePreviewWeather === weatherPreset && this.worldReady) {
      return;
    }
    const seq = ++this.titlePreviewSeq;
    const biomeChanged = biome !== this.titlePreviewBiome || !this.genWorld;
    this.titlePreviewBiome = biome;
    this.titlePreviewWeather = weatherPreset;

    try {
      if (!biomeChanged && this.climate) {
        onProgress?.(35, 'Updating sky & weather…');
        await this.nextPaintTick();
        if (this.disposed || this.mode !== 'title' || seq !== this.titlePreviewSeq) return;
        applyWeatherPreset(this.climate, weatherPreset, true);
        const moon = getMoonPhase(this.climate.dayCount);
        this.skyAndClouds.update(
          0.016,
          this.climate,
          this.camera.position,
          this.sunLight,
          this.hemiLight,
          this.fog,
          this.scene.background as THREE.Color,
          moon,
        );
        this.updateToneMappingExposure(0.016);
        this.forceRenderOnce = true;
        onProgress?.(100, 'Environment ready');
        return;
      }

      onProgress?.(18, `Generating ${BIOME_LABELS[biome] ?? 'environment'}…`);
      await this.nextPaintTick();
      if (this.disposed || this.mode !== 'title' || seq !== this.titlePreviewSeq) return;

      this.setupWorldSession(
        {
          seed: 430720,
          weatherPreset,
          startingBiome: biome,
          playMode: 'survival',
          characterName: 'Survivor',
          worldName: 'Ashfall Sector',
        },
        true,
      );
      this.cachedHighestCanopyY = -1;
      onProgress?.(54, 'Building terrain & foliage…');
      await this.nextPaintTick();
      if (this.disposed || this.mode !== 'title' || seq !== this.titlePreviewSeq) return;

      this.remeshNearbyPlayableChunks(this.isSoftwareGl ? 28 : 38);
      onProgress?.(82, 'Updating horizon & lighting…');
      await this.nextPaintTick();
      if (this.disposed || this.mode !== 'title' || seq !== this.titlePreviewSeq) return;

      this.updateDistantLodRings(true);
      this.syncWorldPointLights(true);
      this.syncCampfireMeshes(true);
      this.furnitureRenderer.updateVisibility(this.isSubchunkReadyForProps);
      this.propsRenderer.updateVisibility(this.isSubchunkReadyForProps);
      const moon = getMoonPhase(this.climate.dayCount);
      this.skyAndClouds.update(
        0.016,
        this.climate,
        this.camera.position,
        this.sunLight,
        this.hemiLight,
        this.fog,
        this.scene.background as THREE.Color,
        moon,
        this.camera.position,
      );
      this.updateToneMappingExposure(0.016);
      this.forceRenderOnce = true;
      onProgress?.(100, 'Environment ready');
    } catch (err) {
      console.error('[TITLE PREVIEW ERROR]', err);
      onProgress?.(100, '');
    }
  }

  private getPresetConfig(preset: GraphicsPreset): {
    pixelRatioCap: number;
    shadowsDefault: boolean;
    shadowRes: number;
    shadowSpan: number;
    defaultRenderDist: number;
    cloudQuality: 'off' | 'low' | 'medium' | 'high';
    maxWorldLights: number;
    cutoutShadowDistSq: number;
  } {
    switch (preset) {
      case 'low':
        return {
          pixelRatioCap: 1.0,
          shadowsDefault: false,
          shadowRes: 512,
          shadowSpan: 64,
          defaultRenderDist: 4,
          cloudQuality: 'low',
          maxWorldLights: 2,
          cutoutShadowDistSq: 0,
        };
      case 'medium':
        return {
          pixelRatioCap: 1.1,
          shadowsDefault: true,
          shadowRes: 1024,
          shadowSpan: 68,
          defaultRenderDist: 5,
          cloudQuality: 'medium',
          maxWorldLights: 3,
          cutoutShadowDistSq: 14 * 14,
        };
      case 'ultra':
        return {
          pixelRatioCap: 1.4,
          shadowsDefault: true,
          shadowRes: 2048,
          shadowSpan: 88,
          defaultRenderDist: 8,
          cloudQuality: 'high',
          maxWorldLights: 4,
          cutoutShadowDistSq: 26 * 26,
        };
      case 'high':
      default:
        return {
          pixelRatioCap: 1.25,
          shadowsDefault: true,
          shadowRes: 1024,
          shadowSpan: 76,
          defaultRenderDist: 6,
          cloudQuality: 'high',
          maxWorldLights: 4,
          cutoutShadowDistSq: 20 * 20,
        };
    }
  }

  private loadSavedSettings(): void {
    try {
      const raw =
        localStorage.getItem(SETTINGS_STORAGE_KEY) ||
        localStorage.getItem(LEGACY_SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GameSettings> & Record<string, unknown>;
        this.settings = migrateLegacySettings(parsed);
      } else {
        this.settings = migrateLegacySettings({});
      }
    } catch {
      this.settings = migrateLegacySettings({});
    }
  }

  private persistSettings(): void {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore
    }
  }

  private applyResolutionAndPixelRatio(presetCap?: number): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w < 2 || h < 2) return;
    const effectivePresetCap = presetCap ?? resolvePresetBundle(this.settings.graphicsPreset).pixelRatioCap;
    const ratio = resolveEffectivePixelRatio(
      window.devicePixelRatio || 1,
      w,
      h,
      this.settings.resolutionPreset,
      this.settings.resolutionScale,
      this.settings.antiAliasingMode,
      this.isSoftwareGl,
      effectivePresetCap,
    );
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h);
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    if (this.fxaaComposer) {
      this.fxaaComposer.setPixelRatio(ratio);
      this.fxaaComposer.setSize(w, h);
      const bufW = Math.max(1, Math.floor(w * ratio));
      const bufH = Math.max(1, Math.floor(h * ratio));
      if (this.fxaaPass) {
        this.fxaaPass.material.uniforms.resolution.value.set(1 / bufW, 1 / bufH);
      }
      if (this.celShadePass) {
        this.celShadePass.material.uniforms.resolution.value.set(1 / bufW, 1 / bufH);
      }
      if (this.rtgiPass) {
        this.rtgiPass.material.uniforms.resolution.value.set(1 / bufW, 1 / bufH);
      }
      if (this.ssrPass) {
        this.ssrPass.material.uniforms.resolution.value.set(1 / bufW, 1 / bufH);
      }
      if (this.bloomPass) {
        this.bloomPass.setSize(bufW, bufH);
      }
      if (this.ssaoPass) {
        this.ssaoPass.setSize(Math.max(1, Math.floor(bufW * 0.5)), Math.max(1, Math.floor(bufH * 0.5)));
      }
      if (this.smaaPass) {
        this.smaaPass.setSize(bufW, bufH);
      }
    }
  }

  private hasActivePostComposer(): boolean {
    if (this.isSoftwareGl) return false;
    const pp = resolvePostProcessConfig(this.settings, this.isSoftwareGl);
    const aa = this.settings.antiAliasingMode;
    const wantPostAa =
      (aa === 'fxaa' || aa === 'smaa' || aa === 'smaa2x') &&
      this.settings.upscalerMode !== 'fsr';
    const wantCel = Boolean(this.settings.celShadingEnabled);
    return (
      wantPostAa ||
      wantCel ||
      pp.bloomEnabled ||
      pp.rtgiStrength > 0 ||
      pp.rayTracedLightingEnabled ||
      pp.ssrEnabled ||
      pp.aoEnabled
    );
  }

  private disposeFxaaComposer(): void {
    const passes = [this.ssaoPass, this.rtgiPass, this.ssrPass, this.bloomPass, this.celShadePass, this.fxaaPass, this.smaaPass];
    for (let i = 0; i < passes.length; i++) {
      const p = passes[i] as { dispose?: () => void } | null;
      try { p?.dispose?.(); } catch { /* ignore */ }
    }
    if (this.fxaaComposer) {
      try { this.fxaaComposer.dispose(); } catch { /* ignore */ }
    }
    this.fxaaComposer = null;
    this.ssaoPass = null;
    this.rtgiPass = null;
    this.ssrPass = null;
    this.bloomPass = null;
    this.celShadePass = null;
    this.fxaaPass = null;
    this.smaaPass = null;
  }

  private syncFxaaPipeline(): void {
    const pp = resolvePostProcessConfig(this.settings, this.isSoftwareGl);
    const aa = this.settings.antiAliasingMode;
    const upscalerOn = this.settings.upscalerMode === 'fsr';
    const wantFxaa = aa === 'fxaa' && !upscalerOn && !this.isSoftwareGl;
    const wantSmaa = (aa === 'smaa' || aa === 'smaa2x') && !upscalerOn && !this.isSoftwareGl;
    const wantCel = Boolean(this.settings.celShadingEnabled) && !this.isSoftwareGl;
    const wantBloom = pp.bloomEnabled && !this.isSoftwareGl;
    const wantRtgi = (pp.rtgiStrength > 0 || pp.rayTracedLightingEnabled) && !this.isSoftwareGl;
    const wantSsr = pp.ssrEnabled && !this.isSoftwareGl;
    const wantAo = pp.aoEnabled && !this.isSoftwareGl;
    if (!wantFxaa && !wantSmaa && !wantCel && !wantBloom && !wantRtgi && !wantSsr && !wantAo) {
      if (this.fxaaComposer) {
        this.disposeFxaaComposer();
      }
      return;
    }
    // Rebuild lazily only when missing or when a newly enabled heavy pass hasn't been constructed yet
    const needsHeavyRebuild =
      Boolean(this.fxaaComposer) &&
      ((wantAo && !this.ssaoPass) || (wantBloom && !this.bloomPass) || (wantSmaa && !this.smaaPass));
    if (needsHeavyRebuild) {
      this.disposeFxaaComposer();
    }
    if (!this.fxaaComposer) {
      const size = new THREE.Vector2();
      this.renderer.getSize(size);
      const initW = Math.max(2, Math.floor(size.x || 1280));
      const initH = Math.max(2, Math.floor(size.y || 720));
      const composer = new EffectComposer(this.renderer);
      const renderPass = new RenderPass(this.scene, this.camera);

      // Linear-space Ambient Occlusion (lazy — only allocated when AO is enabled!)
      const ssaoPass = wantAo
        ? new SSAOPass(
            this.scene,
            this.camera,
            Math.max(1, Math.floor(initW * 0.5)),
            Math.max(1, Math.floor(initH * 0.5)),
          )
        : null;
      if (ssaoPass) {
        ssaoPass.output = SSAOPass.OUTPUT.Default;
        ssaoPass.kernelRadius = pp.aoKernelRadius || 6.0;
        ssaoPass.minDistance = pp.aoMinDistance;
        ssaoPass.maxDistance = pp.aoMaxDistance;
        ssaoPass.copyMaterial.fragmentShader = /* glsl */ `
          uniform float opacity;
          uniform sampler2D tDiffuse;
          varying vec2 vUv;
          void main() {
            vec4 texel = texture2D(tDiffuse, vUv);
            float ao = clamp(texel.r, 0.0, 1.0);
            float softAo = mix(1.0, pow(ao, 0.72), opacity);
            gl_FragColor = vec4(vec3(clamp(softAo, 0.56, 1.0)), 1.0);
          }
        `;
        ssaoPass.copyMaterial.uniforms.opacity.value =
          this.settings.ambientOcclusionMode === 'gtao' ? 0.52 : 0.38;
        ssaoPass.copyMaterial.needsUpdate = true;
        const origSsaoRender = ssaoPass.render.bind(ssaoPass);
        ssaoPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
          const hideLocalRig = this.cameraMode === 'first' && Boolean(this.localPlayerRig?.root.visible);
          if (hideLocalRig && this.localPlayerRig) {
            this.localPlayerRig.root.visible = false;
          }
          try {
            origSsaoRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
          } finally {
            if (hideLocalRig && this.localPlayerRig) {
              this.localPlayerRig.root.visible = true;
            }
          }
        };
      }

      // Linear-space Screen-Space Indirect Bounce / RTGI + Hardware-GPU Ray-Traced Sun & Point Lighting
      const rtgiShader = {
        uniforms: {
          tDiffuse: { value: null },
          resolution: { value: new THREE.Vector2(1 / initW, 1 / initH) },
          strength: { value: pp.rtgiStrength },
          radiusPx: { value: pp.rtgiRadiusPx },
          skyTint: { value: new THREE.Color(0x9ab8d4) },
          groundTint: { value: new THREE.Color(0x7c6852) },
          uRayTraceOn: { value: pp.rayTracedLightingEnabled ? 1.0 : 0.0 },
          uSunScreenPos: { value: new THREE.Vector2(0.5, 0.72) },
          uSunColor: { value: new THREE.Color(0xffe6bd) },
          uSunStrength: { value: 0.0 },
          uPointCount: { value: 0 },
          uPointPos: {
            value: [
              new THREE.Vector2(-2, -2),
              new THREE.Vector2(-2, -2),
              new THREE.Vector2(-2, -2),
              new THREE.Vector2(-2, -2),
            ],
          },
          uPointCol: {
            value: [
              new THREE.Color(0x000000),
              new THREE.Color(0x000000),
              new THREE.Color(0x000000),
              new THREE.Color(0x000000),
            ],
          },
          uPointRad: { value: [0, 0, 0, 0] },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform vec2 resolution;
          uniform float strength;
          uniform float radiusPx;
          uniform vec3 skyTint;
          uniform vec3 groundTint;
          uniform float uRayTraceOn;
          uniform vec2 uSunScreenPos;
          uniform vec3 uSunColor;
          uniform float uSunStrength;
          uniform int uPointCount;
          uniform vec2 uPointPos[4];
          uniform vec3 uPointCol[4];
          uniform float uPointRad[4];
          varying vec2 vUv;
          float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
          void main() {
            vec4 base = texture2D(tDiffuse, vUv);
            if (strength <= 0.001 && uRayTraceOn <= 0.001) {
              gl_FragColor = base;
              return;
            }
            float baseL = luma(base.rgb);
            vec3 outCol = base.rgb;

            // 1) Indirect GI bounce ring (linear HDR)
            if (strength > 0.001) {
              vec2 stepUv = resolution * max(1.0, radiusPx);
              vec3 acc = vec3(0.0);
              float wSum = 0.0;
              vec2 offs[8];
              offs[0] = vec2( 1.0,  0.0);
              offs[1] = vec2(-1.0,  0.0);
              offs[2] = vec2( 0.0,  1.0);
              offs[3] = vec2( 0.0, -1.0);
              offs[4] = vec2( 0.72,  0.72);
              offs[5] = vec2(-0.72,  0.72);
              offs[6] = vec2( 0.72, -0.72);
              offs[7] = vec2(-0.72, -0.72);
              for (int i = 0; i < 8; i++) {
                vec3 s = texture2D(tDiffuse, clamp(vUv + offs[i] * stepUv, 0.001, 0.999)).rgb;
                float sL = luma(s);
                float brightW = smoothstep(0.05, 0.95, sL) * 1.15 + 0.15;
                float simW = exp(-abs(sL - baseL) * 1.35);
                float w = brightW * simW;
                acc += s * w;
                wSum += w;
              }
              vec3 indirect = wSum > 0.001 ? acc / wSum : base.rgb;
              vec3 hemi = mix(groundTint, skyTint, clamp(vUv.y, 0.0, 1.0));
              float shadowMask = clamp(1.0 - smoothstep(0.12, 0.95, baseL), 0.15, 1.0);
              vec3 bounce = mix(indirect, indirect * hemi * 1.35, 0.35);
              outCol += bounce * strength * shadowMask * 0.42;
            }

            // 2) Hardware-GPU screen-space ray-marched lighting from Sun & live PointLights
            if (uRayTraceOn > 0.5) {
              if (uSunStrength > 0.005) {
                vec2 toSun = uSunScreenPos - vUv;
                float dist = length(toSun);
                vec2 dir = dist > 0.0005 ? toSun / dist : vec2(0.0, 1.0);
                float marchLen = min(dist, 0.42);
                float vis = 0.0;
                float wAcc = 0.0;
                for (int s = 1; s <= 10; s++) {
                  float f = float(s) / 10.0;
                  vec2 sp = clamp(vUv + dir * marchLen * f, 0.001, 0.999);
                  float sl = luma(texture2D(tDiffuse, sp).rgb);
                  float w = 1.0 - f * 0.65;
                  vis += smoothstep(0.32, 1.15, sl) * w;
                  wAcc += w;
                }
                float shaft = (vis / max(wAcc, 0.001)) * exp(-dist * 1.55);
                float sunHalo = exp(-dist * 4.2) * 0.32;
                outCol += uSunColor * (shaft * 0.16 + sunHalo * 0.12) * uSunStrength;
              }
              // Live world point lights (campfires, streetlights, bunker/house lamps)
              for (int i = 0; i < 4; i++) {
                if (i >= uPointCount) break;
                vec2 lp = uPointPos[i];
                if (lp.x < -0.5 || lp.x > 1.5 || lp.y < -0.5 || lp.y > 1.5) continue;
                vec2 d = lp - vUv;
                float dist = length(d);
                float rad = max(0.06, uPointRad[i]);
                if (dist > rad * 2.2) continue;
                // Short 4-tap occlusion ray toward the light source
                float occ = 1.0;
                for (int t = 1; t <= 4; t++) {
                  float ft = float(t) / 4.5;
                  vec2 sp = clamp(vUv + d * ft, 0.001, 0.999);
                  float sl = luma(texture2D(tDiffuse, sp).rgb);
                  if (sl < baseL * 0.35 && baseL > 0.06) occ *= 0.72;
                }
                float atten = pow(clamp(1.0 - dist / (rad * 2.2), 0.0, 1.0), 2.2);
                outCol += uPointCol[i] * atten * occ * 0.24;
              }
            }

            gl_FragColor = vec4(max(outCol, 0.0), base.a);
          }
        `,
      };
      const rtgiPass = new ShaderPass(rtgiShader);

      // Linear-space Screen-Space Reflections (SSR) pass for wet surfaces, water, puddles & metallic/gloss angles
      const ssrShader = {
        uniforms: {
          tDiffuse: { value: null },
          resolution: { value: new THREE.Vector2(1 / initW, 1 / initH) },
          strength: { value: 0.42 },
          wetness: { value: 0.0 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform vec2 resolution;
          uniform float strength;
          uniform float wetness;
          varying vec2 vUv;
          float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
          void main() {
            vec4 base = texture2D(tDiffuse, vUv);
            if (strength <= 0.001) {
              gl_FragColor = base;
              return;
            }
            // Focus SSR on lower-hemisphere glossy/wet/water/puddle pixels and steep Fresnel angles
            float floorMask = smoothstep(0.58, 0.14, vUv.y);
            float baseL = luma(base.rgb);
            float chroma = max(base.r, max(base.g, base.b)) - min(base.r, min(base.g, base.b));
            float coolWater = clamp((base.b - base.r) * 2.4 + 0.15, 0.0, 1.0);
            float specHint = smoothstep(0.22, 0.92, baseL) * 0.45 + coolWater * 0.42 + wetness * 0.55;
            float reflMask = clamp(floorMask * specHint * (0.65 + (1.0 - chroma) * 0.35), 0.0, 1.0);
            if (reflMask < 0.02) {
              gl_FragColor = base;
              return;
            }
            // Vertical mirrored screen-space ray march with subtle micro-ripple jitter
            vec2 reflUv = vec2(vUv.x, clamp(1.0 - vUv.y * 0.96, 0.02, 0.98));
            vec3 reflAcc = vec3(0.0);
            float wSum = 0.0;
            for (int i = 0; i < 6; i++) {
              float fi = float(i) - 2.5;
              vec2 tap = clamp(reflUv + vec2(fi * resolution.x * 1.4, -abs(fi) * resolution.y * 2.2), 0.002, 0.998);
              vec3 s = texture2D(tDiffuse, tap).rgb;
              float w = 1.0 - abs(fi) * 0.18;
              reflAcc += s * w;
              wSum += w;
            }
            vec3 reflCol = reflAcc / max(wSum, 0.001);
            // Fresnel weighting (stronger reflections near horizon & on darker wet/water surfaces)
            float fresnel = pow(clamp(1.0 - abs(vUv.y - 0.5) * 1.65, 0.15, 1.0), 1.6);
            float mixAmt = clamp(reflMask * fresnel * strength * 0.44, 0.0, 0.42);
            gl_FragColor = vec4(mix(base.rgb, max(base.rgb, reflCol), mixAmt), base.a);
          }
        `,
      };
      const ssrPass = new ShaderPass(ssrShader);

      // Linear-space UnrealBloomPass (lazy — only allocated when bloom is enabled!)
      const bloomPass = wantBloom
        ? new UnrealBloomPass(
            new THREE.Vector2(initW, initH),
            pp.bloomStrength,
            pp.bloomRadius,
            pp.bloomThreshold,
          )
        : null;

      const outputPass = new OutputPass();
      // Crisp, unmistakably stylized Cel-Shading + Sobel Ink Outlines (runs in display sRGB space after OutputPass)
      const celShader = {
        uniforms: {
          tDiffuse: { value: null },
          resolution: { value: new THREE.Vector2(1 / initW, 1 / initH) },
          strength: { value: 1.0 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform vec2 resolution;
          uniform float strength;
          varying vec2 vUv;
          float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
          void main() {
            vec4 base = texture2D(tDiffuse, vUv);
            vec2 px = resolution * 1.25;
            vec3 cL = texture2D(tDiffuse, clamp(vUv - vec2(px.x, 0.0), 0.001, 0.999)).rgb;
            vec3 cR = texture2D(tDiffuse, clamp(vUv + vec2(px.x, 0.0), 0.001, 0.999)).rgb;
            vec3 cD = texture2D(tDiffuse, clamp(vUv - vec2(0.0, px.y), 0.001, 0.999)).rgb;
            vec3 cU = texture2D(tDiffuse, clamp(vUv + vec2(0.0, px.y), 0.001, 0.999)).rgb;

            // Gentle 8-step quantized luminance banding (readable, natural cel style)
            float lum = luma(base.rgb);
            float qSteps = 7.5;
            float banded = floor(lum * qSteps + 0.5) / qSteps;
            // Lift shadow floor so dark areas never crush to harsh black bands
            banded = max(banded, lum * 0.62);
            float ratio = lum > 0.003 ? mix(1.0, banded / lum, 0.42 * strength) : 1.0;
            vec3 col = clamp(base.rgb * ratio, 0.0, 1.0);

            // Subtle saturation lift for cohesive stylized tone
            float newLum = luma(col);
            col = clamp(mix(vec3(newLum), col, 1.07), 0.0, 1.0);

            // Soft warm ink outlines only along strong silhouettes
            float gx = length(cR - cL) + abs(luma(cR) - luma(cL)) * 0.65;
            float gy = length(cU - cD) + abs(luma(cU) - luma(cD)) * 0.65;
            float edge = smoothstep(0.18, 0.42, sqrt(gx * gx + gy * gy));
            vec3 ink = vec3(0.08, 0.065, 0.06);
            col = mix(col, ink, edge * 0.36 * strength);
            gl_FragColor = vec4(col, base.a);
          }
        `,
      };
      const celPass = new ShaderPass(celShader);
      const fxaaPass = new ShaderPass(FXAAShader);
      const smaaPass = wantSmaa ? new SMAAPass() : null;

      composer.addPass(renderPass);
      if (ssaoPass) composer.addPass(ssaoPass);
      composer.addPass(rtgiPass);
      composer.addPass(ssrPass);
      if (bloomPass) composer.addPass(bloomPass);
      composer.addPass(outputPass);
      composer.addPass(celPass);
      composer.addPass(fxaaPass);
      if (smaaPass) composer.addPass(smaaPass);

      this.fxaaComposer = composer;
      this.ssaoPass = ssaoPass;
      this.rtgiPass = rtgiPass;
      this.ssrPass = ssrPass;
      this.bloomPass = bloomPass;
      this.celShadePass = celPass;
      this.fxaaPass = fxaaPass;
      this.smaaPass = smaaPass;
    }

    if (this.ssaoPass) {
      this.ssaoPass.enabled = wantAo;
      this.ssaoPass.kernelRadius = pp.aoKernelRadius || 6.0;
      this.ssaoPass.minDistance = pp.aoMinDistance;
      this.ssaoPass.maxDistance = pp.aoMaxDistance;
      this.ssaoPass.copyMaterial.uniforms.opacity.value =
        this.settings.ambientOcclusionMode === 'gtao' ? 0.52 : 0.38;
    }
    if (this.rtgiPass) {
      this.rtgiPass.enabled = wantRtgi;
      this.rtgiPass.material.uniforms.strength.value = pp.rtgiStrength;
      this.rtgiPass.material.uniforms.radiusPx.value = pp.rtgiRadiusPx;
      this.rtgiPass.material.uniforms.uRayTraceOn.value = pp.rayTracedLightingEnabled ? 1.0 : 0.0;
    }
    if (this.ssrPass) {
      this.ssrPass.enabled = wantSsr;
    }
    if (this.bloomPass) {
      this.bloomPass.enabled = wantBloom;
      this.bloomPass.strength = pp.bloomStrength;
      this.bloomPass.radius = pp.bloomRadius;
      this.bloomPass.threshold = pp.bloomThreshold;
    }
    if (this.celShadePass) this.celShadePass.enabled = wantCel;
    if (this.fxaaPass) this.fxaaPass.enabled = wantFxaa;
    if (this.smaaPass) this.smaaPass.enabled = wantSmaa;
    this.applyResolutionAndPixelRatio();
  }

  /** Plays a subtle Rust-style metallic detent click for builder menu tabs, categories, and pages. */
  playUiMenuClick(variant: 'category' | 'tab' | 'page' = 'tab'): void {
    this.audio.playRustMenuClick(variant);
  }

  private applyReflectionSettings(): void {
    const isLowPreset = this.settings.graphicsPreset === 'low';
    const refl = resolveReflectionConfig(this.settings.reflectionQuality);
    if (this.envRenderTarget) {
      this.scene.environment = !isLowPreset && refl.envEnabled ? this.envRenderTarget.texture : null;
    }
    this.scene.environmentIntensity = isLowPreset ? 0 : refl.envIntensity;
    if (this.viewmodelFillLight) {
      this.viewmodelFillLight.visible = !isLowPreset;
      this.viewmodelFillLight.intensity = isLowPreset ? 0 : 0.72;
    }
    if (this.playerLight) this.playerLight.visible = !isLowPreset;
    if (this.weaponSpotLight) this.weaponSpotLight.visible = !isLowPreset;
    if (this.wytexGpu) {
      this.wytexGpu.waterMaterial.envMapIntensity = refl.waterEnvIntensity;
      this.wytexGpu.glassMaterial.envMapIntensity = refl.glassEnvIntensity;
    }
  }

  private applyLeafMaterialSettings(): void {
    const leafCfg = resolveLeafConfig(this.settings.leafQuality);
    if (this.wytexGpu && this.wytexGpu.cutoutMaterial.alphaTest !== leafCfg.cutoutAlphaTest) {
      this.wytexGpu.cutoutMaterial.alphaTest = leafCfg.cutoutAlphaTest;
      this.wytexGpu.cutoutMaterial.needsUpdate = true;
    }
    if (this.fallingLeafMesh) {
      this.fallingLeafMesh.visible = leafCfg.maxActiveLeaves > 0;
    }
  }

  private applyShadowSettings(): void {
    const shadowCfg = resolveShadowConfig(this.settings.shadowQuality, this.settings.shadowDistance);
    const useShadows = !this.isSoftwareGl && shadowCfg.enabled;
    this.renderer.shadowMap.enabled = useShadows;
    this.sunLight.castShadow = useShadows;
    const desiredType =
      shadowCfg.type === 'basic'
        ? THREE.BasicShadowMap
        : shadowCfg.type === 'pcf'
          ? THREE.PCFShadowMap
          : THREE.PCFSoftShadowMap;
    if (this.renderer.shadowMap.type !== desiredType) {
      this.renderer.shadowMap.type = desiredType;
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    const halfSpan = shadowCfg.span * 0.5;
    this.sunLight.shadow.camera.left = -halfSpan;
    this.sunLight.shadow.camera.right = halfSpan;
    this.sunLight.shadow.camera.top = halfSpan;
    this.sunLight.shadow.camera.bottom = -halfSpan;
    this.sunLight.shadow.camera.far = Math.max(240, shadowCfg.span * 2.2);
    this.sunLight.shadow.camera.updateProjectionMatrix();
    if (this.sunLight.shadow.mapSize.x !== shadowCfg.mapSize) {
      this.sunLight.shadow.mapSize.set(shadowCfg.mapSize, shadowCfg.mapSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    // Update existing subchunk shadow casting flags live when shadow/leaf quality changes
    const leafCfg = resolveLeafConfig(this.settings.leafQuality);
    const effectiveCutoutDistSq = Math.min(shadowCfg.cutoutDistSq, leafCfg.cutoutShadowDistCapSq);
    const px = this.player ? this.player.x : 0;
    const pz = this.player ? this.player.z : 0;
    for (const bundle of this.subchunkMeshes.values()) {
      const distSq = (bundle.centerX - px) ** 2 + (bundle.centerZ - pz) ** 2;
      if (bundle.solid) bundle.solid.castShadow = useShadows && distSq <= shadowCfg.solidDistSq;
      if (bundle.cutout) bundle.cutout.castShadow = useShadows && effectiveCutoutDistSq > 0 && distSq <= effectiveCutoutDistSq;
    }
    this.lastShadowCullX = NaN;
    this.dirtyShadow = true;
    this.renderer.shadowMap.needsUpdate = useShadows;
  }

  getRuntimeGraphicsInfo(): RuntimeGraphicsInfo {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.getDrawingBufferSize(this.fsrBufSizeScratch);
    const restartReasons: string[] = [];
    if (this.settings.graphicsBackend !== this.bootGraphicsBackend) {
      restartReasons.push('Renderer API');
    }
    const wantMsaa = !this.isSoftwareGl && this.settings.antiAliasingMode === 'msaa';
    if (wantMsaa !== this.bootMsaaEnabled) {
      restartReasons.push('MSAA context');
    }
    const nativeDlssDll = Boolean(this.nativeUpscalerStatus?.dlss4.nativeNgxPresent);
    const nativeDlssFgDll = Boolean(this.nativeUpscalerStatus?.dlss4.frameGenDllPresent);
    const dlss = detectDlss4Capability(this.detectedRendererName, nativeDlssDll, nativeDlssFgDll);
    const activePipe = this.resolveActiveUpscalerPipeline(dlss);
    const dlProg = this.upscalerDownloadProgress;
    return {
      rendererName: this.detectedRendererName,
      detectedBackend: this.detectedBackendApi,
      bufferWidth: Math.round(this.fsrBufSizeScratch.x),
      bufferHeight: Math.round(this.fsrBufSizeScratch.y),
      displayWidth: Math.round(w),
      displayHeight: Math.round(h),
      pixelRatio: Number(this.renderer.getPixelRatio().toFixed(2)),
      isElectron: isElectronRuntime(),
      isSoftwareGl: this.isSoftwareGl,
      restartRequired: restartReasons.length > 0,
      restartReasons,
      activeLatencyMode: this.settings.nvidiaReflex,
      recommendedLaunchFlags: getElectronChromiumFlags(this.settings),
      dlssSupported: dlss.supported,
      dlssReason: dlss.reason,
      dlss4RtxSeries: dlss.rtxSeries,
      dlss4MfgSupported: dlss.mfgSupported,
      dlss4MaxMfgFactor: dlss.maxMfgFactor,
      fsr3NativeDllPresent: Boolean(this.nativeUpscalerStatus?.fsr3.nativeDx12Present),
      fsr3ShadersPresent: Boolean(this.nativeUpscalerStatus?.fsr3.shadersPresent),
      dlss4NativeDllPresent: nativeDlssDll,
      dlss4FrameGenDllPresent: nativeDlssFgDll,
      dlss4RayReconDllPresent: Boolean(this.nativeUpscalerStatus?.dlss4.rayReconDllPresent),
      dlss4InterposerPresent: Boolean(this.nativeUpscalerStatus?.dlss4.streamlineInterposerPresent),
      activeFrameGenMode: activePipe.fgMode,
      upscalerDownloadState: dlProg?.state ?? 'idle',
      ...(dlProg?.file ? { upscalerDownloadFile: dlProg.file } : {}),
      ...(typeof dlProg?.percent === 'number' ? { upscalerDownloadPercent: dlProg.percent } : {}),
      ...(dlProg?.error ? { upscalerDownloadError: dlProg.error } : {}),
      ...(this.nativeUpscalerStatus?.dlssBinDir ? { upscalerBinDir: this.nativeUpscalerStatus.dlssBinDir } : {}),
      ...(activePipe.active && this.lastUpscalerInW > 0
        ? { upscalerInputWidth: this.lastUpscalerInW, upscalerInputHeight: this.lastUpscalerInH }
        : {}),
    };
  }

  private resolveActiveUpscalerPipeline(
    dlssCap?: ReturnType<typeof detectDlss4Capability>,
  ): { active: boolean; fgMode: 'off' | '2x' | '3x'; sharpness: number } {
    if (this.isSoftwareGl) {
      return { active: false, fgMode: 'off', sharpness: this.settings.upscalerSharpness ?? 0.65 };
    }
    const baseSharp = this.settings.upscalerSharpness ?? 0.65;
    if (this.settings.upscalerMode === 'fsr') {
      const fgMode = this.settings.fsrFrameGenMode ?? (this.settings.fsrFrameGen ? '2x' : 'off');
      return { active: true, fgMode, sharpness: baseSharp };
    }
    if (this.settings.upscalerMode === 'dlss') {
      const dlss =
        dlssCap ??
        detectDlss4Capability(
          this.detectedRendererName,
          Boolean(this.nativeUpscalerStatus?.dlss4.nativeNgxPresent),
          Boolean(this.nativeUpscalerStatus?.dlss4.frameGenDllPresent),
        );
      if (!dlss.supported) {
        return { active: false, fgMode: 'off', sharpness: baseSharp };
      }
      const rawFg = this.settings.dlssMultiFrameGen ?? 'off';
      const factor = rawFg === 'off' ? 1 : Number(rawFg.replace('x', ''));
      const allowedFg: 'off' | '2x' | '3x' =
        dlss.mfgSupported && factor <= dlss.maxMfgFactor && (rawFg === '2x' || rawFg === '3x')
          ? rawFg
          : 'off';
      // DLSS 4 profile runs slightly crisper RCAS sharpening matching Transformer-style edge contrast
      return { active: true, fgMode: allowedFg, sharpness: Math.min(1, baseSharp + 0.1) };
    }
    return { active: false, fgMode: 'off', sharpness: baseSharp };
  }

  relaunchForGraphicsBackend(): boolean {
    this.persistSettings();
    return requestElectronRelaunch(this.settings);
  }

  getSettings(): GameSettings {
    const isFs = isElectronRuntime() ? this.electronFullscreen : Boolean(document.fullscreenElement);
    return { ...this.settings, fullscreen: isFs };
  }

  private isSubchunkReadyForProps = (cx: number, cy: number, cz: number): boolean => {
    const k = chunkId(cx, cy, cz);
    if (this.world.dirtyKeys.has(k)) return false;
    return this.subchunkMeshes.has(k);
  };

  updateSettings(patch: Partial<GameSettings>): void {
    const prevRenderDist = this.settings.renderDistanceChunks;
    const prevPreset = this.settings.graphicsPreset;
    const prevLeafQuality = this.settings.leafQuality;
    let next = { ...this.settings, ...patch };

    // Apply full preset bundle when user switches the overall Graphics Preset
    if (patch.graphicsPreset && patch.graphicsPreset !== prevPreset) {
      const bundle = resolvePresetBundle(patch.graphicsPreset);
      if (patch.shadowQuality === undefined && patch.shadowsEnabled === undefined) {
        next.shadowQuality = bundle.shadowQuality;
        next.shadowsEnabled = bundle.shadowsEnabled;
      }
      if (patch.antiAliasingMode === undefined && patch.antiAliasing === undefined) {
        next.antiAliasingMode = bundle.antiAliasingMode;
        next.antiAliasing = bundle.antiAliasingMode !== 'off';
      }
      if (patch.textureFiltering === undefined) next.textureFiltering = bundle.textureFiltering;
      if (patch.reflectionQuality === undefined) next.reflectionQuality = bundle.reflectionQuality;
      if (patch.cloudQuality === undefined) next.cloudQuality = bundle.cloudQuality;
      if (patch.leafQuality === undefined) next.leafQuality = bundle.leafQuality;
      if (patch.normalDofEnabled === undefined) next.normalDofEnabled = bundle.normalDofEnabled;
      if (patch.bloomEnabled === undefined) next.bloomEnabled = bundle.bloomEnabled;
      if (patch.rtgiQuality === undefined) next.rtgiQuality = bundle.rtgiQuality;
      if (patch.ambientOcclusionMode === undefined) next.ambientOcclusionMode = bundle.ambientOcclusionMode;
      if (patch.weatherQuality === undefined) next.weatherQuality = bundle.weatherQuality;
      if (patch.rainPuddlesEnabled === undefined) next.rainPuddlesEnabled = bundle.rainPuddlesEnabled;
      if (typeof patch.renderDistanceChunks !== 'number') {
        next.renderDistanceChunks = bundle.renderDistanceChunks;
      }
    }

    // Keep legacy boolean mirrors in sync with explicit quality enums
    if (patch.shadowQuality !== undefined) {
      next.shadowsEnabled = patch.shadowQuality !== 'off';
    } else if (patch.shadowsEnabled !== undefined) {
      next.shadowQuality = patch.shadowsEnabled
        ? next.shadowQuality === 'off'
          ? 'high'
          : next.shadowQuality
        : 'off';
    }
    if (patch.antiAliasingMode !== undefined) {
      next.antiAliasing = patch.antiAliasingMode !== 'off';
    } else if (patch.antiAliasing !== undefined) {
      next.antiAliasingMode = patch.antiAliasing
        ? next.antiAliasingMode === 'off'
          ? 'msaa'
          : next.antiAliasingMode
        : 'off';
    }

    this.settings = migrateLegacySettings(next);

    this.applyResolutionAndPixelRatio();
    this.syncFxaaPipeline();
    const activePipe = this.resolveActiveUpscalerPipeline();
    if (activePipe.active) {
      if (!this.fsrUpscaler) {
        this.fsrUpscaler = new FsrSpatialUpscaler({
          renderer: this.renderer,
          sharpness: activePipe.sharpness,
          frameGenMode: activePipe.fgMode,
        });
        this.fsrFgSubFrame = 0;
      } else {
        this.fsrUpscaler.setSharpness(activePipe.sharpness);
        if (this.fsrUpscaler.getFrameGenMode() !== activePipe.fgMode) {
          this.fsrUpscaler.setFrameGenMode(activePipe.fgMode);
          this.fsrFgSubFrame = 0;
        }
      }
    } else if (this.fsrUpscaler) {
      this.fsrUpscaler.dispose();
      this.fsrUpscaler = null;
      this.fsrFgSubFrame = 0;
      this.lastUpscalerInW = 0;
      this.lastUpscalerInH = 0;
    }
    this.skyAndClouds.setCloudQuality(this.settings.cloudQuality);
    if (this.rainPuddles) {
      this.rainPuddles.setConfig(
        this.settings.rainPuddlesEnabled !== false,
        this.settings.weatherQuality ?? 'high',
      );
    }
    this.applyReflectionSettings();
    this.applyLeafMaterialSettings();
    if (this.wytexGpu) {
      this.wytexGpu.applyTextureFiltering(
        this.settings.textureFiltering,
        this.renderer.capabilities.getMaxAnisotropy(),
      );
    }
    this.audio.setAudioConfig({
      masterVolume: this.settings.masterVolume,
      audioPreset: this.settings.audioPreset,
      sfxVolume: this.settings.sfxVolume,
      gunfireVolume: this.settings.gunfireVolume,
      ambienceVolume: this.settings.ambienceVolume,
      reverbAmount: this.settings.reverbAmount,
      spatialStrength: this.settings.spatialStrength,
    });
    if (patch.controllerSettings) {
      sharedControllerInput.setSettings(patch.controllerSettings);
    }
    this.applyShadowSettings();
    this.syncWorldPointLights(true);
    pushDisplaySettingsToElectron(this.settings);
    this.nextFrameTargetMs = 0;

    if (this.genWorld && this.settings.renderDistanceChunks !== prevRenderDist) {
      const r = this.settings.renderDistanceChunks ?? 6;
      const cx = this.mode === 'title' ? this.genWorld.crashBeacon.x : this.player.x;
      const cz = this.mode === 'title' ? this.genWorld.crashBeacon.z : this.player.z;
      const res = this.genWorld.streamAround(cx, cz, r, r + 3, 16);
      for (const evicted of res.evictedChunkKeys) {
        this.removeSubchunkMeshes(evicted);
      }
      this.remeshAllDirtySubchunks(4.0);
      this.furnitureRenderer.updateVisibility(this.isSubchunkReadyForProps);
      this.propsRenderer.updateVisibility(this.isSubchunkReadyForProps);
      this.lastLodVx = Number.NaN;
      this.updateDistantLodRings(true, cx, cz);
    }
    if (this.world && this.settings.leafQuality !== prevLeafQuality) {
      for (const k of this.subchunkMeshes.keys()) {
        this.world.dirtyKeys.add(k);
      }
      this.remeshAllDirtySubchunks(6.0);
    }
    this.persistSettings();
    this.emitHud();
  }

  toggleFullscreen(): void {
    // Inside Electron on Windows, use ONLY native BrowserWindow fullscreen so Escape
    // never exits fullscreen (only F11 or the Settings button toggles it).
    const eBridge = getElectronBridge();
    if (isElectronRuntime() && eBridge?.setFullscreen) {
      const next = !this.electronFullscreen;
      this.electronFullscreen = next;
      this.settings.fullscreen = next;
      eBridge.setFullscreen(next);
      this.emitHud();
      return;
    }
    try {
      const nav = navigator as Navigator & {
        keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void };
      };
      if (!document.fullscreenElement) {
        const p = document.documentElement.requestFullscreen?.();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            nav.keyboard?.lock?.(['Escape']).catch(() => {});
          }).catch(() => {});
        }
      } else {
        nav.keyboard?.unlock?.();
        const p = document.exitFullscreen?.();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch {
      // ignore fullscreen restrictions
    }
  }

  getWytexArchive(): DecodedWytexArchive {
    return this.wytexArchive;
  }

  getTilePreviews(): string[] {
    return this.tilePreviews;
  }

  getSavedCharacters(): SavedCharacterProfile[] {
    return loadCharacterProfiles();
  }

  getSavedWorlds(): SavedWorldSlot[] {
    return loadWorldSlots();
  }

  deleteSavedCharacter(id: string): SavedCharacterProfile[] {
    return deleteCharacterProfile(id);
  }

  deleteSavedWorld(id: string): SavedWorldSlot[] {
    return deleteWorldSlot(id);
  }

  saveCurrentCharacter(): string {
    const profile: SavedCharacterProfile = {
      id: this.characterProfileId,
      name: this.characterName || 'Frontier Survivor',
      savedAtIso: new Date().toISOString(),
      bio: JSON.parse(JSON.stringify(this.player.bio)),
      skills: JSON.parse(JSON.stringify(this.skills)),
      equipables: JSON.parse(JSON.stringify(this.equipables)),
      equippedGear: cloneEquippedGear(this.equippedGear),
      outfitHex: this.playerOutfitHex,
      appearance: { ...this.playerAppearance },
      inventory: JSON.parse(JSON.stringify(this.inventory)),
      pouch: { ...this.pouch },
      ownedWeaponCodes: [...this.ownedWeaponCodes],
      ammoReserves: { ...this.ammoReserves },
      psilocybinPermanentBonus: this.psilocybinPermanentBonus,
      combatDifficulty: this.difficulty,
      weaponAttachments: JSON.parse(JSON.stringify(this.weaponAttachments)),
    };
    saveCharacterProfile(profile);
    this.pushBanner(`Character "${profile.name}" saved.`);
    this.emitHud();
    return profile.id;
  }

  saveCurrentWorld(): string {
    const slot: SavedWorldSlot = {
      id: this.worldSlotId,
      name: this.worldName || `Valley ${this.genWorld.seed}`,
      savedAtIso: new Date().toISOString(),
      seed: this.genWorld.seed,
      startingBiome: this.startingBiome,
      weatherPreset: this.climate.preset,
      dayCount: this.climate.dayCount,
      timeOfDay: this.climate.timeOfDayHours,
      playerX: this.player.x,
      playerY: this.player.y,
      playerZ: this.player.z,
      playerYaw: this.player.yaw,
      discoveredChunks: Array.from(this.discoveredCells),
      discoveredPoiIds: Array.from(this.discoveredPoiIds),
      taggedPoiIds: Array.from(this.taggedPoiIds),
      townReputation: this.townReputation,
      completedQuestIds: this.quests.filter((q) => q.status === 'completed').map((q) => q.id),
      activeQuestIds: this.quests.filter((q) => q.status === 'active').map((q) => q.id),
      voxelDeltas: this.voxelDeltas.slice(-3500),
      lootDifficulty: this.lootDifficulty,
      respawnBed: this.respawnBed,
    };
    saveWorldSlot(slot);
    this.pushBanner(`World "${slot.name}" saved (${slot.voxelDeltas.length} edits).`);
    this.emitHud();
    return slot.id;
  }

  private setupWorldSession(
    opts: {
      seed: number;
      weatherPreset: WeatherPreset;
      startingBiome: BiomeId;
      playMode: PlayMode;
      difficulty?: DifficultyMode;
      lootDifficulty?: LootDifficultyMode;
      characterName: string;
      worldName: string;
      savedChar?: SavedCharacterProfile | null;
      savedWorld?: SavedWorldSlot | null;
      skipPlaneCrash?: boolean;
    },
    deferMeshing = false,
  ): void {
    this.clearMeshes();
    this.stopMultiplayerParachute(false);

    this.playMode = opts.playMode;
    this.difficulty = opts.savedChar?.combatDifficulty ?? opts.difficulty ?? 'frontier';
    this.lootDifficulty = opts.savedWorld?.lootDifficulty ?? opts.lootDifficulty ?? 'balanced';
    this.startingBiome = opts.startingBiome;
    this.characterName = opts.characterName || 'Crash Survivor';
    this.worldName = opts.worldName || 'Scarred Basin';
    this.characterProfileId = opts.savedChar?.id ?? `char_${Date.now().toString(36)}`;
    this.worldSlotId = opts.savedWorld?.id ?? `world_${Date.now().toString(36)}`;

    this.genWorld = generateWyomingWorld(opts.seed, opts.weatherPreset, opts.startingBiome, {
      skipPlaneCrash: opts.skipPlaneCrash,
    });
    for (const poi of this.genWorld.pois) {
      poi.name = generateDynamicPoiName(poi.kind, poi.x, poi.z, this.genWorld.seed, poi.name);
    }
    this.world = this.genWorld.world;
    this.climate = this.genWorld.climate;
    if (opts.savedWorld) {
      this.climate.dayCount = opts.savedWorld.dayCount;
      this.climate.timeOfDayHours = opts.savedWorld.timeOfDay;
      applyWeatherPreset(this.climate, opts.savedWorld.weatherPreset, true);
    }

    // Reapply saved world voxel edits cleanly
    this.voxelDeltas = opts.savedWorld ? [...opts.savedWorld.voxelDeltas] : [];
    for (const d of this.voxelDeltas) {
      this.world.ensureColumn(Math.floor(d.vx / 16), Math.floor(d.vz / 16));
      this.world.setBlock(d.vx, d.vy, d.vz, d.blockId, false);
    }

    this.discoveredCells = new Set(opts.savedWorld?.discoveredChunks ?? []);
    this.respawnBed = opts.savedWorld?.respawnBed ? { ...opts.savedWorld.respawnBed } : null;
    this.respawnBedDestroyed = false;
    clearBuildHistory(this.buildHistory);
    this.voxelDeltaByKey.clear();
    this.lastMapCacheRefreshMs = 0;
    this.discoveredPoiIds = new Set(opts.savedWorld?.discoveredPoiIds ?? ['poi_0']);
    this.taggedPoiIds = new Set(opts.savedWorld?.taggedPoiIds ?? []);
    this.townReputation = opts.savedWorld?.townReputation ?? 0;

    this.quests = createInitialQuests();
    if (opts.savedWorld) {
      for (const q of this.quests) {
        if (opts.savedWorld.completedQuestIds.includes(q.id)) {
          q.status = 'completed';
          q.currentCount = q.targetCount;
        } else if (opts.savedWorld.activeQuestIds.includes(q.id)) {
          q.status = 'active';
        }
      }
    }

    const sx = opts.savedWorld?.playerX ?? this.genWorld.spawn.x;
    const sy = opts.savedWorld?.playerY ?? this.genWorld.spawn.y;
    const sz = opts.savedWorld?.playerZ ?? this.genWorld.spawn.z;
    const syaw = opts.savedWorld?.playerYaw ?? this.genWorld.spawn.yaw;

    this.player = createInitialCharacter(sx, sy, sz, syaw);

    if (opts.savedChar) {
      this.player.bio = JSON.parse(JSON.stringify(opts.savedChar.bio));
      this.player.bio.alive = true;
      this.skills = JSON.parse(JSON.stringify(opts.savedChar.skills));
      this.equipables = JSON.parse(JSON.stringify(opts.savedChar.equipables));
      this.equippedGear = opts.savedChar.equippedGear
        ? cloneEquippedGear(opts.savedChar.equippedGear)
        : createInitialEquippedGear();
      if (typeof opts.savedChar.outfitHex === 'number') {
        this.playerOutfitHex = opts.savedChar.outfitHex;
      }
      if (opts.savedChar.appearance) {
        this.playerAppearance = sanitizeAppearance(opts.savedChar.appearance);
      }
      this.syncPlayerAppearance();
      this.inventory = JSON.parse(JSON.stringify(opts.savedChar.inventory));
      this.pouch = { ...opts.savedChar.pouch };
      this.ownedWeaponCodes = [...opts.savedChar.ownedWeaponCodes];
      this.ammoReserves = { ...opts.savedChar.ammoReserves };
      this.psilocybinPermanentBonus = opts.savedChar.psilocybinPermanentBonus ?? 0;
      this.weaponAttachments = opts.savedChar.weaponAttachments
        ? JSON.parse(JSON.stringify(opts.savedChar.weaponAttachments))
        : {};
    } else if (this.playMode === 'creative') {
      this.skills = createInitialSkills();
      this.equippedGear = {
        head: makeGearInstance('ballistic_helmet'),
        face: makeGearInstance('respirator_mask'),
        vest: makeGearInstance('guard_plate'),
        jacket: makeGearInstance('leather_duster'),
        pants: makeGearInstance('cargo_pants'),
        boots: makeGearInstance('combat_boots'),
        backpack: makeGearInstance('alpine_pack'),
        watch: makeGearInstance('field_wristwatch'),
        trinket1: null,
        trinket2: null,
        trinket3: null,
        trinket4: null,
      };
      this.equipables = {
        watchEquipped: true,
        backpackTier: 'alpine_pack',
        armorTier: 'plate_carrier',
        activeLight: 'flashlight',
        ownedLights: ['flashlight', 'hand_torch', 'glowstick_green', 'glowstick_amber'],
        lightOn: false,
      };
      this.inventory = createStarterInventory(32);
      this.pouch = {
        wood: 99, sticks: 99, lumber: 99, stone: 99, iron: 99, coal: 99, lead: 99, brass: 99,
        glassPanes: 99, berries: 20, rawVenison: 12, rawPoultry: 12, cookedMeat: 12,
        yarrowHerbs: 20, hemp: 20, mushrooms: 8, hide: 20, feathers: 30, cloth: 40,
        thatch: 40, flint: 40, fat: 20, bone: 20, seasonedWood: 40, dollars: 999,
      };
      this.ownedWeaponCodes = [
        'wpn_ranch_3006_bolt', 'wpn_300blk_suppressed', 'wpn_12ga_pump',
        'wpn_3030_lever', 'wpn_357_revolver', 'wpn_ar15_556',
        'wpn_9mm_pistol', 'wpn_mp5_smg', 'wpn_akm_762', 'wpn_hunting_bow', 'wpn_slingshot',
      ];
      for (const code of this.ownedWeaponCodes) {
        addItemToGrid(this.inventory.slots, makeWeaponInventoryItem(code, FIREARM_DISPLAY_LABELS[code] ?? code));
      }
      this.ammoReserves = {
        rifle3006: 120, carbine300blk: 160, shotgun12ga: 80, pistol9mm: 180, rimfire22: 120, arrows: 60, rocks: 40,
      };
      addItemToGrid(this.inventory.slots, makeBlockInventoryItem(BLOCK_IDS.PINE_LUMBER_WALL, 64));
      addItemToGrid(this.inventory.slots, makeBlockInventoryItem(BLOCK_IDS.PINE_STAIRS, 32));
      addItemToGrid(this.inventory.slots, makeBlockInventoryItem(BLOCK_IDS.WOOD_LADDER, 32));
    } else {
      // Plane crash survival start: random starter melee + 1 bandage + Field PDA + random shirt & pants
      this.skills = createInitialSkills();
      this.equippedGear = createInitialEquippedGear(true);
      this.equipables = createInitialEquipables();
      this.inventory = createStarterInventory(12);
      this.pouch = createStartingPouch();
      this.ownedWeaponCodes = [];
      this.ammoReserves = { rifle3006: 0, carbine300blk: 0, shotgun12ga: 0, pistol9mm: 0, rimfire22: 0, arrows: 0, rocks: 0 };
      this.psilocybinPermanentBonus = 0;
      this.weaponAttachments = {};
    }
    this.gearHudVersion++;
    this.adminGodMode = false;
    this.adminInvisible = false;
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
    this.airdrops = [];
    this.distressCaches = [];
    this.pdaEventPings = [];
    this.worldEventTimer = 175;
    resetWorldEventIds();
    for (const entry of this.airdropMeshes.values()) {
      this.scene.remove(entry.grp);
      this.disposeWorldEventVisual(entry.grp, entry.beaconMat);
    }
    this.airdropMeshes.clear();
    for (const entry of this.distressCacheMeshes.values()) {
      this.scene.remove(entry.grp);
      this.disposeWorldEventVisual(entry.grp, entry.beaconMat);
    }
    this.distressCacheMeshes.clear();

    const syncedStats = syncLegacyEquipablesFromGear(
      this.equipables,
      this.equippedGear,
      this.skills.endurance.level,
    );
    const capOverflow = resizeInventoryCapacity(this.inventory, syncedStats.inventoryCapacity);
    this.handleGearOverflowItems(capOverflow);
    this.syncFirstPersonClothing();

    // Initialize default weapon attachments & runtime magazines for all 13 catalog weapons
    this.weaponsByCode = {};
    this.weaponAttachmentDurability = {};
    for (const item of MASTER_CATALOG) {
      if (item.category === 'weapons_ammo' && item.firearm) {
        if (!this.weaponAttachments[item.code]) {
          this.weaponAttachments[item.code] = createDefaultWeaponAttachments(item.code);
        }
        const eff = computeEffectiveFirearmStats(item.code, item.firearm, this.weaponAttachments[item.code]);
        const ammoKey = getWeaponAmmoKey(item.code);
        this.weaponsByCode[item.code] = {
          code: item.code,
          name: FIREARM_DISPLAY_LABELS[item.code] ?? item.name,
          caliber: item.firearm.caliber,
          ammoInMag: this.playMode === 'creative' ? eff.magCapacity : Math.min(2, eff.magCapacity),
          magCapacity: eff.magCapacity,
          chambered: true,
          reserveAmmo: this.ammoReserves[ammoKey] ?? 0,
          jammed: false,
          fouling: 0,
          fireCooldown: 0,
          reloadTimer: 0,
          suppressed: eff.suppressed,
          subsonic: item.firearm.subsonic,
        };
      }
    }
    const slingCat = getCatalogItemByCode('wpn_slingshot');
    if (slingCat?.firearm) {
      this.weaponAttachments.wpn_slingshot ??= createDefaultWeaponAttachments('wpn_slingshot');
      this.weaponsByCode.wpn_slingshot = {
        code: 'wpn_slingshot',
        name: FIREARM_DISPLAY_LABELS.wpn_slingshot ?? slingCat.name,
        caliber: slingCat.firearm.caliber,
        ammoInMag: this.playMode === 'creative' ? 1 : 0,
        magCapacity: 1,
        chambered: this.playMode === 'creative',
        reserveAmmo: this.ammoReserves.rocks ?? 0,
        jammed: false,
        fouling: 0,
        fireCooldown: 0,
        reloadTimer: 0,
        suppressed: true,
        subsonic: true,
      };
    }
    const slingProCat = getCatalogItemByCode('wpn_slingshot_pro');
    if (slingProCat?.firearm) {
      this.weaponAttachments.wpn_slingshot_pro ??= createDefaultWeaponAttachments('wpn_slingshot_pro');
      this.weaponsByCode.wpn_slingshot_pro = {
        code: 'wpn_slingshot_pro',
        name: slingProCat.name,
        caliber: slingProCat.firearm.caliber,
        ammoInMag: this.playMode === 'creative' ? 1 : 0,
        magCapacity: 1,
        chambered: this.playMode === 'creative',
        reserveAmmo: this.ammoReserves.rocks ?? 0,
        jammed: false,
        fouling: 0,
        fireCooldown: 0,
        reloadTimer: 0,
        suppressed: true,
        subsonic: true,
      };
    }

    const moon = getMoonPhase(this.climate.dayCount);
    const diffHpMult = this.difficulty === 'scavenger' ? 0.8 : this.difficulty === 'hardcore' ? 1.25 : 1.0;
    this.infected = [
      ...spawnWyomingInfected(this.world, sx, sz, this.genWorld.seed, moon.zombieHpMult * diffHpMult),
      ...spawnUndergroundGhouls(this.genWorld.ghoulCaves, moon.zombieHpMult * diffHpMult),
      ...spawnSuburbInfected(
        this.world,
        this.genWorld.suburbZones.map((z) => ({ x: z.x, z: z.z, radius: 18 })),
        moon.zombieHpMult * diffHpMult,
      ),
    ];
    applyMoonPhaseHpScaling(this.infected, moon.zombieHpMult * diffHpMult);

    // Enforce >= 58m hostile-free safe perimeter around plane crash at session start
    const safeRaiderCamps = this.genWorld.raiderCamps
      .filter((c) => Math.hypot(c.x - sx, c.z - sz) >= 58)
      .map((c) => ({ x: c.x, z: c.z, count: 3 }));
    this.raiders = spawnRaidersAtCamps(this.world, safeRaiderCamps, diffHpMult, this.playerHasFirearm());

    const livedInTownPoi =
      this.genWorld.pois.find((p) => {
        if (p.kind !== 'town') return false;
        const matched = this.genWorld.towns.find(
          (t) => Math.hypot(t.cxVx * VOXEL_SIZE - p.x, t.czVx * VOXEL_SIZE - p.z) <= 28,
        );
        return !matched?.isAbandoned;
      }) ?? this.genWorld.pois.find((p) => p.kind === 'town');
    this.knownTowns = [];
    this.spawnedAbandonedRaiderTowns.clear();
    this.spawnedNpcTownIds.clear();
    this.lodLandmarkCache = null;
    this.townRescuePrevAllTrapped.clear();
    this.npcs = livedInTownPoi ? spawnFrontierTownNpcs(this.world, livedInTownPoi.x, livedInTownPoi.z) : [];
    this.pendingScoutWaves = [];
    this.activeTownDefense = null;
    this.townInitialNpcCounts.clear();
    if (livedInTownPoi) {
      const matchedLivedTown = this.genWorld.towns.find(
        (t) => Math.hypot(t.cxVx * VOXEL_SIZE - livedInTownPoi.x, t.czVx * VOXEL_SIZE - livedInTownPoi.z) <= 28,
      );
      if (matchedLivedTown) this.spawnedNpcTownIds.add(matchedLivedTown.id);
      this.townInitialNpcCounts.set(
        `${livedInTownPoi.name}_${Math.round(livedInTownPoi.x)}_${Math.round(livedInTownPoi.z)}`,
        this.npcs.length,
      );
    }
    this.registerGeneratedTowns(this.genWorld.towns, diffHpMult, sx, sz);
    // Seed one wandering neutral survivor pair nearby so players genuinely encounter travelers in the wild
    const initSurvAng = Math.random() * Math.PI * 2;
    const initSurvDist = 38 + Math.random() * 14;
    const initSurvX = sx + Math.cos(initSurvAng) * initSurvDist;
    const initSurvZ = sz + Math.sin(initSurvAng) * initSurvDist;
    this.npcs.push(...spawnWanderingSurvivorGroup(this.world, initSurvX, initSurvZ, 2));
    // Spawn backpack-wearing traveling traders walking between town centers
    const townPois = this.genWorld.pois.filter((p) => p.kind === 'town');
    const tradeRoute: Array<{ x: number; z: number }> = townPois.map((p) => ({ x: p.x + 8, z: p.z + 6 }));
    if (tradeRoute.length === 1) {
      const tp = townPois[0];
      const otherPoi = this.genWorld.pois.find((p) => p.kind === 'ranch' || p.kind === 'suburb' || p.kind === 'checkpoint' || p.kind === 'trailer_park');
      if (otherPoi) tradeRoute.push({ x: otherPoi.x + 6, z: otherPoi.z + 6 });
      else tradeRoute.push({ x: tp.x + 90, z: tp.z + 65 });
    }
    if (tradeRoute.length >= 2) {
      this.npcs.push(spawnTravelingTraderSurvivor(this.world, tradeRoute, 0));
      if (tradeRoute.length >= 3 || townPois.length >= 2) {
        this.npcs.push(spawnTravelingTraderSurvivor(this.world, tradeRoute, 1));
      }
    }
    this.roamingEncounterTimer = 32;

    const eco = spawnWyomingWildlife(this.world, this.genWorld.seed, sx, sz);
    this.wildlife = eco.animals;
    this.birds = eco.birds;
    this.worldLoot = [...this.genWorld.worldLoot];
    this.containers = [...this.genWorld.containers];
    if (this.respawnBed && !isRespawnBedValid(this.respawnBed, this.containers)) {
      this.respawnBed = null;
    }
    this.props = [...this.genWorld.props];
    // Place block-built moving truck cargo vans ONLY on strict flat, solid, unobstructed ground
    const truckAnchor =
      livedInTownPoi ??
      this.genWorld.pois.find((p) => p.kind === 'checkpoint' || p.kind === 'suburb' || p.kind === 'ranch');
    if (truckAnchor) {
      const searchAnchorX = truckAnchor.x + 21;
      const searchAnchorZ = truckAnchor.z - 12;
      // Pre-warm nearby chunk columns so footprint flatness sampling never hits void
      const baseCx = Math.floor(searchAnchorX / 8);
      const baseCz = Math.floor(searchAnchorZ / 8);
      for (let dz = -3; dz <= 3; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          this.world.ensureColumn(baseCx + dx, baseCz + dz);
        }
      }
      const truckObstacles = this.props.map((p) => ({
        x: p.x,
        z: p.z,
        radiusM: p.kind === 'moving_truck' ? 3.8 : 2.8,
        kind: p.kind,
      }));
      const flatSpot = findFlatMovingTruckSpot(this.world, {
        anchorX: searchAnchorX,
        anchorZ: searchAnchorZ,
        maxHeightDeltaM: 0,
        maxAttempts: 40,
        obstacles: truckObstacles,
      });
      if (flatSpot) {
        const anchorKey = `${truckAnchor.name.replace(/\s+/g, '_').toLowerCase()}_${Math.round(truckAnchor.x)}_${Math.round(truckAnchor.z)}`;
        this.props.push({
          id: `moving_truck_${anchorKey}`,
          kind: 'moving_truck',
          x: flatSpot.x,
          y: flatSpot.y,
          z: flatSpot.z,
          yaw: flatSpot.yaw,
          label: 'Moving Truck',
        });
      }
    }

    // Rare exploration trail bicycles ONLY at real structure locations (max 2, NEVER random wilderness or roofs!)
    const bikeSpots: Array<{ x: number; z: number }> = [];
    const tryAddBikeSpot = (bx: number, bz: number) => {
      if (Math.hypot(bx - sx, bz - sz) < 75) return;
      if (bikeSpots.some((s) => Math.hypot(s.x - bx, s.z - bz) < 82)) return;
      bikeSpots.push({ x: bx, z: bz });
    };
    if (livedInTownPoi) tryAddBikeSpot(livedInTownPoi.x + 15, livedInTownPoi.z + 12);
    const ranchPoi = this.genWorld.pois.find((p) => p.kind === 'ranch');
    if (ranchPoi) tryAddBikeSpot(ranchPoi.x - 16, ranchPoi.z + 15);
    const structPoi = this.genWorld.pois.find(
      (p) => p.kind === 'suburb' || p.kind === 'watchtower' || p.kind === 'checkpoint' || p.kind === 'silo' || p.kind === 'trailer_park',
    );
    if (structPoi) tryAddBikeSpot(structPoi.x + 14, structPoi.z - 14);
    this.bicycles = spawnWorldBicycles(this.world, bikeSpots.slice(0, 2));
    this.mountedBikeId = null;
    this.bikeHeadYawOffset = 0;
    this.bikeSteerInput = 0;
    this.bikeSyncAccum = 0;
    this.factionTerritoryState = createInitialFactionTerritories(
      this.genWorld.pois.map((p) => ({ kind: p.kind, x: p.x, z: p.z })),
      this.genWorld.seed,
      sx,
      sz,
    );
    this.factionLoreState = createInitialFactionLoreState(this.genWorld.seed);
    this.lastFrontierRegionKey = '';
    this.factionLoreTickAccum = 0;
    this.factionSquadSpawnAccum = 4;
    // 2-person tandem kayaks moored sparsely along distant riverbanks & shorelines
    this.kayaks = spawnWorldKayaks(this.world, sx, sz, 2);
    this.mountedKayakId = null;
    this.kayakSteerInput = 0;
    this.kayakRenderer.sync(this.kayaks);
    this.activeSearch = null;
    this.prevPlayerInWater = false;
    this.fireSim.clear();
    for (let i = 0; i < this.splashRings.length; i++) {
      this.splashRings[i].active = false;
      this.splashRings[i].mesh.visible = false;
    }
    this.vehicleContainers.clear();
    this.openedSearchKeys.clear();

    this.cachedHighestCanopyY = 0;
    this.projectiles.length = 0;
    this.detachedBodies.length = 0;
    this.soundStimuli.length = 0;
    this.scentNodes.length = 0;
    this.interactedBench = null;
    this.preferredDrawerTab = 'equipment';
    resetInfectedAiCaches();
    resetRaiderAiCaches();
    resetNpcAiCaches();
    resetWildlifeAiCaches();
    this.detectionArcs = [];
    this.chatterLines = [];
    this.inCave = false;
    this.audio.setCaveAcoustics(false);
    this.sleepTimer = 0;
    this.sleepFadeAlpha = 0;
    this.sleepAdvanced = false;
    this.mantleTimer = 0;
    this.lastLodVx = Number.NaN;
    this.lastLodVz = Number.NaN;
    this.openLootTarget = null;
    this.openLootRef = null;
    this.activeNpcDialogue = null;
    this.inspectedNote = null;
    this.kills = 0;
    this.miningTargetKey = null;
    this.miningElapsed = 0;
    this.feedLog.length = 0;
    this.chatLog.length = 0;
    this.cookingStations.clear();
    this.activeCookingStationKey = null;
    this.weaponCustomizerOpen = false;
    this.shotVignetteTimer = 0;
    this.shotVignetteIntensity = 0;
    this.adsFireVignette = 0;
    this.rangefinderDistM = null;

    this.rebuildHotbarWheel();
    this.activeHotbarIndex = 0;
    this.viewmodel.setMode(this.hotbarWheel[0]?.meleeId ?? 'empty_hand');

    // Mesh all subchunks inside the active draw radius immediately unless caller stages it for progress UI
    if (!deferMeshing) {
      this.remeshAllDirtySubchunks(6.0);
      this.updateDistantLodRings(true);
      this.syncWorldPointLights(true);
    }

    this.infectedRenderer.sync(this.infected);
    this.wildlifeRenderer.sync(this.wildlife, this.birds);
    this.lootRenderer.sync(this.worldLoot, this.player.x, this.player.z, this.simTime, this.settings.showGroundItemRings !== false);
    this.furnitureRenderer.sync(this.containers, this.isSubchunkReadyForProps);
    this.propsRenderer.sync(this.props, this.isSubchunkReadyForProps);
    this.syncExtraColliders();
    this.lastCampfireCount = -1;
    if (!deferMeshing) this.syncCampfireMeshes(true);
    this.doorRenderer.reset();
    this.doorRenderer.syncAndAnimate(this.world, this.player.x, this.player.z, 1.0);
    this.raiderRenderer.sync(this.raiders);
    this.npcRenderer.sync(this.npcs, this.quests, this.player.x, this.player.z, 0);
    this.bicycleRenderer.sync(this.bicycles);

    this.decalManager.clearBlood();
    this.decalManager.loadWallDecals(this.genWorld.wallDecals);

    this.updateDiscoveryAroundPlayer(true);
    this.pushFeed(
      this.playMode === 'creative'
        ? `Creative Sandbox ready in ${BIOME_LABELS[this.startingBiome]}.`
        : 'Bush plane went down. Search crash luggage [F] & pry crates with your Crowbar.',
    );
  }

  startFromDeployment(config: StartDeploymentConfig): void {
    const savedChars = loadCharacterProfiles();
    const savedWorlds = loadWorldSlots();
    const savedChar = config.characterProfileId ? savedChars.find((c) => c.id === config.characterProfileId) ?? null : null;
    const savedWorld = config.worldSlotId ? savedWorlds.find((w) => w.id === config.worldSlotId) ?? null : null;

    const seed = savedWorld?.seed ?? (Math.floor(Math.random() * 899999) + 100000);
    this.setupWorldSession({
      seed,
      weatherPreset: config.weatherPreset,
      startingBiome: savedWorld?.startingBiome ?? config.startingBiome,
      playMode: config.playMode,
      difficulty: (config as StartDeploymentConfig & { combatDifficulty?: DifficultyMode; difficulty?: DifficultyMode }).combatDifficulty
        ?? (config as StartDeploymentConfig & { difficulty?: DifficultyMode }).difficulty
        ?? 'frontier',
      lootDifficulty: (config as StartDeploymentConfig & { lootDifficulty?: LootDifficultyMode }).lootDifficulty ?? 'balanced',
      characterName: config.characterName,
      worldName: config.worldName,
      savedChar,
      savedWorld,
    });

    if (!savedWorld && config.startingTime) {
      applyTimeOfDayPreset(this.climate, resolveStartingTime(config.startingTime));
    }
    applyWeatherPreset(this.climate, config.weatherPreset, true, true);

    const maybeOutfit = (config as StartDeploymentConfig & { outfitHex?: number }).outfitHex;
    if (typeof maybeOutfit === 'number' && !savedChar?.outfitHex) {
      this.setPlayerOutfitHex(maybeOutfit);
    }
    const maybeAppearance = (config as StartDeploymentConfig & { appearance?: CharacterAppearance }).appearance;
    if (maybeAppearance) {
      this.playerAppearance = sanitizeAppearance(maybeAppearance);
      const prof = loadMpProfile();
      saveMpProfile({ ...prof, appearance: this.playerAppearance });
    }
    this.syncPlayerAppearance();

    this.audio.unlock();
    this.audio.stopTitleMusic();
    this.mode = 'playing';
    this.externalModalOpen = false;
    this.acquirePointerLock();
    this.pushBanner(
      config.playMode === 'creative'
        ? 'CREATIVE SANDBOX'
        : `${BIOME_LABELS[this.startingBiome]} · Survive the Valley`,
    );
    this.emitHud();
  }

  private validateRespawnBed(notify = true): boolean {
    if (!this.respawnBed) return false;
    if (isRespawnBedValid(this.respawnBed, this.containers)) return true;
    const oldLabel = this.respawnBed.label;
    this.respawnBed = null;
    this.respawnBedDestroyed = true;
    if (this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'clear_respawn_bed' });
    }
    if (notify) {
      this.pushBanner(`Your respawn bed (${oldLabel}) was destroyed!`);
    }
    return false;
  }

  private collapseBedsSupportedByBlock(vx: number, vy: number, vz: number, notify = true): boolean {
    const supported = findFurnitureSupportedByBlock(this.containers, vx, vy, vz);
    let changed = false;
    for (const c of supported) {
      if (c.kind !== 'bed' && c.kind !== 'bedroll') continue;
      const idx = this.containers.indexOf(c);
      if (idx >= 0) {
        this.containers.splice(idx, 1);
        changed = true;
        this.spawnParticles(c.x, c.y + 0.25, c.z, 10, 0x7c5a3c, 2.8, 0.08);
        if (this.playMode !== 'creative') {
          this.dropBlockOnGround(c.x, c.y + 0.15, c.z, BLOCK_IDS.PINE_FLOOR_PLANK, 1);
        }
        this.pushFeed(`${c.label || 'Bed'} broke as its support was destroyed!`);
      }
    }
    if (changed) {
      this.furnitureRenderer.sync(this.containers, this.isSubchunkReadyForProps);
      this.syncExtraColliders();
      this.validateRespawnBed(notify);
    }
    return changed;
  }

  respawnAtCrash(): void {
    const isMp = this.mpClient?.getStatus() === 'connected';
    this.validateRespawnBed(false);
    const decision = resolveRespawnDecision({
      bed: this.respawnBed,
      containers: this.containers,
      isMultiplayer: isMp,
      worldSpawn: this.genWorld.spawn,
      destroyedByFlag: this.respawnBedDestroyed,
    });
    if (isMp) {
      if (this.inventory.slots.every((s) => !s)) {
        addItemToGrid(this.inventory.slots, makeMeleeInventoryItem(pickRandomStarterMelee()));
        this.rebuildHotbarWheel();
      }
      this.handledDeathPack = false;
      this.externalModalOpen = false;
      this.mpClient!.send({ type: 'respawn' });
      this.emitHud();
      return;
    }
    this.stopMultiplayerParachute(false);
    this.player.bio.alive = true;
    this.player.bio.bloodMl = 5000;
    this.player.bio.coreTempC = 37.0;
    this.player.bio.stamina = 100;
    this.player.bio.radiationMsv = 0;
    for (const z of Object.values(this.player.bio.zones)) {
      z.hp = 100;
      z.bleeding = 0;
      z.fractured = false;
    }
    this.player.oxygenPct = 100;
    this.player.x = decision.x;
    this.player.y = decision.y;
    this.player.z = decision.z;
    this.player.yaw = decision.yaw;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;
    this.player.grounded = true;
    this.handledDeathPack = false;
    if (this.inventory.slots.every((s) => !s)) {
      addItemToGrid(this.inventory.slots, makeMeleeInventoryItem(pickRandomStarterMelee()));
      this.rebuildHotbarWheel();
    }
    this.respawnBedDestroyed = false;
    this.mode = 'playing';
    this.externalModalOpen = false;
    this.acquirePointerLock();
    this.pushBanner(decision.banner);
    this.emitHud();
  }

  private getLeanedEyePos(out: THREE.Vector3): THREE.Vector3 {
    const o = computeLeanedEyeOrigin(
      this.player.x,
      this.player.y,
      this.player.z,
      this.player.eyeHeight,
      this.player.leanOffsetX ?? 0,
      this.player.leanOffsetZ ?? 0,
    );
    return out.set(o.x, o.y, o.z);
  }

  private spawnSurvivalDeathBackpack(): void {
    if (this.player.bio.alive || this.handledDeathPack || this.playMode === 'creative' || this.adminGodMode) return;
    this.handledDeathPack = true;
    const hasItems = this.inventory.slots.some((s) => s !== null);
    if (!hasItems) return;
    const droppedSlots = this.inventory.slots.map((s) => (s ? { ...s } : null));
    for (let i = 0; i < this.inventory.slots.length; i++) {
      this.inventory.slots[i] = null;
    }
    this.rebuildHotbarWheel();
    const gy = this.world.getGroundHeightAt(this.player.x, this.player.z);
    const id = `death_pack_${Date.now()}_${Math.floor(Math.random() * 999)}`;
    const cnt: WorldContainer = {
      id,
      kind: 'backpack_loot',
      meta: 'coyote_tac',
      label: `${this.characterName}'s Lost Pack`,
      x: this.player.x,
      y: gy,
      z: this.player.z,
      yaw: this.player.yaw,
      searchable: true,
      lootTier: 'civilian',
      opened: true,
      slots: droppedSlots,
    };
    this.containers.push(cnt);
    this.furnitureRenderer.addContainers([cnt], this.isSubchunkReadyForProps);
    this.syncExtraColliders();
    this.deathPack = { x: cnt.x, y: cnt.y, z: cnt.z, containerId: id };
    this.pushBanner('Your lost backpack is marked on your compass');
  }

  private readonly exactRigTester: ExactRigHitTester = {
    raycastInfected: (id, ox, oy, oz, dx, dy, dz, maxDist) =>
      this.infectedRenderer.raycastEntityRig(id, ox, oy, oz, dx, dy, dz, maxDist),
    raycastRaider: (id, ox, oy, oz, dx, dy, dz, maxDist) =>
      this.raiderRenderer.raycastEntityRig(id, ox, oy, oz, dx, dy, dz, maxDist),
    raycastWildlife: (id, ox, oy, oz, dx, dy, dz, maxDist) =>
      this.wildlifeRenderer.raycastAnimalRig(id, ox, oy, oz, dx, dy, dz, maxDist),
  };

  private getClosestEntityRayDist(eyePos: THREE.Vector3, fwd: THREE.Vector3, maxDist: number): number {
    let best = maxDist;
    const maxPadSq = (maxDist + 3.0) * (maxDist + 3.0);
    const ox = eyePos.x;
    const oy = eyePos.y;
    const oz = eyePos.z;
    const dx = fwd.x;
    const dy = fwd.y;
    const dz = fwd.z;
    for (let i = 0; i < this.infected.length; i++) {
      const e = this.infected[i];
      const rx = e.x - ox;
      const rz = e.z - oz;
      if (rx * rx + rz * rz > maxPadSq) continue;
      if (rx * dx + (e.y + 0.85 - oy) * dy + rz * dz < -1.5) continue;
      const h = this.infectedRenderer.raycastEntityRig(e.id, ox, oy, oz, dx, dy, dz, best);
      if (h && h.dist < best) best = h.dist;
    }
    for (let i = 0; i < this.raiders.length; i++) {
      const r = this.raiders[i];
      const rx = r.x - ox;
      const rz = r.z - oz;
      if (rx * rx + rz * rz > maxPadSq) continue;
      if (rx * dx + (r.y + 0.85 - oy) * dy + rz * dz < -1.5) continue;
      const h = this.raiderRenderer.raycastEntityRig(r.id, ox, oy, oz, dx, dy, dz, best);
      if (h && h.dist < best) best = h.dist;
    }
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const rx = n.x - ox;
      const rz = n.z - oz;
      if (rx * rx + rz * rz > maxPadSq) continue;
      if (rx * dx + (n.y + 0.85 - oy) * dy + rz * dz < -1.5) continue;
      const h = this.npcRenderer.raycastEntityRig(n.id, ox, oy, oz, dx, dy, dz, best);
      if (h && h.dist < best) best = h.dist;
    }
    for (let i = 0; i < this.wildlife.length; i++) {
      const a = this.wildlife[i];
      if (a.harvested) continue;
      const rx = a.x - ox;
      const rz = a.z - oz;
      if (rx * rx + rz * rz > maxPadSq) continue;
      if (rx * dx + (a.y + 0.6 - oy) * dy + rz * dz < -1.5) continue;
      const h = this.wildlifeRenderer.raycastAnimalRig(a.id, ox, oy, oz, dx, dy, dz, best);
      if (h && h.dist < best) best = h.dist;
    }
    return best;
  }

  private checkShotHitVehicle(
    eyePos: THREE.Vector3,
    fwd: THREE.Vector3,
    maxDist: number,
    damage: number,
    kind: 'bullet' | 'melee' | 'arrow' = 'bullet',
  ): boolean {
    let bestProp: WorldPropPlacement | null = null;
    let bestT = maxDist;
    let hitX = eyePos.x;
    let hitY = eyePos.y;
    let hitZ = eyePos.z;
    let bestNx = 0;
    let bestNy = 1;
    let bestNz = 0;
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      if (!isVehiclePropKind(p.kind)) continue;
      if (p.meta === 'charred' || this.explodedCarIds.has(p.id)) continue;
      const dx0 = p.x - eyePos.x;
      const dz0 = p.z - eyePos.z;
      if (dx0 * dx0 + dz0 * dz0 > (maxDist + 6) * (maxDist + 6)) continue;

      const hit = raycastVehicleParts(
        p.kind,
        p.x,
        p.y,
        p.z,
        p.yaw,
        eyePos.x,
        eyePos.y,
        eyePos.z,
        fwd.x,
        fwd.y,
        fwd.z,
        bestT,
      );
      if (hit && hit.dist < bestT) {
        bestT = hit.dist;
        bestProp = p;
        hitX = hit.hx;
        hitY = hit.hy;
        hitZ = hit.hz;
        bestNx = hit.nx;
        bestNy = hit.ny;
        bestNz = hit.nz;
      }
    }
    if (!bestProp) return false;

    const isMelee = kind === 'melee';
    const isArrow = kind === 'arrow';
    // Proper non-stretched metal impact decal flush with vehicle face normal
    this.decalManager.spawnImpactDecal(hitX, hitY, hitZ, bestNx, bestNy, bestNz, 'metal', isMelee);
    this.spawnMaterialBurst(hitX, hitY, hitZ, 'metal', isMelee ? 'melee' : 'bullet');
    // Subtle metallic sparks on firearm/arrow hits
    if (!isMelee) {
      this.spawnParticles(hitX, hitY, hitZ, isArrow ? 3 : 6, 0xffe073, isArrow ? 3.2 : 4.8, 0.032);
    }
    this.audio.playMaterialImpact('metal', isMelee ? 'melee' : 'bullet');

    const prevHp = this.carHealth.get(bestProp.id) ?? getVehicleMaxHp(bestProp.kind);
    const hits = (this.carHitCounts.get(bestProp.id) ?? 0) + 1;
    this.carHitCounts.set(bestProp.id, hits);
    const alreadyAlarmed = this.carAlarms.has(bestProp.id);
    const effectiveDmg = isMelee ? Math.max(4, Math.round(damage * getVehicleMeleeDamageScale())) : damage;
    const outcome = computeCarDamageOutcome(prevHp, effectiveDmg, alreadyAlarmed, false, Math.random(), hits);
    this.carHealth.set(bestProp.id, outcome.nextHp);

    if (outcome.exploded) {
      this.triggerCarExplosion(bestProp);
    } else if (outcome.triggeredAlarm) {
      const alarmEntry = createVehicleAlarmEntry(bestProp.x, bestProp.y + 1.0, bestProp.z);
      this.carAlarms.set(bestProp.id, alarmEntry);
      this.soundStimuli.push({ x: bestProp.x, y: bestProp.y + 1.0, z: bestProp.z, db: 118, age: 0 });
      this.pushBanner('CAR ALARM TRIGGERED — INFECTED INCOMING!');
      if (this.mpClient?.getStatus() === 'connected') {
        this.mpClient.send({
          type: 'car_alarm',
          propId: bestProp.id,
          x: bestProp.x,
          y: bestProp.y + 1.0,
          z: bestProp.z,
          remaining: alarmEntry.remaining,
        });
      }
      // Immediately pull nearby existing zombies + small off-FOV pack straight to the blaring alarm
      attractInfectedToAlarm(this.infected, bestProp.x, bestProp.z, 85, 24, this.player.x, this.player.z);
      this.spawnOffFovZombiesToward(bestProp.x, bestProp.z, 2);
    }
    return true;
  }

  private spawnOffFovZombiesToward(targetX: number, targetZ: number, count: number): void {
    const aliveCap = 84;
    const aliveCount = this.infected.reduce((acc, z) => acc + (z.alive ? 1 : 0), 0);
    const allowed = Math.max(0, Math.min(count, aliveCap - aliveCount));
    if (allowed <= 0) return;
    const sp = pickOffFovSpawnPoint(this.player.x, this.player.z, this.player.yaw, targetX, targetZ, 26, 46);
    const hpMult = this.difficulty === 'scavenger' ? 0.8 : this.difficulty === 'hardcore' ? 1.35 : 1.0;
    const pack = spawnAlertedInfectedPack(this.world, sp.x, sp.z, allowed, targetX, targetZ, hpMult);
    if (pack.length > 0) {
      this.infected.push(...pack);
    }
  }

  private findNearestTownPoi(x: number, z: number, maxDistM = 75): { id: string; name: string; x: number; z: number } | null {
    let best: { id: string; name: string; x: number; z: number } | null = null;
    let bestD = maxDistM;
    for (const p of this.genWorld.pois) {
      if (p.kind !== 'town') continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) {
        bestD = d;
        best = { id: `${p.name}_${Math.round(p.x)}_${Math.round(p.z)}`, name: p.name, x: p.x, z: p.z };
      }
    }
    return best;
  }

  private triggerCarExplosion(p: WorldPropPlacement): void {
    if (this.explodedCarIds.has(p.id)) return;
    this.explodedCarIds.add(p.id);
    this.carAlarms.delete(p.id);
    this.carHealth.set(p.id, 0);
    p.meta = 'charred';
    this.propsRenderer.rebuildProp(p);

    const wx = p.x;
    const wy = p.y + 1.1;
    const wz = p.z;
    this.audio.playExplosionBoom(1.35);
    this.trauma = Math.min(1, this.trauma + 0.92);
    this.pushBanner('VEHICLE EXPLODED — HEAVY NOISE SIGNATURE!');
    this.soundStimuli.push({ x: wx, y: wy, z: wz, db: 142, age: 0 });
    if (this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'explosion', x: wx, y: wy, z: wz, radiusM: 9.0 });
    }
    notifyRaidersOfGunshot(this.raiders, wx, wz, false, this.world, wy);
    // Destroy nearby NON-GROUND blocks (walls, doors, windows, crates, props) without blowing craters in the ground!
    const cvx = Math.floor(wx / VOXEL_SIZE);
    const cvy = Math.floor(p.y / VOXEL_SIZE);
    const cvz = Math.floor(wz / VOXEL_SIZE);
    const carExpRes = this.world.detonateExplosion(cvx, cvy + 1, cvz, 5, cvy + 1);
    if (carExpRes.burntCrops > 0) {
      this.pushFeed(`Blast scorched ${carExpRes.burntCrops} nearby crops.`);
    }
    // Escalate: immediate off-FOV zombie wave + follow-up zombies + delayed raider scouting squad!
    const nearTown = this.findNearestTownPoi(wx, wz, 82);
    const esc = createExplosionEscalation(this.nextScoutWaveId++, wx, wz, Math.random, nearTown?.name);
    this.spawnOffFovZombiesToward(wx, wz, esc.immediateZombieCount);
    this.pendingScoutWaves.push(...esc.pendingWaves);
    this.pushFeed('Blast echoed across the valley — infected & raiders may investigate.');
    // Bigger, punchier multi-layered explosion boom VFX
    this.spawnParticles(wx, wy, wz, 48, 0xffa642, 10.5, 0.22);
    this.spawnParticles(wx, wy + 0.4, wz, 28, 0xfff1a8, 12.0, 0.14);
    this.spawnParticles(wx, wy + 0.9, wz, 34, 0x26211e, 7.2, 0.28);

    const blastR = 9.0;
    for (const inf of this.infected) {
      if (!inf.alive) continue;
      const d = Math.hypot(inf.x - wx, inf.y + 0.8 - wy, inf.z - wz);
      if (d < blastR && this.hasClearLineOfSight(wx, wy + 0.3, wz, inf.x, inf.y + 0.8, inf.z)) {
        const hit = applyInfectedBallisticHit(inf, 'torso', (1 - d / (blastR + 0.5)) * 5600, 5, (inf.x - wx) || 1, (inf.z - wz) || 1);
        if (hit.killed) this.handleInfectedKilled(inf);
      }
    }
    for (const r of this.raiders) {
      if (!r.alive) continue;
      const d = Math.hypot(r.x - wx, r.y + 1.0 - wy, r.z - wz);
      if (d < blastR && this.hasClearLineOfSight(wx, wy + 0.3, wz, r.x, r.y + 1.0, r.z)) {
        const hit = applyRaiderHit(r, 'torso', (1 - d / (blastR + 0.5)) * 5600, (r.x - wx) || 1, (r.z - wz) || 1, this.world);
        if (hit.killed) this.handleRaiderKilled(r);
      }
    }
    for (const npc of this.npcs) {
      if (!npc.alive) continue;
      const d = Math.hypot(npc.x - wx, npc.y + 1.0 - wy, npc.z - wz);
      if (d < blastR && this.hasClearLineOfSight(wx, wy + 0.3, wz, npc.x, npc.y + 1.0, npc.z)) {
        const nDmg = Math.round((1 - d / (blastR + 0.5)) * 145);
        this.applyStealthNpcAttack(npc, nDmg, false, undefined, true, true, npc.x, npc.y + 1.0, npc.z, (npc.x - wx) || 1, 0.25, (npc.z - wz) || 1);
      }
    }
    const playerD = Math.hypot(this.player.x - wx, this.player.y + 0.9 - wy, this.player.z - wz);
    if (
      playerD < blastR - 0.4 &&
      this.playMode !== 'creative' &&
      !this.adminGodMode &&
      this.hasClearLineOfSight(wx, wy + 0.3, wz, this.player.x, this.player.y + 0.9, this.player.z)
    ) {
      const totalArmor = computeGearStats(this.equippedGear, this.skills.endurance.level).totalArmor;
      const dmg = Math.round((1 - playerD / blastR) * 82 * (1 - totalArmor * 0.7));
      applyPlayerTrauma(this.player, 'thorax', dmg, 0.45, 0);
      this.damageFlashTimer = 0.54;
    }
    this.fireSim.igniteRadius(this.world, cvx, cvy, cvz, 4, 34);
    for (const next of carExpRes.chainCenters) {
      this.triggerBarrelExplosion(next.vx, next.vy, next.vz, 1);
    }
    this.recheckAirdropsSupport();
    this.remeshAllDirtySubchunks(4.0);
  }

  // =========================================================================
  // Multiplayer Connection & Sync Orchestration
  // =========================================================================

  isMultiplayerConnected(): boolean {
    return this.mpClient?.getStatus() === 'connected';
  }

  getMultiplayerJoinAddress(): string {
    return this.mpClient?.getJoinLabel() || this.mpPendingJoinLabel || '';
  }

  connectMultiplayer(opts: {
    address: string;
    password?: string;
    playerName: string;
    outfitHex: number;
    playMode?: PlayMode;
    joinLabel?: string;
    onStatus?: (status: MpConnectionStatus, detail?: string) => void;
  }): void {
    this.disconnectMultiplayer(false);
    this.playerOutfitHex = opts.outfitHex;
    this.mpPendingJoinLabel = opts.joinLabel || opts.address.trim();

    this.mpClient = new ScarredMpClient({
      onStatus: (status, detail) => {
        opts.onStatus?.(status, detail);
        if (status === 'disconnected' || status === 'error') {
          this.remotePlayerRenderer.clear();
          this.mpSleepRequested = false;
          this.mpContainerId = null;
          if (this.mode === 'playing' && status === 'disconnected') {
            this.pushBanner('Disconnected from multiplayer server.');
          }
          if (this.worldReady) this.emitHud();
        }
      },
      onWelcome: (msg) => {
        this.mpSuppressNetEmit = true;
        try {
          this.setupWorldSession({
            seed: msg.config.seed,
            weatherPreset: msg.weatherPreset,
            startingBiome: msg.config.startingBiome,
            // Server playMode & lootDifficulty are authoritative in multiplayer
            playMode: msg.config.playMode,
            difficulty: this.difficulty,
            lootDifficulty: msg.config.lootDifficulty ?? 'balanced',
            characterName: opts.playerName,
            worldName: msg.config.worldName,
            skipPlaneCrash: true,
          });
          this.climate.timeOfDayHours = msg.timeOfDayHours;
          this.climate.dayCount = msg.dayCount;

          // Apply late-join voxel deltas & block facings cleanly
          for (const d of msg.voxelDeltas) {
            this.applyRemoteVoxelDelta(d);
          }
          if (msg.blockFacings) {
            for (const bf of msg.blockFacings) {
              this.world.setBlockFacing(bf.vx, bf.vy, bf.vz, (((Math.round(bf.yaw) % 4) + 4) % 4) as 0 | 1 | 2 | 3);
            }
          }
          // Apply authoritative door states
          for (const dr of msg.doors) {
            this.applyRemoteDoorState(dr);
          }
          // Apply synced cooking stations
          if (msg.cookingStations) {
            for (const cs of msg.cookingStations) {
              const safe = sanitizeCookingStationState(cs);
              if (safe) this.cookingStations.set(safe.stationKey, safe);
            }
          }
          // Remove already-picked world loot idempotently & restore dropped world items
          const pickedSet = new Set(msg.pickedLootIds);
          for (const item of this.worldLoot) {
            if (pickedSet.has(String(item.id))) item.pickedUp = true;
          }
          if (msg.worldDrops) {
            for (const wd of msg.worldDrops) {
              this.applyRemoteWorldDrop(wd);
            }
          }
          this.lootRenderer.sync(this.worldLoot, msg.spawn.x, msg.spawn.z, this.simTime, this.settings.showGroundItemRings !== false);

          // Apply saved container states
          for (const cs of msg.containerStates) {
            const cnt = this.findContainerById(cs.containerId);
            if (cnt) {
              cnt.slots = cs.slots.map((s) => (s ? { ...s } : null));
              cnt.opened = true;
            }
          }

          // Multiplayer-only parachute insertion kit: random low-caliber pistol + matching ammo, random melee, bandages, canteen & randomized outfit
          if (this.playMode !== 'creative') {
            const mpPistol = pickRandomStarterPistol();
            const mpMelee = pickRandomStarterMelee();
            this.equippedGear = createInitialEquippedGear(true);
            this.gearHudVersion++;
            this.syncFirstPersonClothing();
            this.inventory.slots.fill(null);
            addItemToGrid(
              this.inventory.slots,
              makeWeaponInventoryItem(mpPistol.code, FIREARM_DISPLAY_LABELS[mpPistol.code] ?? mpPistol.code),
            );
            addItemToGrid(this.inventory.slots, makeMeleeInventoryItem(mpMelee));
            addItemToGrid(this.inventory.slots, makeMedicalInventoryItem('bandage', 3));
            addItemToGrid(this.inventory.slots, makeCookwareInventoryItem('canteen'));
            addItemToGrid(this.inventory.slots, makeAmmoInventoryItem(mpPistol.ammoKey, mpPistol.ammoCount));
            this.ownedWeaponCodes = [mpPistol.code];
            this.ammoReserves = {
              rifle3006: 0,
              carbine300blk: 0,
              shotgun12ga: 0,
              pistol9mm: mpPistol.ammoKey === 'pistol9mm' ? mpPistol.ammoCount : 0,
              rimfire22: mpPistol.ammoKey === 'rimfire22' ? mpPistol.ammoCount : 0,
              arrows: 0,
            };
            const pistolState = this.weaponsByCode[mpPistol.code];
            if (pistolState) {
              pistolState.ammoInMag = pistolState.magCapacity;
              pistolState.reserveAmmo = mpPistol.ammoCount;
              pistolState.chambered = true;
            }
            this.syncOwnedWeaponsFromInventory();
            this.rebuildHotbarWheel();
          }

          const dropGroundY = Math.max(
            msg.spawn.y,
            this.world.getGroundHeightAt(msg.spawn.x, msg.spawn.z),
          );
          this.player.x = msg.spawn.x;
          this.player.y = dropGroundY + 52;
          this.player.z = msg.spawn.z;
          this.player.yaw = msg.spawn.yaw;
          this.player.vx = 0;
          this.player.vy = -2.2;
          this.player.vz = 0;
          this.player.grounded = false;
          this.lastAirVy = 0;
          this.mpStagingActive = true;
          this.mpStagingWorldName = msg.config.worldName;
if(typeof document!=='undefined'&&document.pointerLockElement)document.exitPointerLock();
          this.mpStagingAnchor = { x: msg.spawn.x, y: dropGroundY, z: msg.spawn.z };
          this.mpStagingOrbitAngle = msg.spawn.yaw;
          this.stopMultiplayerParachute(false);
          this.syncFirstPersonClothing();

          this.remotePlayerRenderer.syncState(msg.players, msg.playerId);
          this.mpSleepRequested = false;
          this.mpContainerId = null;
          this.sleepTimer = 0;
          this.sleepFadeAlpha = 0;
          this.remeshAllDirtySubchunks(4.0);

          this.audio.unlock();
          this.audio.stopTitleMusic();
          this.mode = 'playing';
          this.externalModalOpen = false;
          this.emitHud();
          this.pushBanner(`Connected to ${msg.config.worldName} — Click START to drop in!`);
          this.emitHud();
        } finally {
          this.mpSuppressNetEmit = false;
        }
      },
      onSnapshot: (msg) => {
        const localId = this.mpClient?.getPlayerId() ?? null;
        this.remotePlayerRenderer.syncState(msg.players, localId);
        // Reconcile authoritative AI state from MP server snapshots using lazily built O(1) id Maps
        if (Array.isArray(msg.ai) && msg.ai.length > 0) {
          let infById: Map<number, InfectedEntity> | null = null;
          let raiderById: Map<number, RaiderEntity> | null = null;
          let wildById: Map<number, WildlifeEntity> | null = null;
          for (const snap of msg.ai) {
            if (snap.kind === 'infected' && typeof snap.id === 'number') {
              if (!infById) {
                infById = new Map<number, InfectedEntity>();
                for (let i = 0; i < this.infected.length; i++) infById.set(this.infected[i].id, this.infected[i]);
              }
              const inf = infById?.get(snap.id);
              if (inf) {
                inf.x += (snap.x - inf.x) * 0.45;
                inf.y += (snap.y - inf.y) * 0.45;
                inf.z += (snap.z - inf.z) * 0.45;
                inf.yaw = snap.yaw;
                inf.hp = snap.hp;
                inf.alive = snap.alive;
                if (typeof snap.isSwimming === 'boolean') inf.isSwimming = snap.isSwimming;
                if (snap.deathImpulseX !== undefined) (inf as { deathImpulseX?: number }).deathImpulseX = snap.deathImpulseX;
                if (snap.deathImpulseZ !== undefined) (inf as { deathImpulseZ?: number }).deathImpulseZ = snap.deathImpulseZ;
                if (snap.deathZone !== undefined) (inf as { deathZone?: string }).deathZone = snap.deathZone;
              }
            } else if (snap.kind === 'raider' && typeof snap.id === 'number') {
              if (!raiderById) {
                raiderById = new Map<number, RaiderEntity>();
                for (let i = 0; i < this.raiders.length; i++) raiderById.set(this.raiders[i].id, this.raiders[i]);
              }
              const r = raiderById?.get(snap.id);
              if (r) {
                r.x += (snap.x - r.x) * 0.45;
                r.y += (snap.y - r.y) * 0.45;
                r.z += (snap.z - r.z) * 0.45;
                r.yaw = snap.yaw;
                r.hp = snap.hp;
                r.alive = snap.alive;
                if (snap.weaponCode) r.weaponCode = snap.weaponCode;
                if (typeof snap.inCover === 'boolean') r.inCover = snap.inCover;
                if (typeof snap.isSwimming === 'boolean') (r as { isSwimming?: boolean }).isSwimming = snap.isSwimming;
                if (typeof snap.meleeSwingTimer === 'number') r.meleeSwingTimer = snap.meleeSwingTimer;
                if (snap.role) (r as { role?: string }).role = snap.role;
              }
            } else if (snap.kind === 'wildlife' && typeof snap.id === 'number') {
              if (!wildById) {
                wildById = new Map<number, WildlifeEntity>();
                for (let i = 0; i < this.wildlife.length; i++) wildById.set(this.wildlife[i].id, this.wildlife[i]);
              }
              const a = wildById?.get(snap.id);
              if (a) {
                a.x += (snap.x - a.x) * 0.45;
                a.y += (snap.y - a.y) * 0.45;
                a.z += (snap.z - a.z) * 0.45;
                a.yaw = snap.yaw;
                a.hp = snap.hp;
                a.alive = snap.alive;
                if (typeof snap.isSwimming === 'boolean') (a as { isSwimming?: boolean }).isSwimming = snap.isSwimming;
              }
            }
          }
        }
        // Keep weather preset & dynamic live weather parameters synced with server (without clobbering clock!)
        if (msg.weatherPreset && msg.weatherPreset !== this.climate.preset) {
          applyWeatherPreset(this.climate, msg.weatherPreset, true, true);
        }
        if (typeof msg.rainIntensity === 'number') this.climate.rainIntensity = msg.rainIntensity;
        if (typeof msg.snowIntensity === 'number') this.climate.snowIntensity = msg.snowIntensity;
        if (typeof msg.windSpeedMs === 'number') this.climate.windSpeedMs = msg.windSpeedMs;
        if (typeof msg.visibilityM === 'number') this.climate.visibilityM = msg.visibilityM;
        if (typeof msg.ambientTempC === 'number') this.climate.ambientTempC = msg.ambientTempC;
        // Smoothly keep server clock & day count synced
        if (!this.sleepTimer) {
          this.climate.dayCount = msg.dayCount;
          const diff = msg.timeOfDayHours - this.climate.timeOfDayHours;
          if (Math.abs(diff) > 0.25 && Math.abs(diff) < 20) {
            this.climate.timeOfDayHours = msg.timeOfDayHours;
          } else {
            this.climate.timeOfDayHours += diff * 0.2;
          }
        }
      },
      onPlayerJoin: (p) => {
        this.pushFeed(`${p.name} joined the valley.`);
        this.chatLog.push({ id: this.nextChatId++, kind: 'world', sender: 'SERVER', text: `${p.name} joined the valley.`, timestampMs: Date.now() });
        if (this.chatLog.length > 60) this.chatLog.shift();
        this.emitHud();
      },
      onPlayerLeave: (_id, name) => {
        this.pushFeed(`${name} left the valley.`);
        this.chatLog.push({ id: this.nextChatId++, kind: 'world', sender: 'SERVER', text: `${name} left the valley.`, timestampMs: Date.now() });
        if (this.chatLog.length > 60) this.chatLog.shift();
        this.emitHud();
      },
      onTeamsSync: (teams) => {
        this.customTeams = teams;
        this.remotePlayerRenderer.setCustomTeams(teams);
        saveCustomTeams(teams);
        this.hudDirty = true;
        this.emitHud();
      },
      onVoxelDelta: (delta, byPlayerId) => {
        if (byPlayerId === this.mpClient?.getPlayerId()) return;
        this.applyRemoteVoxelDelta(delta);
      },
      onVoxelBatch: (deltas, byPlayerId) => {
        if (byPlayerId === this.mpClient?.getPlayerId()) return;
        this.applyRemoteVoxelBatch(deltas);
      },
      onBlockFacing: (facing, byPlayerId) => {
        if (byPlayerId === this.mpClient?.getPlayerId()) return;
        this.world.setBlockFacing(facing.vx, facing.vy, facing.vz, (((Math.round(facing.yaw) % 4) + 4) % 4) as 0 | 1 | 2 | 3);
      },
      onCookingSync: (station, byPlayerId) => {
        if (byPlayerId === this.mpClient?.getPlayerId()) return;
        const safe = sanitizeCookingStationState(station);
        if (safe) {
          this.cookingStations.set(safe.stationKey, safe);
          this.cookingSnapCache.delete(safe.stationKey);
          this.emitHud();
        }
      },
      onWorldDrop: (drop, byPlayerId) => {
        if (byPlayerId === this.mpClient?.getPlayerId()) return;
        this.applyRemoteWorldDrop(drop);
        this.lootRenderer.sync(this.worldLoot, this.player.x, this.player.z, this.simTime, this.settings.showGroundItemRings !== false);
      },
      onExplosion: (x, y, z, radiusM, byPlayerId) => {
        if (byPlayerId === this.mpClient?.getPlayerId()) return;
        this.spawnParticles(x, y, z, 24, 0xf28c3d, 7.2, 0.14);
        this.spawnParticles(x, y + 0.5, z, 14, 0x3b3530, 5.0, 0.18);
        this.soundStimuli.push({ x, y, z, db: 136, age: 0 });
        // Convert matching nearby vehicle prop into a permanent charred wreck on remote MP clients too!
        for (const vp of this.props) {
          if (!isVehiclePropKind(vp.kind) || vp.meta === 'charred') continue;
          if (Math.hypot(vp.x - x, vp.z - z) < 3.6 && Math.abs(vp.y + 1.0 - y) < 3.5) {
            this.explodedCarIds.add(vp.id);
            this.carAlarms.delete(vp.id);
            this.carHealth.set(vp.id, 0);
            vp.meta = 'charred';
            this.propsRenderer.rebuildProp(vp);
          }
        }
        const d = Math.hypot(x - this.player.x, z - this.player.z);
        if (d < Math.max(24, radiusM * 10)) {
          this.audio.playExplosionBoom();
          this.trauma = Math.min(1, this.trauma + Math.max(0.1, (1 - d / 24) * 0.65));
        }
      },
      onCarAlarm: (propId, x, y, z, remaining, byPlayerId) => {
        if (byPlayerId === this.mpClient?.getPlayerId()) return;
        if (this.explodedCarIds.has(propId)) return;
        const entry = createVehicleAlarmEntry(x, y, z);
        entry.remaining = remaining;
        this.carAlarms.set(propId, entry);
        this.soundStimuli.push({ x, y, z, db: 118, age: 0 });
        this.pushBanner('CAR ALARM TRIGGERED — INFECTED INCOMING!');
      },
      onTownEvent: (msg) => {
        if (msg.byPlayerId === this.mpClient?.getPlayerId()) return;
        const threatLabel =
          msg.threatKind === 'mixed'
            ? 'ZOMBIES & RAIDERS'
            : msg.threatKind === 'raiders'
              ? 'RAIDERS'
              : 'ZOMBIES';
        if (msg.status === 'started') {
          this.pushBanner(`DEFEND "${msg.townName.toUpperCase()}" FROM ${threatLabel}!`);
          this.pushFeed(`Town Alert: ${msg.townName} is under attack by ${threatLabel.toLowerCase()}!`);
        } else if (msg.status === 'victory') {
          const rep = msg.repDelta ?? 35;
          const scrip = msg.scripDelta ?? 0;
          this.townReputation = Math.min(100, this.townReputation + rep);
          this.factionTownRep = clampFactionRep(this.factionTownRep + rep * 2);
          this.scripWallet = clampScripWallet(this.scripWallet + scrip);
          this.pushBanner(`${msg.townName.toUpperCase()} DEFENDED! +${rep} REP`);
          this.pushFeed(`Saved ${msg.townName}! Town Rep +${rep}, +${scrip} scrip.`);
        } else if (msg.status === 'failed') {
          const rep = msg.repDelta ?? -20;
          this.townReputation = Math.max(-100, this.townReputation + rep);
          this.factionTownRep = clampFactionRep(this.factionTownRep + rep * 2);
          this.pushBanner(`${msg.townName.toUpperCase()} OVERRUN!`);
        }
      },
      onBikeSync: (msg) => {
        if (msg.byPlayerId === this.mpClient?.getPlayerId()) return;
        let bike = this.bicycles.find((b) => b.id === msg.id);
        if (!bike) {
          bike = createBicycle(msg.x, msg.y, msg.z, msg.yaw, msg.kind);
          bike.id = msg.id;
          this.bicycles.push(bike);
        }
        const isLocalDriver = this.mountedBikeId === bike.id && this.mountedVehicleSeat === 0;
        if (!isLocalDriver) {
          bike.x = msg.x;
          bike.y = msg.y;
          bike.z = msg.z;
          bike.yaw = msg.yaw;
          bike.speed = msg.speed;
          bike.leanRoll = msg.leanRoll;
          bike.steerInput = msg.steerInput;
          bike.mounted = msg.mounted;
        }
        const isLocalPassenger = this.mountedBikeId === bike.id && this.mountedVehicleSeat === 1;
        if (!isLocalPassenger) {
          bike.passengerMounted = msg.passengerMounted;
        }
        bike.hasCrate = msg.hasCrate;
        if (msg.hasCrate) ensureMopedCrateSlots(bike);
      },
      onCollapse: (msg) => {
        this.mpSuppressNetEmit = true;
        try {
          const batch: NetVoxelDelta[] = [];
          for (const v of msg.event.removedVoxels) {
            this.world.setBlock(v.vx, v.vy, v.vz, BLOCK_IDS.AIR, true);
            batch.push({ vx: v.vx, vy: v.vy, vz: v.vz, blockId: BLOCK_IDS.AIR });
            this.collapseBedsSupportedByBlock(v.vx, v.vy, v.vz, true);
          }
          this.recordVoxelBatch(batch);
        } finally {
          this.mpSuppressNetEmit = false;
        }
      },
      onDoorToggle: (door, byPlayerId) => {
        if (byPlayerId === this.mpClient?.getPlayerId()) return;
        this.applyRemoteDoorState(door);
      },
      onContainerLock: (containerId, byPlayerId, denied) => {
        const localId = this.mpClient?.getPlayerId();
        if (denied && byPlayerId !== localId) {
          if (this.mpContainerId === containerId) {
            this.mpContainerId = null;
            this.openLootTarget = null;
            this.openLootRef = null;
            this.acquirePointerLock();
            this.pushBanner('Another survivor is currently looting that container.');
            this.emitHud();
          }
        }
      },
      onContainerUpdate: (containerId, slots) => {
        const cnt = this.findContainerById(containerId);
        if (cnt) {
          cnt.slots = slots.map((s) => (s ? { ...s } : null));
          cnt.opened = true;
        }
        if (this.openLootTarget && this.openLootTarget.targetId === containerId && this.openLootRef) {
          this.openLootRef.grid = slots.map((s) => (s ? { ...s } : null));
          this.openLootTarget.slots = [...this.openLootRef.grid];
          this.emitHud();
        }
      },
      onLootPicked: (lootId, byPlayerId, accepted) => {
        if (!accepted && byPlayerId === this.mpClient?.getPlayerId()) return;
        const item = this.worldLoot.find((l) => String(l.id) === lootId);
        if (item && !item.pickedUp) {
          item.pickedUp = true;
          this.lootRenderer.sync(this.worldLoot, this.player.x, this.player.z, this.simTime, this.settings.showGroundItemRings !== false);
        }
      },
      onProjectile: (proj) => {
        if (proj.ownerId === this.mpClient?.getPlayerId()) return;
        const dirLen = Math.hypot(proj.dx, proj.dy, proj.dz) || 1;
        this.projectiles.push({
          id: -Math.floor(Math.random() * 1000000) - 1,
          x: proj.x,
          y: proj.y,
          z: proj.z,
          prevX: proj.x,
          prevY: proj.y,
          prevZ: proj.z,
          vx: (proj.dx / dirLen) * 190,
          vy: (proj.dy / dirLen) * 190,
          vz: (proj.dz / dirLen) * 190,
          bulletMassKg: 0.0095,
          ballisticCoeff: 0.36,
          armorPenClass: 0,
          supersonic: !proj.suppressed,
          age: 0,
          alive: true,
          ricocheted: false,
          weaponCode: proj.weaponCode,
        });
        const dist = Math.hypot(proj.x - this.player.x, proj.z - this.player.z);
        if (proj.ownerId && !proj.suppressed) {
          const isShotgunFlash = proj.weaponCode.includes('shotgun') || proj.weaponCode.includes('870') || proj.weaponCode.includes('12ga');
          this.remotePlayerRenderer.triggerMuzzleFlash(proj.ownerId, isShotgunFlash ? 1.35 : 1.0, isShotgunFlash ? 1.3 : 0.9);
        }
        if (dist < 185) {
          const isShotgun = proj.weaponCode.includes('shotgun') || proj.weaponCode.includes('870') || proj.weaponCode.includes('12ga');
          const sp = computeSpatialAudioParams(
            this.player.x,
            this.player.y + this.player.eyeHeight,
            this.player.z,
            this.player.yaw,
            proj.x,
            proj.y,
            proj.z,
            proj.suppressed ? 65 : 185,
            this.settings.audioPreset ?? 'headphones',
            this.settings.spatialStrength ?? 1.0,
          );
          if (sp.audible) {
            this.audio.playRemoteGunshot(
              dist,
              sp.pan,
              sp.lowpassHz,
              sp.reverbSend,
              Boolean(proj.suppressed),
              isShotgun,
            );
          }
        }
      },
      onPlayerDamage: (msg) => {
        if (msg.targetId === this.mpClient?.getPlayerId()) {
          if (this.adminGodMode) return;
          const zoneMap: Record<string, 'head' | 'neck' | 'thorax' | 'abdomen' | 'pelvis' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg'> = {
            head: 'head', neck: 'neck', thorax: 'thorax', abdomen: 'abdomen', pelvis: 'pelvis',
            leftArm: 'leftArm', left_arm: 'leftArm', rightArm: 'rightArm', right_arm: 'rightArm',
            leftLeg: 'leftLeg', left_leg: 'leftLeg', rightLeg: 'rightLeg', right_leg: 'rightLeg',
          };
          const validZone = zoneMap[msg.zone] ?? 'thorax';
          applyPlayerTrauma(this.player, validZone, Math.max(1, msg.damage), 0.14, validZone === 'leftArm' || validZone === 'rightArm' || validZone === 'leftLeg' || validZone === 'rightLeg' ? 0.1 : 0);
          if (msg.hp <= 0) {
            this.player.bio.alive = false;
            this.player.bio.zones.thorax.hp = 0;
            this.closeAllUiOnDeath();
            this.spawnSurvivalDeathBackpack();
          }
          this.damageFlashTimer = 0.4;
          const joltScale = Math.min(1.25, 0.55 + msg.damage * 0.015);
          this.hitJoltPitch = Math.max(-0.14, Math.min(0.14, this.hitJoltPitch + 0.048 * joltScale));
          this.hitJoltYaw = Math.max(-0.14, Math.min(0.14, this.hitJoltYaw + (Math.random() - 0.5) * 0.065 * joltScale));
          this.hitJoltRoll = Math.max(-0.14, Math.min(0.14, this.hitJoltRoll + (Math.random() < 0.5 ? -1 : 1) * 0.052 * joltScale));
          this.trauma = Math.min(1, this.trauma + Math.min(0.55, 0.22 + msg.damage * 0.008));
          this.audio.playImpact('flesh', 0.95, 0, 0.4);
          this.emitHud();
        } else {
          const rp = this.mpClient?.getRemotePlayers().find((p) => p.id === msg.targetId);
          if (rp) {
            rp.hp = msg.hp;
            if (msg.hp <= 0) {
              rp.alive = false;
              rp.anim = 'dead';
            }
          }
        }
      },
      onSleepState: (status, wakeupHours) => {
        if (wakeupHours !== undefined) {
          this.mpSleepRequested = false;
          this.sleepTimer = 0;
          this.sleepFadeAlpha = 0;
          // Server snapshot carries authoritative dayCount — do NOT double-increment here!
          this.climate.timeOfDayHours = wakeupHours;
          this.player.bio.stamina = 100;
          this.player.bio.coreTempC = Math.max(this.player.bio.coreTempC, 36.8);
          for (const z of Object.values(this.player.bio.zones)) {
            z.hp = Math.min(100, z.hp + 35);
          }
          this.pushBanner(`Morning — all survivors rested (Day ${this.climate.dayCount}).`);
        } else if (status.sleeping > 0) {
          this.pushFeed(`${status.sleeping}/${status.total} players sleeping...`);
        }
        this.emitHud();
      },
      onPlayerRespawn: (msg) => {
        if (msg.playerId === this.mpClient?.getPlayerId()) {
          this.player.x = msg.x;
          this.player.y = msg.y;
          this.player.z = msg.z;
          this.player.yaw = msg.yaw;
          this.player.vx = 0;
          this.player.vy = msg.parachute ? -2.2 : 0;
          this.player.vz = 0;
          this.player.bio.alive = true;
          this.player.bio.bloodMl = 5000;
          this.player.bio.stamina = 100;
          this.player.bio.coreTempC = 37.0;
          this.player.bio.foodPoisoning = 0;
          this.player.bio.infection = 0;
          this.player.bio.radiationMsv = 0;
          for (const z of Object.values(this.player.bio.zones)) {
            z.hp = 100;
            z.bleeding = 0;
            z.fractured = false;
          }
          this.player.oxygenPct = 100;
          this.mpSleepRequested = false;
          this.sleepTimer = 0;
          this.sleepFadeAlpha = 0;
          this.handledDeathPack = false;
          this.mode = 'playing';
          this.externalModalOpen = false;
          if (msg.parachute) {
            this.player.grounded = false;
            this.lastAirVy = 0;
            this.startMultiplayerParachute();
            this.pushBanner(
              this.respawnBedDestroyed
                ? 'Your bed was destroyed — parachuting back in!'
                : 'Parachuting back into the valley!',
            );
            this.respawnBedDestroyed = false;
          } else {
            this.stopMultiplayerParachute(false);
            this.player.grounded = true;
            this.pushBanner(`Respawned at ${this.respawnBed?.label ?? 'your bed'}`);
          }
          this.acquirePointerLock();
          this.emitHud();
        }
      },
      onChat: (speaker, text) => {
        this.chatLog.push({
          id: this.nextChatId++,
          kind: 'chat',
          sender: speaker,
          text,
          timestampMs: Date.now(),
        });
        if (this.chatLog.length > 48) this.chatLog.shift();
        this.pushFeed(`${speaker}: ${text}`, false);
        this.emitHud();
      },
      onAdminEffect: (msg) => {
        const myId = this.mpClient?.getPlayerId();
        if (msg.cmd === 'set_time' && typeof msg.hours === 'number') {
          this.climate.timeOfDayHours = ((msg.hours % 24) + 24) % 24;
          this.pushFeed(`Admin set time to ${Math.floor(this.climate.timeOfDayHours)}:00.`);
        } else if (msg.cmd === 'set_weather' && msg.weather) {
          applyWeatherPreset(this.climate, msg.weather, true, true);
          this.remeshAllDirtySubchunks(4.0);
          this.pushFeed(`Admin changed weather to ${msg.weather}.`);
        } else if (msg.cmd === 'set_godmode' && msg.targetId === myId) {
          this.adminGodMode = Boolean(msg.enabled);
          this.pushFeed(`God Mode ${this.adminGodMode ? 'ENABLED' : 'DISABLED'}.`);
        } else if (msg.cmd === 'set_invisible' && msg.targetId === myId) {
          this.adminInvisible = Boolean(msg.enabled);
          this.pushFeed(`Invisibility ${this.adminInvisible ? 'ENABLED' : 'DISABLED'}.`);
        } else if (msg.cmd === 'teleport' && msg.targetId === myId && typeof msg.x === 'number' && typeof msg.y === 'number' && typeof msg.z === 'number') {
          this.player.x = msg.x;
          this.player.y = msg.y;
          this.player.z = msg.z;
          this.player.vx = 0;
          this.player.vy = 0;
          this.player.vz = 0;
          this.pushFeed('Teleported by admin.');
        } else if (msg.cmd === 'set_playmode' && msg.targetId === myId && (msg.playMode === 'creative' || msg.playMode === 'survival')) {
          this.playMode = msg.playMode;
          if (msg.playMode === 'creative') {
            applyCreativeInvincibility(this.player);
          }
          this.rebuildHotbarWheel();
          this.pushFeed(`Game mode set to ${msg.playMode.toUpperCase()} by admin.`);
        } else if (msg.cmd === 'heal_player' && msg.targetId === myId) {
          applyCreativeInvincibility(this.player);
          this.pushFeed('Fully healed & restored by admin.');
        } else if (msg.cmd === 'clear_inv' && msg.targetId === myId) {
          this.inventory.slots.fill(null);
          this.ownedWeaponCodes = [];
          this.equippedFoodSlotIdx = null;
          this.eatElapsedSec = 0;
          this.rebuildHotbarWheel();
          this.pushFeed('Inventory cleared by admin.');
        }
        this.emitHud();
      },
      onFlagClaimed: (msg) => {
        const hex = worldToTerritoryHex(msg.x, msg.z);
        const matchingTeam = this.customTeams.find((t) => t.id === msg.teamId);
        const primaryHex = matchingTeam ? matchingTeam.primaryHex : (msg.primaryHex ?? 0xc85c28);
        const emblemPixels = matchingTeam?.emblemPixels ?? msg.emblemPixels;
        conquerConnectedFactionHexes(
          this.factionTerritoryState,
          hex.q,
          hex.r,
          {
            teamId: msg.teamId,
            teamName: msg.teamName,
            primaryHex,
            emblemPixels,
          },
          this.climate.dayCount,
        );
        this.spawnPlantedFlagMesh(
          `${msg.teamId}_${Math.round(msg.x)}_${Math.round(msg.z)}`,
          msg.x,
          msg.y,
          msg.z,
          primaryHex,
          emblemPixels,
        );
        this.pushFeed(`${msg.teamName} claimed sector (${hex.q}, ${hex.r})!`);
        this.emitHud();
      },
    });

    this.mpClient.connect({
      ...opts,
      gear: serializeNetGearSignature(this.equippedGear),
      team: this.playerTeam,
    });
  }

  disconnectMultiplayer(emitStatus = true): void {
    if (this.mpContainerId && this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'container_close', containerId: this.mpContainerId });
    }
    this.mpContainerId = null;
    this.mpSleepRequested = false;
    this.respawnBed = null;
    this.respawnBedDestroyed = false;
    this.mpPendingJoinLabel = '';
    this.mpStagingActive = false;
    this.mpPauseOpen = false;
this.mpStagingWorldName = '';
    if (this.mpClient) {
      this.mpClient.disconnect(emitStatus);
      this.mpClient = null;
    }
    if (this.remotePlayerRenderer) {
      this.remotePlayerRenderer.clear();
    }
  }

  sendMpChat(text: string): void {
    if (this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'chat', text });
    }
  }

  sendChatMessage(text: string): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (this.mpClient?.getStatus() === 'connected') {
      this.sendMpChat(trimmed);
      return;
    }
    this.chatLog.push({
      id: this.nextChatId++,
      kind: 'chat',
      sender: 'You',
      text: trimmed,
      timestampMs: Date.now(),
    });
    if (this.chatLog.length > 48) this.chatLog.shift();
    this.pushFeed(`You: ${trimmed}`, false);
    this.emitHud();
  }

  setRuntimeInfoCallback(cb: (info: RuntimeGraphicsInfo) => void): void {
    this.onRuntimeInfo = cb;
  }

  setBuildRadialListener(cb: (state: { open: boolean; mode: BuildWandMode; hoverIndex: number; wallScale: number }) => void): void {
    this.buildRadialListener = cb;
    this.emitBuildRadialState();
  }

  private emitBuildRadialState(): void {
    this.buildRadialListener?.({
      open: this.buildRadialOpen,
      mode: this.buildWandMode,
      hoverIndex: this.buildRadialHoverIndex,
      wallScale: this.buildWallScale,
    });
  }

  private closeBuildRadial(commit: boolean): void {
    if (!this.buildRadialOpen) return;
    this.buildRadialOpen = false;
    if (commit) {
      const spec = BUILD_WAND_MODES[this.buildRadialHoverIndex];
      if (spec && spec.id !== this.buildWandMode) {
        this.buildWandMode = spec.id;
        this.pushFeed(`Build Mode: ${spec.label}`);
      }
    }
    this.emitBuildRadialState();
  }

  setUiToggleCallbacks(callbacks: {
    toggleInventory?: () => void;
    toggleCraft?: () => void;
    toggleMap?: () => void;
    toggleChat?: () => void;
    togglePause?: () => void;
  }): void {
    this.uiToggleCallbacks = callbacks;
  }

  private findContainerById(id: string): WorldContainer | undefined {
    const worldCnt = this.containers.find((c) => c.id === id);
    if (worldCnt) return worldCnt;
    const vehCnt = this.vehicleContainers.get(id);
    if (vehCnt) return vehCnt;
    if (id.startsWith('moped_crate_')) {
      const bikeId = Number(id.slice('moped_crate_'.length));
      const bike = this.bicycles.find((b) => b.id === bikeId && b.kind === 'moped' && b.hasCrate);
      if (bike) {
        return this.getOrCreateMopedCrateContainer(bike);
      }
    }
    return undefined;
  }

  private getOrCreateMopedCrateContainer(bike: BicycleEntity): WorldContainer {
    const id = `moped_crate_${bike.id}`;
    const slots = ensureMopedCrateSlots(bike);
    const existing = this.vehicleContainers.get(id);
    if (existing) {
      existing.x = bike.x;
      existing.y = bike.y + 0.85;
      existing.z = bike.z;
      existing.yaw = bike.yaw;
      existing.slots = slots;
      return existing;
    }
    const created: WorldContainer = {
      id,
      kind: 'crate',
      label: 'Moped Cargo Crate',
      x: bike.x,
      y: bike.y + 0.85,
      z: bike.z,
      yaw: bike.yaw,
      searchable: true,
      lootTier: 'civilian',
      opened: true,
      slots,
    };
    this.vehicleContainers.set(id, created);
    return created;
  }

  private sendBikeSync(bike: BicycleEntity): void {
    if (this.mpClient?.getStatus() !== 'connected') return;
    this.mpClient.send({
      type: 'bike_sync',
      id: bike.id,
      kind: bike.kind === 'moped' ? 'moped' : 'bicycle',
      x: bike.x,
      y: bike.y,
      z: bike.z,
      yaw: bike.yaw,
      speed: bike.speed,
      leanRoll: bike.leanRoll,
      steerInput: bike.steerInput ?? 0,
      mounted: bike.mounted,
      passengerMounted: Boolean(bike.passengerMounted),
      hasCrate: Boolean(bike.hasCrate),
    });
  }

  private tryInteractMopedCrate(shiftHeld: boolean): boolean {
    if (!shiftHeld) return false;
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.getLeanedEyePos(_eye);
    let bestBike: BicycleEntity | null = null;
    let bestDist = 4.2;
    for (const bike of this.bicycles) {
      if (bike.kind !== 'moped') continue;
      const dx = bike.x - _eye.x;
      const dy = bike.y + 0.7 - _eye.y;
      const dz = bike.z - _eye.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist >= bestDist || dist < 0.05) continue;
      const dot = (dx * _fwd.x + dy * _fwd.y + dz * _fwd.z) / dist;
      if (dot < 0.82) continue;
      bestDist = dist;
      bestBike = bike;
    }
    if (!bestBike) return false;

    if (bestBike.hasCrate) {
      const cnt = this.getOrCreateMopedCrateContainer(bestBike);
      this.openContainerModal(cnt);
      return true;
    }

    if (bestBike.passengerMounted) {
      this.pushBanner('Someone is sitting on the moped 2nd seat!');
      return true;
    }

    const crateIdx = this.inventory.slots.findIndex((s) => s && s.code === 'moped_crate');
    if (crateIdx >= 0) {
      this.inventory.slots[crateIdx] = null;
      bestBike.hasCrate = true;
      ensureMopedCrateSlots(bestBike);
      this.audio.playMaterialImpact('wood', 'place');
      this.pushFeed('Strapped Moped Cargo Crate onto the 2nd seat! Shift+RMB to open.');
      this.sendBikeSync(bestBike);
      this.rebuildHotbarWheel();
      this.emitHud();
      return true;
    }
    this.pushBanner('Find a Moped Cargo Crate to mount on the 2nd seat.');
    return true;
  }

  private applyRemoteVoxelDelta(d: NetVoxelDelta): void {
    this.mpSuppressNetEmit = true;
    try {
      this.world.ensureColumn(Math.floor(d.vx / 16), Math.floor(d.vz / 16));
      this.world.setBlock(d.vx, d.vy, d.vz, d.blockId, true);
      this.recordVoxelDelta(d.vx, d.vy, d.vz, d.blockId);
      if (d.blockId === BLOCK_IDS.AIR) {
        this.collapseBedsSupportedByBlock(d.vx, d.vy, d.vz, true);
      }
    } finally {
      this.mpSuppressNetEmit = false;
    }
  }

  private applyRemoteVoxelBatch(deltas: NetVoxelDelta[]): void {
    if (deltas.length === 0) return;
    this.mpSuppressNetEmit = true;
    try {
      for (let i = 0; i < deltas.length; i++) {
        const d = deltas[i];
        this.world.ensureColumn(Math.floor(d.vx / 16), Math.floor(d.vz / 16));
        this.world.setBlock(d.vx, d.vy, d.vz, d.blockId, true);
        if (d.blockId === BLOCK_IDS.AIR) {
          this.collapseBedsSupportedByBlock(d.vx, d.vy, d.vz, true);
        }
      }
      this.recordVoxelBatch(deltas);
      this.doorScanAccum = 1.0;
      this.remeshAllDirtySubchunks(4.5);
    } finally {
      this.mpSuppressNetEmit = false;
    }
  }

  private applyRemoteWorldDrop(wd: NetWorldDrop): void {
    const targetId = String(wd.lootId);
    for (let i = 0; i < this.worldLoot.length; i++) {
      const id = this.worldLoot[i].id;
      if (String(id) === targetId) return;
    }
    const item = createWorldLootItem({
      kind: (wd.kind as WorldLootItem['kind']) ?? 'scrap',
      x: wd.x,
      y: wd.y,
      z: wd.z,
      yaw: wd.yaw ?? 0,
      label: wd.label,
      weaponCode: wd.weaponCode,
      attachmentId: wd.attachmentId,
      attachments: wd.attachments,
      cookwareId: wd.cookwareId as CookwareId | undefined,
      ammoAmount: wd.ammoAmount,
      expansionItemId: wd.expansionItemId,
    });
    this.worldLoot.push(item);
  }

  private applyRemoteDoorState(dr: NetDoorState): void {
    const id = this.world.getBlock(dr.vx, dr.vy, dr.vz);
    const openMap: Record<number, number> = {
      [BLOCK_IDS.PINE_DOOR_PANEL]: BLOCK_IDS.PINE_DOOR_OPEN,
      [BLOCK_IDS.IRON_DOOR_CLOSED]: BLOCK_IDS.IRON_DOOR_OPEN,
      [BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED]: BLOCK_IDS.VAULT_BLAST_DOOR_OPEN,
      [BLOCK_IDS.WOOD_TRAPDOOR_CLOSED]: BLOCK_IDS.WOOD_TRAPDOOR_OPEN,
      [BLOCK_IDS.VAULT_TRAPDOOR_CLOSED]: BLOCK_IDS.VAULT_TRAPDOOR_OPEN,
    };
    const closeMap: Record<number, number> = {
      [BLOCK_IDS.PINE_DOOR_OPEN]: BLOCK_IDS.PINE_DOOR_PANEL,
      [BLOCK_IDS.IRON_DOOR_OPEN]: BLOCK_IDS.IRON_DOOR_CLOSED,
      [BLOCK_IDS.VAULT_BLAST_DOOR_OPEN]: BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED,
      [BLOCK_IDS.WOOD_TRAPDOOR_OPEN]: BLOCK_IDS.WOOD_TRAPDOOR_CLOSED,
      [BLOCK_IDS.VAULT_TRAPDOOR_OPEN]: BLOCK_IDS.VAULT_TRAPDOOR_CLOSED,
    };
    const nextId = dr.open ? openMap[id] : closeMap[id];
    if (nextId === undefined) return;
    this.mpSuppressNetEmit = true;
    try {
      this.world.setBlock(dr.vx, dr.vy, dr.vz, nextId, false);
      this.recordVoxelDelta(dr.vx, dr.vy, dr.vz, nextId);
      const opening = dr.open;
      this.audio.playDoorToggle(id === BLOCK_IDS.IRON_DOOR_CLOSED || id === BLOCK_IDS.IRON_DOOR_OPEN, opening);
      this.doorScanAccum = 1.0;
      this.doorRenderer.forceScan();
    } finally {
      this.mpSuppressNetEmit = false;
    }
  }

  returnToTitle(): void {
    this.disconnectMultiplayer(false);
    this.respawnBed = null;
    this.respawnBedDestroyed = false;
    this.mpPauseOpen = false;
    this.mode = 'title';
    this.externalModalOpen = false;
    this.openLootTarget = null;
    this.openLootRef = null;
    this.activeNpcDialogue = null;
    this.inspectedNote = null;
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.mountedBikeId = null;
    this.inCave = false;
    this.attackIndicators = [];
    this.audio.setCaveAcoustics(false);
    this.keys.clear();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    // Ensure terrain around the crash clearing is loaded & meshed so title backdrop is never empty
    if (this.genWorld) {
      const cx = this.genWorld.crashBeacon.x;
      const cz = this.genWorld.crashBeacon.z;
      const loadR = Math.max(4, Math.min(24, Math.round(this.settings.renderDistanceChunks ?? 6)));
      const res = this.genWorld.streamAround(cx, cz, loadR, loadR + 3, 24);
      for (const evicted of res.evictedChunkKeys) {
        this.removeSubchunkMeshes(evicted);
      }
      this.remeshAllDirtySubchunks(4.0);
      this.lastLodVx = Number.NaN;
      this.updateDistantLodRings(true, cx, cz);
    }
    this.audio.startTitleMusic();
    this.emitHud();
  }

  pauseGame(): void {
    if (this.mode !== 'playing') return;
    if (this.mpClient?.getStatus() === 'connected') {
      // In multiplayer, never freeze time or stop the player character — just unlock pointer & show menu
      this.mpPauseOpen = true;
      this.mouseLeftDown = false;
      this.mouseRightDown = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      this.emitHud();
      return;
    }
    this.mode = 'paused';
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.keys.clear();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.emitHud();
  }

  /**
   * Zero-Click Menu-Exit Pointer Lock Re-Acquire:
   * Whenever ANY menu/modal/pause exits, immediately focuses the canvas and requests Pointer Lock
   * so mouse movement seamlessly looks around again without requiring a redundant canvas click!
   */
  resumeFromModal(): void {
    if (this.mpContainerId && this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'container_close', containerId: this.mpContainerId });
      this.mpContainerId = null;
    }
    this.externalModalOpen = false;
    this.openLootTarget = null;
    this.openLootRef = null;
    this.activeNpcDialogue = null;
    this.inspectedNote = null;
    this.weaponCustomizerOpen = false;
    this.activeCookingStationKey = null;
    this.mpPauseOpen = false;
    if (this.mode === 'paused') this.mode = 'playing';
    this.acquirePointerLock();
    this.emitHud();
  }

  private closeAllUiOnDeath(): void {
    if (this.mpContainerId && this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'container_close', containerId: this.mpContainerId });
      this.mpContainerId = null;
    }
    this.externalModalOpen = false;
    this.openLootTarget = null;
    this.openLootRef = null;
    this.activeNpcDialogue = null;
    this.inspectedNote = null;
    this.weaponCustomizerOpen = false;
    this.activeCookingStationKey = null;
    this.mpPauseOpen = false;
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.keys.clear();
    this.onModalAction?.('close_modals');
  }

  setExternalModalOpen(isOpen: boolean): void {
    this.externalModalOpen = isOpen;
    if (isOpen) {
      this.mouseLeftDown = false;
      this.mouseRightDown = false;
      this.keys.clear();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } else if (this.worldReady && this.mode === 'playing' && !this.hasAnyInternalModal()) {
      this.acquirePointerLock();
    }
    if (this.worldReady) this.emitHud();
  }

  setMapModalOpen(isOpen: boolean): void {
    if (this.mapModalOpen === isOpen) return;
    this.mapModalOpen = isOpen;
    if (this.worldReady && isOpen) this.emitHud();
  }

  private acquirePointerLock(): void {
    if (this.mode !== 'playing' || this.hasAnyInternalModal() || this.externalModalOpen) return;
    this.pointerLockGraceUntil = performance.now() + 900;
    try {
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== this.renderer.domElement && typeof active.blur === 'function') {
        active.blur();
      }
      this.renderer.domElement.focus?.({ preventScroll: true });
      if (document.pointerLockElement !== this.renderer.domElement && this.renderer.domElement.requestPointerLock) {
        const res = this.renderer.domElement.requestPointerLock() as unknown;
        if (res && typeof (res as Promise<unknown>).catch === 'function') {
          (res as Promise<unknown>).catch(() => {});
        }
      }
    } catch {
      // fallback drag/hover look still works
    }
  }

  private hasAnyInternalModal(): boolean {
    return (
      this.openLootTarget !== null ||
      this.activeNpcDialogue !== null ||
      this.inspectedNote !== null ||
      this.activeCookingStationKey !== null ||
      this.weaponCustomizerOpen
    );
  }

  private hasAnyModalOpen(): boolean {
    return this.externalModalOpen || this.hasAnyInternalModal();
  }

  // =========================================================================
  // Hotbar Wheel, Weapons, Inventory & EFT Transfers
  // =========================================================================

  private rebuildHotbarWheel(): void {
    const items: HotbarWheelItem[] = [
      {
        id: 'slot_empty_hand',
        label: 'Empty Hands',
        shortLabel: 'HANDS',
        kind: 'empty_hand',
        meleeId: 'empty_hand',
        accentColor: '#c7a484',
      },
    ];

    // Add all unique melee tools in backpack
    const seenMelee = new Set<MeleeWeaponId>();
    for (const s of this.inventory.slots) {
      if (s?.category === 'melee' && s.meleeId && s.meleeId !== 'empty_hand' && !seenMelee.has(s.meleeId)) {
        seenMelee.add(s.meleeId);
        const def = MELEE_WEAPONS[s.meleeId];
        items.push({
          id: `slot_melee_${s.meleeId}`,
          label: def.name,
          shortLabel: def.shortName,
          kind: 'melee',
          meleeId: s.meleeId,
          accentColor: s.iconColor,
        });
      }
    }

    // Add owned firearms / hunting bow
    const seenWeapons = new Set<string>();
    for (const code of this.ownedWeaponCodes) {
      if (seenWeapons.has(code)) continue;
      seenWeapons.add(code);
      const cat = getCatalogItemByCode(code);
      if (!cat?.firearm) continue;
      this.ensureWeaponRuntimeState(code, cat.name);
      items.push({
        id: `slot_wpn_${code}`,
        label: FIREARM_DISPLAY_LABELS[code] ?? cat.name,
        shortLabel: FIREARM_HOTBAR_LABELS[code] ?? cat.name.slice(0, 9),
        kind: 'weapon',
        weaponCode: code,
        accentColor: code === 'wpn_hunting_bow' ? '#7aa866' : '#d49d56',
      });
    }

    // Add carried Geiger Counter so it can be held & actively polled
    if (
      this.inventory.slots.some(
        (s) => s && (s.expansionItemId === 'item_geiger_counter' || s.code?.toLowerCase().includes('geiger')),
      )
    ) {
      items.push({
        id: 'item_geiger_counter',
        label: 'Geiger Counter',
        shortLabel: 'GEIGER',
        kind: 'melee',
        meleeId: 'empty_hand',
        weaponCode: 'geiger',
        accentColor: '#b8943c',
      });
    }

    // Add stacked building blocks from inventory (1 slot per block type!)
    const blockStacks = getBlockInventoryStacks(this.inventory);
    if (this.playMode === 'creative' && blockStacks.length === 0) {
      const cat = getBlockCatalogItem(this.selectedBuildBlockId);
      items.push({
        id: `slot_blk_${this.selectedBuildBlockId}`,
        label: cat?.name ?? 'Build Block',
        shortLabel: 'BUILD',
        kind: 'block',
        blockId: this.selectedBuildBlockId,
        wytexTileId: cat?.voxelBlock?.wytexTileId ?? 0,
        count: 99,
        accentColor: '#7b9468',
      });
    } else {
      const seenBlocks = new Map<number, HotbarWheelItem>();
      for (const blk of blockStacks) {
        if (blk.blockId === undefined) continue;
        const existing = seenBlocks.get(blk.blockId);
        if (existing) {
          existing.count = (existing.count ?? 0) + blk.quantity;
          continue;
        }
        const entry: HotbarWheelItem = {
          id: `slot_blk_${blk.blockId}`,
          label: blk.name,
          shortLabel: blk.name.slice(0, 9),
          kind: 'block',
          blockId: blk.blockId,
          wytexTileId: blk.wytexTileId ?? 0,
          count: blk.quantity,
          accentColor: '#7b9468',
        };
        seenBlocks.set(blk.blockId, entry);
        items.push(entry);
      }
    }

    // Equipped consumable food/drink/medical slot (equip via inventory, hold LMB/RT to consume/apply)
    if (this.equippedFoodSlotIdx !== null) {
      const fItem = this.inventory.slots[this.equippedFoodSlotIdx];
      if (isEquippableFoodItem(fItem) || isEquippableMedicalItem(fItem)) {
        const fKey = fItem!.foodItemKey ?? fItem!.effectKind ?? 'ration';
        items.push({
          id: 'slot_food_active',
          label: fItem!.name,
          shortLabel: fItem!.name.slice(0, 9).toUpperCase(),
          kind: 'food',
          foodSlotIndex: this.equippedFoodSlotIdx,
          foodItemKey: fKey,
          count: fItem!.quantity,
          accentColor: fItem!.category === 'medical' ? '#c75a4e' : '#c98a4a',
        });
      } else {
        this.equippedFoodSlotIdx = null;
        this.eatElapsedSec = 0;
      }
    }

    // Add holdable vehicle items (right-click places them down!)
    const seenVehicles = new Map<string, HotbarWheelItem>();
    for (const s of this.inventory.slots) {
      if (!s?.vehicleKind) continue;
      const existing = seenVehicles.get(s.vehicleKind);
      if (existing) {
        existing.count = (existing.count ?? 0) + s.quantity;
        continue;
      }
      const entry: HotbarWheelItem = {
        id: `slot_veh_${s.vehicleKind}`,
        label: s.name,
        shortLabel: s.name.slice(0, 9).toUpperCase(),
        kind: 'vehicle',
        vehicleKind: s.vehicleKind,
        count: s.quantity,
        accentColor: '#d49a4e',
      };
      seenVehicles.set(s.vehicleKind, entry);
      items.push(entry);
    }

    const prevId = this.hotbarWheel[this.activeHotbarIndex]?.id;
    this.hotbarWheel = items;
    if (prevId) {
      const nextIdx = items.findIndex((x) => x.id === prevId);
      if (nextIdx >= 0) this.activeHotbarIndex = nextIdx;
    }
    this.activeHotbarIndex = Math.max(0, Math.min(items.length - 1, this.activeHotbarIndex));
    this.applyActiveHotbarToViewmodel();
  }

  private applyActiveHotbarToViewmodel(): void {
    if (this.mountedBikeId !== null && this.mountedVehicleSeat === 0) {
      const ridden = this.bicycles.find((b) => b.id === this.mountedBikeId);
      this.viewmodel.setMode(ridden?.kind === 'moped' ? 'moped' : 'bicycle');
      return;
    }
    const slot = this.hotbarWheel[this.activeHotbarIndex];
    if (!slot) {
      this.viewmodel.setMode('empty_hand');
      return;
    }
    if (slot.kind === 'empty_hand') {
      this.viewmodel.setMode('empty_hand');
    } else if (slot.kind === 'melee' && slot.meleeId) {
      this.viewmodel.setMode(slot.meleeId);
    } else if (slot.kind === 'weapon' && slot.weaponCode) {
      this.viewmodel.setMode(getWeaponViewmodelMode(slot.weaponCode));
      this.viewmodel.setAttachments(this.weaponAttachments[slot.weaponCode] ?? {});
    } else if (slot.kind === 'block' && slot.blockId !== undefined) {
      this.selectedBuildBlockId = slot.blockId;
      this.viewmodel.setMode('build');
      const heldTrait = getBlockTrait(slot.blockId);
      const heldShape = heldTrait?.isLadder ? 'ladder' : heldTrait?.isStair ? 'stair' : 'cube';
      this.viewmodel.setBuildBlockTile(
        this.wytexGpu.albedoTexture,
        this.wytexGpu.normalTexture,
        this.wytexGpu.roughnessTexture,
        slot.wytexTileId ?? 0,
        Boolean(heldTrait?.isGlass),
        heldShape,
      );
    } else if (slot.kind === 'food') {
      this.viewmodel.setMode('medkit');
    } else if (slot.kind === 'vehicle') {
      this.viewmodel.setMode('empty_hand');
    } else if (
      slot.kind === 'medkit' &&
      (slot.expansionItemId?.toLowerCase().includes('bedroll') || slot.label.toLowerCase().includes('bedroll'))
    ) {
      this.viewmodel.setMode('bedroll');
    } else {
      this.viewmodel.setMode('medkit');
    }
  }

  private isPlayerBlockingMelee(): boolean {
    if (!this.mouseRightDown || this.hasAnyModalOpen() || this.mountedBikeId !== null || this.mountedKayakId !== null) {
      return false;
    }
    const slot = this.hotbarWheel[this.activeHotbarIndex];
    return !slot || slot.kind === 'empty_hand' || slot.kind === 'melee';
  }

  selectHotbarIndex(idx: number): void {
    if ((this.mountedBikeId !== null && this.mountedVehicleSeat !== 1) || this.mountedKayakId !== null) return;
    if (this.hotbarWheel.length === 0) return;
    const len = this.hotbarWheel.length;
    const prevIdx = this.activeHotbarIndex;
    this.activeHotbarIndex = ((idx % len) + len) % len;
    this.miningTargetKey = null;
    this.miningElapsed = 0;
    this.isDrawingBow = false;
    this.bowDrawTime = 0;
    this.applyActiveHotbarToViewmodel();
    if (this.activeHotbarIndex !== prevIdx) {
      this.scopeSwayCtrl.reset();
      this.scopeSwayX = 0;
      this.scopeSwayY = 0;
      this.scopeSwayYawRad = 0;
      this.scopeSwayPitchRad = 0;
      this.viewmodel.triggerSwitch();
    }
    this.audio.playWeaponCycle('bolt');
    this.emitHud();
  }

  selectBuildBlock(blockId: number): void {
    this.selectedBuildBlockId = blockId;
    if (this.playMode === 'creative') {
      const existing = getBlockInventoryStacks(this.inventory).find((s) => s.blockId === blockId);
      if (!existing) {
        addItemToGrid(this.inventory.slots, makeBlockInventoryItem(blockId, 64));
      }
    }
    this.rebuildHotbarWheel();
    const blkIdx = this.hotbarWheel.findIndex((h) => h.kind === 'block' && h.blockId === blockId);
    if (blkIdx >= 0) {
      this.activeHotbarIndex = blkIdx;
      this.applyActiveHotbarToViewmodel();
    }
    this.emitHud();
  }

  private getActiveWeaponState(): WeaponRuntimeState | null {
    const slot = this.hotbarWheel[this.activeHotbarIndex];
    if (slot?.kind === 'weapon' && slot.weaponCode) {
      const w = this.weaponsByCode[slot.weaponCode];
      if (w) {
        w.reserveAmmo = this.ammoReserves[getWeaponAmmoKey(w.code)] ?? 0;
      }
      return w ?? null;
    }
    return null;
  }

  private getActiveMeleeId(): MeleeWeaponId {
    const slot = this.hotbarWheel[this.activeHotbarIndex];
    if (slot?.kind === 'melee' && slot.meleeId) return slot.meleeId;
    return 'empty_hand';
  }

  getEffectiveFirearmStats(weaponCode: string): EffectiveFirearmStats | null {
    const cat = getCatalogItemByCode(weaponCode);
    if (!cat?.firearm) return null;
    return computeEffectiveFirearmStats(weaponCode, cat.firearm, this.weaponAttachments[weaponCode] ?? {});
  }

  getWeaponAttachments(weaponCode: string): WeaponAttachmentLoadout {
    if (!this.weaponAttachments[weaponCode]) {
      this.weaponAttachments[weaponCode] = createDefaultWeaponAttachments(weaponCode);
    }
    return { ...this.weaponAttachments[weaponCode] };
  }

  private syncWeaponStatsFromAttachments(weaponCode: string): void {
    const w = this.weaponsByCode[weaponCode];
    const eff = this.getEffectiveFirearmStats(weaponCode);
    if (w && eff) {
      const prevCap = w.magCapacity;
      w.magCapacity = eff.magCapacity;
      if (w.ammoInMag > w.magCapacity) {
        const overflow = w.ammoInMag - w.magCapacity;
        w.ammoInMag = w.magCapacity;
        const aKey = getWeaponAmmoKey(weaponCode);
        this.ammoReserves[aKey] = (this.ammoReserves[aKey] ?? 0) + overflow;
      } else if (eff.magCapacity > prevCap && this.playMode === 'creative') {
        w.ammoInMag = eff.magCapacity;
      }
      w.suppressed = eff.suppressed;
    }
    const active = this.hotbarWheel[this.activeHotbarIndex];
    if (active?.kind === 'weapon' && active.weaponCode === weaponCode) {
      this.viewmodel.setAttachments(this.weaponAttachments[weaponCode] ?? {});
      if (this.mouseRightDown && eff && this.mountedBikeId === null && this.mountedKayakId === null) {
        this.currentFov = eff.adsFov;
        if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
          this.camera.fov = this.currentFov;
          this.camera.updateProjectionMatrix();
        }
      }
      this.lastHudSig = '';
      this.emitHud();
    }
  }

  toggleWeaponCustomizer(open?: boolean): void {
    const next = open ?? !this.weaponCustomizerOpen;
    if (next) {
      const w = this.getActiveWeaponState();
      if (!w) {
        this.pushFeed('Equip a firearm or bow first to customize attachments [V].');
        this.emitHud();
        return;
      }
      this.weaponCustomizerOpen = true;
      this.activeCookingStationKey = null;
      this.mouseLeftDown = false;
      this.mouseRightDown = false;
      try { document.exitPointerLock?.(); } catch { /* ignore */ }
      this.pointerLocked = false;
    } else {
      this.weaponCustomizerOpen = false;
      if (!this.hasAnyModalOpen()) this.acquirePointerLock();
    }
    this.emitHud();
  }

  equipWeaponAttachment(weaponCode: string, slot: AttachmentSlot, invSlotIdx: number): void {
    const item = this.inventory.slots[invSlotIdx];
    if (!item || !item.attachmentId) return;
    const def = getAttachmentDef(item.attachmentId);
    if (!def || def.slot !== slot || !isAttachmentCompatible(weaponCode, def.id)) {
      this.pushFeed('Attachment incompatible with this weapon.');
      return;
    }
    if (!this.weaponAttachments[weaponCode]) {
      this.weaponAttachments[weaponCode] = createDefaultWeaponAttachments(weaponCode);
    }
    const prevId = this.weaponAttachments[weaponCode][slot];
    this.weaponAttachments[weaponCode][slot] = def.id;
    if (item.durability !== undefined) {
      this.weaponAttachmentDurability[`${weaponCode}:${slot}`] = item.durability;
    } else {
      delete this.weaponAttachmentDurability[`${weaponCode}:${slot}`];
    }
    item.quantity -= 1;
    if (item.quantity <= 0) this.inventory.slots[invSlotIdx] = null;
    if (prevId) {
      const returned = makeAttachmentInventoryItem(prevId);
      if (returned) this.addItemOrDrop(returned);
    }
    this.syncWeaponStatsFromAttachments(weaponCode);
    this.audio.playWeaponCycle('bolt');
    this.pushFeed(`Mounted ${def.name} (${ATTACHMENT_SLOT_LABELS[slot]}).`);
    this.emitHud();
  }

  unequipWeaponAttachment(weaponCode: string, slot: AttachmentSlot): void {
    const loadout = this.weaponAttachments[weaponCode];
    const prevId = loadout?.[slot];
    if (!prevId) return;
    const dur = this.weaponAttachmentDurability[`${weaponCode}:${slot}`];
    delete loadout[slot];
    delete this.weaponAttachmentDurability[`${weaponCode}:${slot}`];
    const returned = makeAttachmentInventoryItem(prevId, dur);
    if (returned) this.addItemOrDrop(returned);
    this.syncWeaponStatsFromAttachments(weaponCode);
    this.audio.playWeaponCycle('bolt');
    this.pushFeed(`Removed ${getAttachmentDef(prevId)?.name ?? prevId}.`);
    this.emitHud();
  }

  toggleWeaponLight(): void {
    this.weaponLightOn = !this.weaponLightOn;
    this.audio.playWeaponCycle('bolt');
    this.pushFeed(this.weaponLightOn ? 'Weapon rail light ON.' : 'Weapon rail light OFF.');
    this.emitHud();
  }

  setCombatDifficulty(diff: DifficultyMode): void {
    this.difficulty = diff;
    const moon = getMoonPhase(this.climate.dayCount);
    const diffHpMult = this.difficulty === 'scavenger' ? 0.8 : this.difficulty === 'hardcore' ? 1.25 : 1.0;
    applyMoonPhaseHpScaling(this.infected, moon.zombieHpMult * diffHpMult);
    this.pushFeed(`Combat difficulty set to ${diff.toUpperCase()} (clientside).`);
    this.emitHud();
  }

  setLootDifficulty(diff: LootDifficultyMode): void {
    if (this.mpClient?.getStatus() === 'connected') {
      this.pushFeed('Loot difficulty is controlled by the server in multiplayer.');
      return;
    }
    this.lootDifficulty = diff;
    this.pushFeed(`Loot scarcity set to ${diff.toUpperCase()} (applies to unsearched containers).`);
    this.emitHud();
  }

  private getActiveScopeType(): ScopeType {
    const w = this.getActiveWeaponState();
    if (!w) return 'iron';
    const eff = this.getEffectiveFirearmStats(w.code);
    return eff?.scopeType ?? 'iron';
  }

  private playerHasBlade(): boolean {
    const active = this.getActiveMeleeId();
    if (active === 'stone_knife' || active === 'machete') return true;
    for (const s of this.inventory.slots) {
      if (!s || s.category !== 'melee' || !s.meleeId) continue;
      if (s.meleeId === 'stone_knife' || s.meleeId === 'machete' || MELEE_WEAPONS[s.meleeId]?.toolRole === 'blade') {
        return true;
      }
    }
    return false;
  }

  private playerHasFirearm(): boolean {
    for (const s of this.hotbarWheel) {
      if (s.kind === 'weapon' && s.weaponCode && !s.weaponCode.includes('bow') && !s.weaponCode.includes('slingshot')) {
        return true;
      }
    }
    for (const s of this.inventory.slots) {
      if (!s) continue;
      if (s.category === 'weapon' && s.weaponCode && !s.weaponCode.includes('bow') && !s.weaponCode.includes('slingshot')) {
        return true;
      }
    }
    return false;
  }

  private resolvePropAndNpcCollisions(dt: number): void {
    const pRad = 0.29;
    const px = this.player.x;
    const py = this.player.y;
    const pz = this.player.z;

    // 1. Solid Vehicle (stepped climbable parts!), Street Sign & Lamp Prop Collisions
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      if (Math.abs(p.y - py) > 2.6) continue;
      const vehParts = getVehicleBoxParts(p.kind);
      if (vehParts) {
        const dx = this.player.x - p.x;
        const dz = this.player.z - p.z;
        const c = Math.cos(-p.yaw);
        const s = Math.sin(-p.yaw);
        const cw = Math.cos(p.yaw);
        const sw = Math.sin(p.yaw);
        let lx = dx * c - dz * s;
        let lz = dx * s + dz * c;
        let pushed = false;
        for (let k = 0; k < vehParts.length; k++) {
          const part = vehParts[k];
          if (py >= p.y + part.topY - 0.14) continue; // Climbable top surface!
          if (py + 1.68 < p.y + part.bottomY) continue;
          const ox = part.halfX + pRad - Math.abs(lx - part.cx);
          const oz = part.halfZ + pRad - Math.abs(lz - part.cz);
          if (ox > 0 && oz > 0) {
            if (ox < oz) {
              lx += lx >= part.cx ? ox : -ox;
            } else {
              lz += lz >= part.cz ? oz : -oz;
            }
            pushed = true;
          }
        }
        if (pushed) {
          const candX = p.x + lx * cw - lz * sw;
          const candZ = p.z + lx * sw + lz * cw;
          if (!this.world.collidesBox(candX, py, candZ, 0.22, 1.44)) {
            this.player.x = candX;
            this.player.z = candZ;
          }
        }
        continue;
      }

      let halfX = 0;
      let halfZ = 0;
      let topY = 0;
      if ((p.kind === 'street_sign' && !p.meta?.startsWith('SHOP_')) || p.kind === 'street_lamp') {
        halfX = 0.22;
        halfZ = 0.22;
        topY = 3.2;
      } else if (p.kind === 'canvas_tent') {
        halfX = 0.95;
        halfZ = 1.2;
        topY = 1.5;
      } else if (p.kind === 'corpse_survivor' || p.kind === 'corpse_worker') {
        // Low-profile solid corpse collision box matched to body orientation
        halfX = 0.34;
        halfZ = 0.78;
        topY = 0.42;
      } else if (p.kind === 'skeleton') {
        halfX = 0.28;
        halfZ = 0.62;
        topY = 0.28;
      } else {
        continue;
      }
      if (py >= p.y + topY - 0.15) continue;
      // Rotate delta into prop's local frame
      const dx = this.player.x - p.x;
      const dz = this.player.z - p.z;
      const c = Math.cos(-p.yaw);
      const s = Math.sin(-p.yaw);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      const ox = halfX + pRad - Math.abs(lx);
      const oz = halfZ + pRad - Math.abs(lz);
      if (ox > 0 && oz > 0) {
        let nlx = lx;
        let nlz = lz;
        if (ox < oz) {
          nlx += lx >= 0 ? ox : -ox;
        } else {
          nlz += lz >= 0 ? oz : -oz;
        }
        const cw = Math.cos(p.yaw);
        const sw = Math.sin(p.yaw);
        this.player.x = p.x + nlx * cw - nlz * sw;
        this.player.z = p.z + nlx * sw + nlz * cw;
      }
    }

    // 1b. Dynamic Campfire Cooking Pot Tripod Collisions (matches propsRenderer buildCampfireMesh)
    for (let i = 0; i < this.campfireCache.length; i++) {
      const cf = this.campfireCache[i];
      if (py >= cf.y + 1.25) continue;
      const dx = this.player.x - cf.x;
      const dz = this.player.z - cf.z;
      const distSq = dx * dx + dz * dz;
      const minR = 0.48 + pRad;
      if (distSq < minR * minR && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = (minR - dist) / dist;
        this.player.x += dx * push;
        this.player.z += dz * push;
      }
    }

    // 2. Solid Furniture Container Collisions (allow sitting on couch without blocking)
    if (!this.seatedOnCouch) {
      for (let i = 0; i < this.containers.length; i++) {
        const cn = this.containers[i];
        if (cn.kind === 'bedroll' || Math.abs(cn.y - py) > 1.8) continue;
        let r = 0.48;
        let h = 0.9;
        if (cn.kind === 'couch') {
          r = 0.72;
          h = 0.85;
        } else if (cn.kind === 'grocery_shelf' || cn.kind === 'gun_case' || cn.kind === 'vault_locker') {
          r = 0.62;
          h = 1.75;
        } else if (cn.kind === 'bed') {
          r = 0.82;
          h = 0.65;
        } else if (cn.kind === 'coffee_table') {
          r = 0.56;
          h = 0.52;
        }
        if (py >= cn.y + h - 0.1) continue;
        const dx = this.player.x - cn.x;
        const dz = this.player.z - cn.z;
        const dist = Math.hypot(dx, dz);
        const minDist = r + pRad;
        if (dist > 0.001 && dist < minDist) {
          const push = minDist - dist;
          this.player.x += (dx / dist) * push;
          this.player.z += (dz / dist) * push;
        }
      }
    }

    // 3. Player ↔ Alive AI Soft Collision Pushback (zombies, raiders, townsfolk)
    const pushFromEntity = (ex: number, ey: number, ez: number, er: number) => {
      if (Math.abs(ey - this.player.y) > 1.55) return;
      const dx = this.player.x - ex;
      const dz = this.player.z - ez;
      const dist = Math.hypot(dx, dz);
      const minD = er + pRad;
      if (dist > 0.001 && dist < minD) {
        const push = (minD - dist) * Math.min(1, dt * 16);
        this.player.x += (dx / dist) * push;
        this.player.z += (dz / dist) * push;
      }
    };
    for (let i = 0; i < this.infected.length; i++) {
      const inf = this.infected[i];
      if (!inf.alive) continue;
      pushFromEntity(inf.x, inf.y, inf.z, inf.archetype === 'ranch_heavy' ? 0.38 : 0.3);
    }
    for (let i = 0; i < this.raiders.length; i++) {
      const r = this.raiders[i];
      if (!r.alive) continue;
      pushFromEntity(r.x, r.y, r.z, 0.32);
    }
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      pushFromEntity(npc.x, npc.y, npc.z, 0.32);
    }
    // Keep nearby check reference clean if player moved far outside chunk
    if (Math.hypot(this.player.x - px, this.player.z - pz) > 4.0) {
      this.player.x = px;
      this.player.z = pz;
    }
  }

  private grantInventoryItemToPlayer(item: InventorySlotItem): boolean {
    if (item.category === 'ammo' && item.ammoKey) {
      this.ammoReserves[item.ammoKey] = (this.ammoReserves[item.ammoKey] ?? 0) + item.quantity;
      this.pushFeed(`+${item.quantity} ${item.name}`);
      return true;
    }
    if (item.category === 'material' && item.resourceKey) {
      const rk = item.resourceKey;
      const pouchRec = this.pouch as unknown as Record<string, number>;
      pouchRec[rk] = (pouchRec[rk] ?? 0) + item.quantity;
      this.pushFeed(`+${item.quantity} ${item.name}`);
      return true;
    }
    if (item.category === 'weapon' && item.weaponCode) {
      if (!this.ownedWeaponCodes.includes(item.weaponCode)) {
        this.ownedWeaponCodes.push(item.weaponCode);
      }
    }
    const leftover = addItemToGrid(this.inventory.slots, item);
    this.syncEquippedPassivesFromInventory();
    this.rebuildHotbarWheel();
    return leftover < item.quantity;
  }

  private syncEquippedPassivesFromInventory(): void {
    // Auto-sync ammo/weapon/light/watch upgrades found in backpack if not yet upgraded
    this.syncOwnedWeaponsFromInventory();
  }

  private syncOwnedWeaponsFromInventory(): void {
    for (const s of this.inventory.slots) {
      if (!s) continue;
      if (s.category === 'weapon' && s.weaponCode && !this.ownedWeaponCodes.includes(s.weaponCode)) {
        this.ownedWeaponCodes.push(s.weaponCode);
      }
    }
  }

  private dropItemToWorld(item: InventorySlotItem, qtyOverride?: number): void {
    if (!this.player) return;
    const qty = Math.max(1, qtyOverride ?? item.quantity ?? 1);
    const dropKind: WorldLootItem['kind'] =
      item.blockId !== undefined
        ? 'block'
        : item.attachmentId
          ? 'attachment'
          : item.cookwareId
            ? 'cookware'
            : item.weaponCode
              ? 'gun'
              : item.ammoKey
                ? 'ammo'
                : item.meleeId
                  ? 'melee'
                  : item.gearId
                    ? 'gear'
                    : item.effectKind === 'raw_venison' ||
                        item.effectKind === 'raw_poultry' ||
                        item.effectKind === 'cooked_meat' ||
                        item.effectKind === 'roast_elk_steak' ||
                        item.effectKind === 'bear_medallion' ||
                        item.effectKind === 'smoked_rabbit' ||
                        item.effectKind === 'venison_stew'
                      ? 'meat'
                      : item.effectKind === 'water_bottle' || item.effectKind === 'murky_water'
                        ? 'drink'
                        : item.category === 'medical'
                          ? 'medkit'
                          : item.category === 'food'
                            ? 'ration'
                            : item.category === 'material'
                              ? 'material'
                              : 'scrap';
    const x = this.player.x + (Math.random() - 0.5) * 0.7;
    const y = this.player.y + 0.12;
    const z = this.player.z + (Math.random() - 0.5) * 0.7;
    const dropped = createWorldLootItem({
      kind: dropKind,
      x,
      y,
      z,
      yaw: this.player.yaw,
      label: qty > 1 ? `${item.name} ×${qty}` : item.name,
      blockId: item.blockId,
      quantity: qty,
      weaponCode: item.weaponCode,
      attachments: item.weaponCode ? this.weaponAttachments[item.weaponCode] : undefined,
      attachmentId: item.attachmentId,
      cookwareId: item.cookwareId,
      foodItemKey: item.foodItemKey,
      foodDoneness: item.foodDoneness,
      meleeId: item.meleeId,
      gearId: item.gearId,
      ammoKey: item.ammoKey,
      ammoAmount: item.ammoKey ? qty : undefined,
      expansionItemId: item.expansionItemId,
      expansionQty: item.expansionItemId ? qty : undefined,
      subKind: item.effectKind ?? item.resourceKey,
    });
    this.worldLoot.push(dropped);
    if (this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({
        type: 'world_drop',
        drop: {
          lootId: String(dropped.id),
          kind: dropped.kind,
          x: dropped.x,
          y: dropped.y,
          z: dropped.z,
          yaw: dropped.yaw,
          label: dropped.label,
          weaponCode: dropped.weaponCode,
          attachmentId: dropped.attachmentId,
          attachments: dropped.attachments ? sanitizeNetWeaponAttachments(dropped.attachments) : undefined,
          cookwareId: dropped.cookwareId,
          ammoAmount: dropped.ammoAmount,
          expansionItemId: dropped.expansionItemId,
        },
      });
    }
    this.lootRenderer?.sync(this.worldLoot, this.player.x, this.player.z, this.simTime, this.settings.showGroundItemRings !== false);
  }

  private dropBlockOnGround(wx: number, wy: number, wz: number, blockId: number, qty = 1): void {
    const cat = getBlockCatalogItem(blockId);
    const name = cat?.name ?? 'Block';
    const groundY = this.world.getGroundHeightAt(wx, wz);
    const drop = createWorldLootItem({
      kind: 'block',
      x: wx + (Math.random() - 0.5) * 0.25,
      y: Math.max(wy, groundY + 0.16),
      z: wz + (Math.random() - 0.5) * 0.25,
      yaw: Math.random() * Math.PI * 2,
      label: qty > 1 ? `${name} ×${qty}` : name,
      blockId,
      quantity: qty,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 2.2 + Math.random() * 1.2,
      vz: (Math.random() - 0.5) * 1.4,
      groundY,
    });
    this.worldLoot.push(drop);
  }

  /** Returns true only if the item fits completely in backpack slots (never silently drops/deletes!). */
  private canFitInventoryItem(item: InventorySlotItem): boolean {
    const needed = item.quantity ?? 1;
    let remaining = needed;
    for (const s of this.inventory.slots) {
      if (!s) return true;
      if (s.code === item.code && s.quantity < s.maxStack) {
        remaining -= s.maxStack - s.quantity;
        if (remaining <= 0) return true;
      }
    }
    return false;
  }

  private addItemOrDrop(item: InventorySlotItem): boolean {
    const leftover = addItemToGrid(this.inventory.slots, item);
    if (leftover > 0) {
      this.dropItemToWorld({ ...item, quantity: leftover }, leftover);
      return false;
    }
    return true;
  }

  private handleGearOverflowItems(overflow: InventorySlotItem[]): void {
    if (!overflow || overflow.length === 0 || !this.player) return;
    for (const item of overflow) {
      const leftover = addItemToGrid(this.inventory.slots, item);
      if (leftover > 0) {
        this.dropItemToWorld({ ...item, quantity: leftover }, leftover);
        this.pushFeed(`Backpack shrank — dropped ${item.name} at feet.`);
      }
    }
  }

  private syncGearLoadoutEffects(reasonBanner?: string): AggregatedGearStats {
    this.gearHudVersion++;
    const stats = syncLegacyEquipablesFromGear(
      this.equipables,
      this.equippedGear,
      this.skills.endurance.level,
    );
    const overflow = resizeInventoryCapacity(this.inventory, stats.inventoryCapacity);
    this.handleGearOverflowItems(overflow);
    if (reasonBanner) this.pushBanner(reasonBanner);
    this.syncFirstPersonClothing();
    this.syncOwnedWeaponsFromInventory();
    this.rebuildHotbarWheel();
    this.emitHud();
    return stats;
  }

  private syncFirstPersonClothing(): void {
    const gearSig = serializeNetGearSignature(this.equippedGear);
    this.viewmodel.setClothingAppearance(gearSig, this.playerOutfitHex);
    const preset = getFacePreset(this.playerAppearance.facePresetId);
    this.viewmodel.setSkinHex(preset.skinHex, preset.skinShadowHex);
    this.viewmodel.setTeamColor(getTeamColorHex(this.playerTeam));
    this.firstPersonLegs.setClothingAppearance(gearSig, this.playerOutfitHex);
  }

  private startMultiplayerParachute(): void {
    this.stopMultiplayerParachute(false);
    this.parachuteActive = true;
    this.parachuteSwayPhase = 0;
    this.parachuteLastBannerAlt = -1;

    const grp = new THREE.Group();
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x5c6748,
      roughness: 0.88,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x9c8962,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    const lineMat = new THREE.LineBasicMaterial({ color: 0x262824 });

    // Multi-cell tactical canopy arc overhead (zero flat plane Z-fighting)
    const cellGeo = new THREE.BoxGeometry(1.15, 0.14, 2.35);
    const cellOffsets = [
      { x: -2.4, y: -0.52, rz: 0.34, mat: trimMat },
      { x: -1.45, y: -0.18, rz: 0.18, mat: canopyMat },
      { x: -0.48, y: 0.0, rz: 0.04, mat: canopyMat },
      { x: 0.48, y: 0.0, rz: -0.04, mat: canopyMat },
      { x: 1.45, y: -0.18, rz: -0.18, mat: canopyMat },
      { x: 2.4, y: -0.52, rz: -0.34, mat: trimMat },
    ];
    for (const cell of cellOffsets) {
      const m = new THREE.Mesh(cellGeo, cell.mat);
      m.position.set(cell.x, 3.35 + cell.y, 0);
      m.rotation.z = cell.rz;
      grp.add(m);
    }

    // 8 taut suspension lines running cleanly from canopy corners to harness shoulders
    const linePts: number[] = [];
    const anchorTops: Array<[number, number, number]> = [
      [-2.75, 2.8, -0.95], [-2.75, 2.8, 0.95],
      [-1.1, 3.2, -0.95], [-1.1, 3.2, 0.95],
      [1.1, 3.2, -0.95], [1.1, 3.2, 0.95],
      [2.75, 2.8, -0.95], [2.75, 2.8, 0.95],
    ];
    for (let i = 0; i < anchorTops.length; i++) {
      const [ax, ay, az] = anchorTops[i];
      const hx = ax < 0 ? -0.32 : 0.32;
      linePts.push(hx, 0.55, az < 0 ? -0.06 : 0.06, ax, ay, az);
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
    const lines = new THREE.LineSegments(lineGeo, lineMat);
    grp.add(lines);

    this.scene.add(grp);
    this.parachuteGroup = grp;
  }

  private stopMultiplayerParachute(announce = false): void {
    this.parachuteActive = false;
    this.parachuteLastBannerAlt = -1;
    if (this.parachuteGroup) {
      this.scene.remove(this.parachuteGroup);
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      this.parachuteGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          geos.add(obj.geometry);
          const m = obj.material;
          if (Array.isArray(m)) m.forEach((x) => mats.add(x));
          else if (m) mats.add(m);
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      this.parachuteGroup = null;
    }
    if (announce) {
      this.pushBanner('Touchdown! Parachute stowed.');
      this.audio.playFootstep('Dirt');
    }
  }

  equipInventoryGearSlot(invIdx: number, targetSlot?: EquipmentPaneSlot): { ok: boolean; reason?: string } {
    const item = this.inventory.slots[invIdx];
    const incomingDef = item ? getGearItem(resolveItemGearId(item)) : null;
    const isBackpackSwap = Boolean(item && (targetSlot === 'backpack' || incomingDef?.slot === 'backpack'));
    const prevBagInst = isBackpackSwap ? this.equippedGear.backpack : null;
    const prevBagStored = isBackpackSwap && item?.containedItems ? [...item.containedItems] : [];

    // If replacing an existing backpack, pack any overflow beyond base capacity into the displaced bag instead of dropping!
    let packedOldBag: InventorySlotItem | null = null;
    if (isBackpackSwap && prevBagInst && item) {
      const baseCap = computeGearStats({ ...this.equippedGear, backpack: null }, this.skills.endurance.level).inventoryCapacity;
      const oldBagItem = makeGearInventoryItem(prevBagInst.gearId, prevBagInst.durability);
      oldBagItem.backpackBonusSlots = getGearItem(prevBagInst.gearId)?.storageBonus ?? 12;
      const packed = packBackpackOnUnequip(this.inventory.slots, baseCap, oldBagItem);
      packedOldBag = packed.updatedBackpack;
      if (invIdx >= baseCap) {
        // Move incoming bag down to base slots temporarily before swap
        const hole = packed.remainingSlots.findIndex((s) => s === null);
        if (hole >= 0) {
          packed.remainingSlots[hole] = item;
          this.inventory.slots = packed.remainingSlots;
          this.inventory.capacity = baseCap;
          invIdx = hole;
        }
      } else {
        this.inventory.slots = packed.remainingSlots;
        this.inventory.capacity = baseCap;
      }
    }

    const res = equipGearFromInventorySlot(
      this.inventory,
      this.equippedGear,
      invIdx,
      targetSlot,
      this.skills.endurance.level,
    );
    if (!res.ok) {
      if (res.reason) this.pushFeed(res.reason);
      return res;
    }

    if (packedOldBag && this.inventory.slots[invIdx]) {
      this.inventory.slots[invIdx] = packedOldBag;
    }
    // Restore any items previously saved inside the newly equipped backpack
    if (isBackpackSwap && prevBagStored.length > 0 && item) {
      const nextCap = computeGearStats(this.equippedGear, this.skills.endurance.level).inventoryCapacity;
      const unpacked = unpackBackpackOnEquip(this.inventory.slots, { ...item, containedItems: prevBagStored }, nextCap);
      this.inventory.slots = unpacked.nextSlots;
      this.inventory.capacity = nextCap;
      if (unpacked.unpackedCount > 0) {
        this.pushFeed(`Restored ${unpacked.unpackedCount} item(s) from ${incomingDef?.name ?? 'backpack'}.`);
      }
    } else if (!isBackpackSwap) {
      this.handleGearOverflowItems(res.overflow);
    }

    this.audio.playQuestChime();
    this.syncGearLoadoutEffects(incomingDef ? `Equipped ${incomingDef.name}` : undefined);
    return res;
  }

  unequipGearPaneSlot(paneSlot: EquipmentPaneSlot, preferredInvIdx?: number): { ok: boolean; reason?: string } {
    const prev = this.equippedGear[paneSlot];
    const def = prev ? getGearItem(prev.gearId) : null;

    if (paneSlot === 'backpack' && prev) {
      const baseCap = computeGearStats({ ...this.equippedGear, backpack: null }, this.skills.endurance.level).inventoryCapacity;
      const bagItem = makeGearInventoryItem(prev.gearId, prev.durability);
      bagItem.backpackBonusSlots = def?.storageBonus ?? 12;
      const packed = packBackpackOnUnequip(this.inventory.slots, baseCap, bagItem);
      this.equippedGear.backpack = null;
      this.inventory.slots = packed.remainingSlots;
      this.inventory.capacity = baseCap;
      let placed = false;
      if (
        typeof preferredInvIdx === 'number' &&
        preferredInvIdx >= 0 &&
        preferredInvIdx < baseCap &&
        this.inventory.slots[preferredInvIdx] === null
      ) {
        this.inventory.slots[preferredInvIdx] = packed.updatedBackpack;
        placed = true;
      } else {
        const hole = this.inventory.slots.findIndex((s) => s === null);
        if (hole >= 0) {
          this.inventory.slots[hole] = packed.updatedBackpack;
          placed = true;
        }
      }
      if (!placed) {
        // Only the bag itself drops if the shrunk pockets are 100% full; all items stay safely inside it!
        this.handleGearOverflowItems([packed.updatedBackpack]);
      }
      this.audio.playWeaponCycle('reload');
      const note =
        packed.packedCount > 0
          ? `Unequipped ${def?.name ?? 'Backpack'} (${packed.packedCount} item(s) kept inside)`
          : def
            ? `Unequipped ${def.name}`
            : undefined;
      this.syncGearLoadoutEffects(note);
      return { ok: true };
    }

    const res = unequipGearSlotToInventory(
      this.inventory,
      this.equippedGear,
      paneSlot,
      preferredInvIdx,
      this.skills.endurance.level,
    );
    if (!res.ok) {
      if (res.reason) this.pushFeed(res.reason);
      return res;
    }
    this.handleGearOverflowItems(res.overflow);
    this.audio.playWeaponCycle('reload');
    this.syncGearLoadoutEffects(def ? `Unequipped ${def.name}` : undefined);
    return res;
  }

  moveInventorySlot(fromIdx: number, toIdx: number): void {
    transferBetweenSlotGrids(this.inventory.slots, fromIdx, this.inventory.slots, toIdx);
    this.rebuildHotbarWheel();
    this.emitHud();
  }

  setPlayerOutfitHex(hex: number): void {
    const valid = PLAYER_OUTFIT_COLORS.some((c) => c.hex === hex);
    this.playerOutfitHex = valid ? hex : DEFAULT_OUTFIT_HEX;
    const prof = loadMpProfile();
    saveMpProfile({ ...prof, outfitHex: this.playerOutfitHex });
    this.syncFirstPersonClothing();
    this.emitHud();
  }

  private syncPlayerAppearance(): void {
    const preset = getFacePreset(this.playerAppearance.facePresetId);
    this.localPlayerRig?.setAppearance(this.playerAppearance);
    this.viewmodel?.setSkinHex(preset.skinHex, preset.skinShadowHex);
  }

  getPlayerOutfitHex(): number {
    return this.playerOutfitHex;
  }

  setPlayerTeam(team: TeamId | null): void {
    this.playerTeam = sanitizeTeamId(team);
    try {
      if (this.playerTeam) localStorage.setItem('scarred_team_v1', this.playerTeam);
      else localStorage.removeItem('scarred_team_v1');
    } catch {
      // ignore storage errors
    }
    this.viewmodel.setTeamColor(getTeamColorHex(this.playerTeam));
    this.hudDirty = true;
    this.emitHud();
  }

  getPlayerTeam(): TeamId | null {
    return this.playerTeam;
  }

  createCustomTeam(team: CustomTeamDef): void {
    this.customTeams = [...this.customTeams.filter((t) => t.id !== team.id), team];
    this.activeCustomTeamId = team.id;
    try {
      localStorage.setItem('scarred_active_custom_team_v1', team.id);
    } catch {
      // ignore
    }
    saveCustomTeams(this.customTeams);
    this.remotePlayerRenderer.setCustomTeams(this.customTeams);
    this.viewmodel.setTeamColor(team.primaryHex);
    this.mpClient?.sendCreateTeam(team);
    const hasFlag = this.inventory.slots.some((s) => s && (s.isTerritoryFlag || s.code === 'item_territory_flag'));
    if (!hasFlag && this.canFitInventoryItem(makeTerritoryFlagItem(1))) {
      addItemToGrid(this.inventory.slots, makeTerritoryFlagItem(1));
      this.rebuildHotbarWheel();
    }
    this.pushBanner(`Formed team "${team.name}" (+1 Territory Flag)`);
    this.hudDirty = true;
    this.emitHud();
  }

  joinCustomTeam(teamId: string | null): void {
    this.activeCustomTeamId = teamId;
    try {
      if (teamId) localStorage.setItem('scarred_active_custom_team_v1', teamId);
      else localStorage.removeItem('scarred_active_custom_team_v1');
    } catch {
      // ignore
    }
    const found = teamId ? this.customTeams.find((t) => t.id === teamId) : null;
    if (found) {
      this.viewmodel.setTeamColor(found.primaryHex);
      this.pushFeed(`Joined team "${found.name}".`);
    } else {
      this.viewmodel.setTeamColor(getTeamColorHex(this.playerTeam));
    }
    this.mpClient?.sendJoinTeam(teamId);
    this.hudDirty = true;
    this.emitHud();
  }

  updateCustomTeam(team: CustomTeamDef): void {
    this.customTeams = this.customTeams.map((t) => (t.id === team.id ? team : t));
    saveCustomTeams(this.customTeams);
    this.remotePlayerRenderer.setCustomTeams(this.customTeams);
    this.viewmodel.setTeamColor(team.primaryHex);
    this.mpClient?.sendCreateTeam(team);
    this.pushFeed(`Updated team "${team.name}".`);
    this.hudDirty = true;
    this.emitHud();
  }

  private spawnPlantedFlagMesh(
    id: string,
    x: number,
    y: number,
    z: number,
    primaryHex: number,
    emblemPixels?: ReadonlyArray<string>,
  ): void {
    const existingIdx = this.plantedFlags.findIndex((f) => f.id === id);
    if (existingIdx >= 0) {
      const old = this.plantedFlags[existingIdx];
      this.scene.remove(old.group);
      old.texture.dispose();
      old.mat.dispose();
      this.plantedFlags.splice(existingIdx, 1);
    }

    const group = new THREE.Group();
    const gy = this.world.getGroundHeightAt(x, z);
    const baseY = Number.isFinite(gy) ? gy : y;
    group.position.set(x, baseY, z);

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.72, metalness: 0.65 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.7, 6), poleMat);
    pole.position.y = 1.35;
    group.add(pole);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), poleMat);
    finial.position.y = 2.72;
    group.add(finial);

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawEmblem16x16ToCanvas(ctx, emblemPixels, primaryHex, 64);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.needsUpdate = true;

    const mat = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.85,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const clothGeo = new THREE.PlaneGeometry(0.95, 0.68);
    clothGeo.translate(0.475, 0, 0);
    const clothMesh = new THREE.Mesh(clothGeo, mat);
    clothMesh.position.set(0.03, 2.34, 0);
    group.add(clothMesh);

    this.scene.add(group);
    this.plantedFlags.push({ id, x, y: baseY, z, group, clothMesh, texture, mat });
  }

  private plantTerritoryFlag(slotIdx: number): void {
    const item = this.inventory.slots[slotIdx];
    if (!item) return;

    const px = this.player.x;
    const pz = this.player.z;
    const py = this.player.y;

    let hostilesNearby = 0;
    for (const inf of this.infected) {
      if (!inf.alive) continue;
      if (Math.hypot(inf.x - px, inf.z - pz) <= 32) hostilesNearby++;
    }
    for (const r of this.raiders) {
      if (!r.alive) continue;
      if (Math.hypot(r.x - px, r.z - pz) <= 34) hostilesNearby++;
    }

    let inTown = false;
    let totalTownNpcsAlive = 0;
    let passiveTownNpcs = 0;
    for (const npc of this.npcs) {
      if (npc.alive === false) continue;
      if (Math.hypot(npc.x - px, npc.z - pz) <= 44) {
        if (npc.townId) inTown = true;
        totalTownNpcsAlive++;
        if (!npc.hostileToPlayer) passiveTownNpcs++;
      }
    }

    const check = canClaimTerritoryWithFlag({
      hostilesNearby,
      inTown,
      totalTownNpcsAlive,
      passiveTownNpcs,
    });
    if (!check.allowed) {
      this.pushBanner(check.reason);
      this.pushFeed(check.reason);
      this.emitHud();
      return;
    }

    const activeTeam = this.activeCustomTeamId
      ? this.customTeams.find((t) => t.id === this.activeCustomTeamId) ?? null
      : null;
    const teamId = activeTeam ? activeTeam.id : `solo_${this.playerTeam ?? 'drifter'}`;
    const teamName = activeTeam ? activeTeam.name : (this.playerTeam ? this.playerTeam.toUpperCase() : 'Your Outpost');
    const primaryHex = activeTeam ? activeTeam.primaryHex : (getTeamColorHex(this.playerTeam) ?? 0xc85c28);
    const emblemPixels = activeTeam?.emblemPixels;

    const hex = worldToTerritoryHex(px, pz);
    const res = conquerConnectedFactionHexes(
      this.factionTerritoryState,
      hex.q,
      hex.r,
      {
        teamId,
        teamName,
        primaryHex,
        emblemPixels,
      },
      this.climate.dayCount,
    );

    // Plant slightly ahead of the player
    const fx = px - Math.sin(this.player.yaw) * 1.4;
    const fz = pz - Math.cos(this.player.yaw) * 1.4;
    this.spawnPlantedFlagMesh(`${teamId}_${hex.q}_${hex.r}`, fx, py, fz, primaryHex, emblemPixels);

    // Consume 1 flag in Survival (infinite in Creative)
    if (this.playMode !== 'creative') {
      item.quantity -= 1;
      if (item.quantity <= 0) this.inventory.slots[slotIdx] = null;
      this.rebuildHotbarWheel();
    }

    this.mpClient?.sendFlagClaim({
      q: hex.q,
      r: hex.r,
      x: fx,
      y: py,
      z: fz,
      teamId,
      teamName,
      primaryHex,
      emblemPixels,
    });

    this.audio.playQuestChime();
    const sectorMsg =
      res.conqueredCount > 1
        ? `${teamName} conquered ${res.conqueredCount} connected sectors!`
        : `${teamName} claimed sector (${hex.q}, ${hex.r})!`;
    this.pushBanner(sectorMsg);
    this.pushFeed(`${sectorMsg} (${check.reason})`);

    // Occasional rare counter-attack raid from a nearby hostile faction
    if (Math.random() < 0.35 && this.mpClient?.getStatus() !== 'connected') {
      const repMap: Partial<Record<import('../sim/voxelSystemsV09').FactionId, number>> = {};
      for (const f of FACTIONS) {
        repMap[f.id] = this.factionTownRep;
      }
      const counter = pickCounterAttackFaction(
        this.factionTerritoryState,
        fx,
        fz,
        repMap,
        res.previousFactionId,
      );
      if (counter) {
        const ang = Math.atan2(counter.spawnX - fx, counter.spawnZ - fz);
        const rx = fx + Math.sin(ang) * 44;
        const rz = fz + Math.cos(ang) * 44;
        const squad = spawnRaiderSquadAt(
          this.world,
          rx,
          rz,
          2,
          1.0,
          { x: fx, z: fz, kind: 'ambush' },
          this.playerHasFirearm(),
        );
        this.raiders.push(...squad);
        this.pushFeed(`Scout report: ${getFactionDef(counter.factionId).name} dispatched a counter-raid!`);
      }
    }

    this.hudDirty = true;
    this.emitHud();
  }

  applyDoctorTreatment(treatmentId: 'full_heal' | 'suture_bleed' | 'splint_fracture' | 'detox_cure'): void {
    const tr = DOCTOR_TREATMENTS.find((t) => t.id === treatmentId);
    if (!tr) return;
    if (this.scripWallet < tr.costScrip) {
      this.pushFeed(`Need ${tr.costScrip} scrip for ${tr.label}.`);
      return;
    }
    this.scripWallet -= tr.costScrip;
    const bio = this.player.bio;
    if (treatmentId === 'full_heal') {
      bio.bloodMl = 5000;
      for (const zn of Object.values(bio.zones)) {
        zn.hp = 100;
        zn.bleeding = 0;
      }
    } else if (treatmentId === 'suture_bleed') {
      bio.bloodMl = Math.min(5000, bio.bloodMl + 1600);
      for (const zn of Object.values(bio.zones)) {
        zn.bleeding = 0;
        zn.hp = Math.min(100, zn.hp + 45);
      }
    } else if (treatmentId === 'splint_fracture') {
      for (const zn of Object.values(bio.zones)) {
        zn.fractured = false;
      }
    } else if (treatmentId === 'detox_cure') {
      bio.infection = 0;
      bio.foodPoisoning = 0;
    }
    this.audio.playDoctorHeal();
    this.pushBanner(`${tr.label} Complete (-${tr.costScrip} SC)`);
    if (this.activeNpcDialogue) {
      this.activeNpcDialogue = { ...this.activeNpcDialogue, scripWallet: this.scripWallet };
    }
    this.hudDirty = true;
    this.emitHud();
  }

  useInventorySlot(slotIdx: number): void {
    const item = this.inventory.slots[slotIdx];
    if (!item) return;

    if (item.isTerritoryFlag || item.code === 'item_territory_flag') {
      this.plantTerritoryFlag(slotIdx);
      return;
    }

    if (item.expansionItemId && this.handleExpansionItemUse(slotIdx, item)) {
      return;
    }

    const gearId = resolveItemGearId(item);
    if (gearId && getGearItem(gearId)) {
      this.equipInventoryGearSlot(slotIdx);
      return;
    }

    if (item.category === 'equipable' && item.equipKind && item.equipValue) {
      if (item.equipKind === 'light') {
        const lightId = item.equipValue as keyof typeof HANDHELD_LIGHTS;
        const alreadyOwned = this.equipables.ownedLights.includes(lightId);
        if (alreadyOwned) {
          this.equipables.activeLight = lightId;
          this.equipables.lightOn = !this.equipables.lightOn;
          this.pushBanner(`${HANDHELD_LIGHTS[lightId].name} ${this.equipables.lightOn ? 'ON' : 'OFF'} [L]`);
        } else {
          grantOwnedLight(this.equipables, lightId);
          this.equipables.activeLight = lightId;
          this.equipables.lightOn = true;
          item.quantity -= 1;
          if (item.quantity <= 0) this.inventory.slots[slotIdx] = null;
          this.pushBanner(`Equipped ${HANDHELD_LIGHTS[lightId].name} [L]`);
        }
      }
      this.rebuildHotbarWheel();
      this.emitHud();
      return;
    }

    if (item.category === 'ammo' && item.ammoKey) {
      this.ammoReserves[item.ammoKey] = (this.ammoReserves[item.ammoKey] ?? 0) + item.quantity;
      this.pushFeed(`Loaded +${item.quantity} ${item.name} into reserve pouches.`);
      this.inventory.slots[slotIdx] = null;
      this.audio.playWeaponCycle('reload');
      this.emitHud();
      return;
    }

    if (item.category === 'weapon' && item.weaponCode) {
      if (!this.ownedWeaponCodes.includes(item.weaponCode)) {
        this.ownedWeaponCodes.push(item.weaponCode);
      }
      this.rebuildHotbarWheel();
      const idx = this.hotbarWheel.findIndex((h) => h.weaponCode === item.weaponCode);
      if (idx >= 0) this.selectHotbarIndex(idx);
      return;
    }

    if (item.code === 'deploy_bedroll') {
      const fwdX = -Math.sin(this.player.yaw);
      const fwdZ = -Math.cos(this.player.yaw);
      const px = this.player.x + fwdX * 1.45;
      const pz = this.player.z + fwdZ * 1.45;
      const floorY = this.world.getSupportFloorY(px, this.player.y + 0.8, pz, 0.25, 3.0);
      const placeY = floorY ?? this.player.y;
      const bedId = `bedroll_player_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      this.containers.push({
        id: bedId,
        kind: 'bedroll',
        label: 'Deployed Frontier Bedroll',
        x: px,
        y: placeY,
        z: pz,
        yaw: this.player.yaw,
        lootTier: 'civilian',
        searchable: false,
        opened: false,
        slots: null,
      });
      this.furnitureRenderer.sync(this.containers, this.isSubchunkReadyForProps);
      this.syncExtraColliders();
      item.quantity -= 1;
      if (item.quantity <= 0) this.inventory.slots[slotIdx] = null;
      this.audio.playGatherChime();
      this.pushFeed('Unrolled Frontier Bedroll — aim & press [F] to sleep, [G] to pick back up.');
      this.emitHud();
      return;
    }

    if (item.category === 'attachment' && item.attachmentId) {
      const def = getAttachmentDef(item.attachmentId);
      const activeWpn = this.getActiveWeaponState();
      if (def && activeWpn && isAttachmentCompatible(activeWpn.code, def.id)) {
        this.equipWeaponAttachment(activeWpn.code, def.slot, slotIdx);
      } else {
        this.pushFeed(
          def
            ? `${def.name} fits compatible guns — hold one & press [V] to attach.`
            : 'Equip a compatible weapon and press [V] to customize.',
        );
        this.emitHud();
      }
      return;
    }

    if (item.category === 'cookware' && item.cookwareId) {
      if (this.activeCookingStationKey) {
        this.equipCookwareToCookingStation(this.activeCookingStationKey, slotIdx);
      } else {
        this.pushFeed(`Aim at a Campfire or Stove and press [F] to place ${item.name}.`);
        this.emitHud();
      }
      return;
    }

    if (item.category === 'block' && item.blockId !== undefined) {
      this.selectBuildBlock(item.blockId);
      return;
    }

    if (isEquippableFoodItem(item) || isEquippableMedicalItem(item)) {
      this.equippedFoodSlotIdx = slotIdx;
      this.eatElapsedSec = 0;
      this.eatDurationSec = getConsumableDurationSec(item);
      this.rebuildHotbarWheel();
      const fIdx = this.hotbarWheel.findIndex((h) => h.id === 'slot_food_active');
      if (fIdx >= 0) this.selectHotbarIndex(fIdx);
      const verb = item.category === 'medical' ? 'apply' : 'consume';
      this.pushFeed(`Equipped ${item.name} — hold [LMB] / [RT] to ${verb}.`);
      this.emitHud();
      return;
    }

    if (item.effectKind) {
      if (item.effectKind === 'empty_can' || item.effectKind === 'empty_bottle' || item.effectKind === 'apple_spoiled') {
        this.pushFeed(
          item.effectKind === 'empty_can'
            ? 'Empty Tin Can — craft into a Tin Cooking Pot in Crafting.'
            : item.effectKind === 'empty_bottle'
              ? 'Empty Bottle — refill at a creek or craft into a Canteen.'
              : 'Spoiled Rotten Apple — cannot be eaten.',
        );
        this.emitHud();
        return;
      }
      const consumed = this.consumeMedicalOrFoodEffect(item.effectKind);
      if (consumed) {
        item.quantity -= 1;
        if (item.quantity <= 0) this.inventory.slots[slotIdx] = null;
      } else {
        this.pushFeed(`${item.name} cannot be used directly here.`);
      }
      this.emitHud();
      return;
    }

    // Never consume or delete non-usable items on double-click
    this.pushFeed(item.summary ? `${item.name}: ${item.summary}` : `${item.name} cannot be used directly.`);
    this.emitHud();
  }

  private getFoodPropKind(item: InventorySlotItem | null | undefined): 'none' | 'can' | 'bottle' | 'food' {
    if (!item) return 'none';
    const key = `${item.effectKind ?? ''} ${item.foodItemKey ?? ''} ${item.name ?? ''}`.toLowerCase();
    if (/(water|bottle|soda|coffee|tea|broth|canteen|juice|milk)/.test(key)) return 'bottle';
    if (/(can|ration|beans|soup|stew|corn)/.test(key)) return 'can';
    return 'food';
  }

  private consumeFoodInventorySlot(slotIdx: number): void {
    const item = this.inventory.slots[slotIdx];
    if (!item) {
      this.equippedFoodSlotIdx = null;
      this.rebuildHotbarWheel();
      return;
    }
    if (item.foodItemKey && item.foodDoneness) {
      const ev = evaluateFoodConsumption(item.foodItemKey, item.foodDoneness, item.foodFreshness ?? 'fresh', {
        purified: item.foodPurified ?? false,
        salted: item.foodSalted ?? false,
        fatAdded: item.foodFatAdded ?? false,
        smoked: item.foodSmoked ?? false,
        tempC: item.foodTempC,
      });
      const cookMult = 1 + this.skills.cooking.level * 0.05;
      this.player.bio.calories = Math.min(2500, Math.max(0, this.player.bio.calories + ev.calories * cookMult));
      this.player.bio.hydration = Math.min(100, Math.max(0, this.player.bio.hydration + ev.hydration));
      this.player.bio.coreTempC = Math.min(37.4, Math.max(32, this.player.bio.coreTempC + ev.warmthDeltaC));
      if (ev.hp !== 0) {
        for (const z of Object.values(this.player.bio.zones)) {
          z.hp = Math.min(100, Math.max(0, z.hp + ev.hp * 0.45));
        }
      }
      if (ev.poisonRisk > 0 && Math.random() < ev.poisonRisk) {
        this.player.bio.foodPoisoning = Math.min(1, (this.player.bio.foodPoisoning ?? 0) + Math.max(0.25, ev.poisonRisk * 0.85));
        this.pushBanner(`${ev.label} upset your stomach — take Charcoal or Antibiotics!`);
      } else {
        this.pushFeed(`Consumed ${ev.label} (+${Math.round(ev.calories * cookMult)} kcal${ev.isHotMeal ? ', hot meal boost' : ''}).`);
      }
      if (ev.staminaBoostSec > 0) {
        this.player.bio.staminaBoostTimer = Math.max(this.player.bio.staminaBoostTimer ?? 0, ev.staminaBoostSec);
      }
      if (item.foodItemKey === 'ration_can') this.addItemOrDrop(makeMedicalInventoryItem('empty_can', 1));
      if (item.foodItemKey === 'murky_water') this.addItemOrDrop(makeMedicalInventoryItem('empty_bottle', 1));
      this.audio.playGatherChime();
      item.quantity -= 1;
      if (item.quantity <= 0) {
        this.inventory.slots[slotIdx] = null;
        this.equippedFoodSlotIdx = null;
      }
      this.rebuildHotbarWheel();
      this.emitHud();
      return;
    }
    if (item.effectKind) {
      const consumed = this.consumeMedicalOrFoodEffect(item.effectKind);
      if (consumed) {
        item.quantity -= 1;
        if (item.quantity <= 0) {
          this.inventory.slots[slotIdx] = null;
          this.equippedFoodSlotIdx = null;
        }
        this.rebuildHotbarWheel();
      }
      this.emitHud();
    }
  }

  private performShove(): void {
    if (!this.player.bio.alive || this.hasAnyModalOpen()) return;
    if (this.mountedBikeId !== null || this.mountedKayakId !== null || this.player.isSwimming) return;
    if (this.shoveCooldownTimer > 0) return;
    if (this.playMode !== 'creative' && this.player.bio.stamina < SHOVE_CONFIG.staminaCost * 0.5) return;

    this.shoveCooldownTimer = SHOVE_CONFIG.cooldownSec;
    this.shoveAnimTimer = SHOVE_CONFIG.animDurationSec;
    if (this.playMode !== 'creative') {
      this.player.bio.stamina = Math.max(0, this.player.bio.stamina - SHOVE_CONFIG.staminaCost);
    }
    this.audio.playMeleeCleave();
    this.trauma = Math.min(1, this.trauma + 0.08);

    const active = this.hotbarWheel[this.activeHotbarIndex];
    const hasTwoHandWeapon = active?.kind === 'weapon' || (active?.kind === 'melee' && active.meleeId !== 'empty_hand');
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const fwdX = _fwd.x;
    const fwdZ = _fwd.z;
    let pushed = 0;

    for (const inf of this.infected) {
      if (!inf.alive) continue;
      const cone = isTargetInShoveCone(this.player.x, this.player.y, this.player.z, fwdX, fwdZ, inf.x, inf.y, inf.z);
      if (!cone.inCone) continue;
      const imp = computeShoveImpulse(cone.dist, hasTwoHandWeapon, inf.archetype === 'logger_brute' || inf.archetype === 'ranch_heavy' ? 1.55 : 1.0);
      inf.vx = cone.dirX * imp.horizSpeedMs;
      inf.vz = cone.dirZ * imp.horizSpeedMs;
      inf.stumbleTimer = Math.max(inf.stumbleTimer ?? 0, imp.staggerSec);
      inf.hp = Math.max(1, inf.hp - imp.damage);
      inf.hitFlashTimer = Math.max(inf.hitFlashTimer ?? 0, 0.12);
      if (this.mpClient?.getStatus() === 'connected') {
        this.mpClient.send({ type: 'ai_damage', kind: 'infected', id: inf.id, damage: imp.damage });
      }
      pushed++;
    }
    for (const r of this.raiders) {
      if (!r.alive) continue;
      const cone = isTargetInShoveCone(this.player.x, this.player.y, this.player.z, fwdX, fwdZ, r.x, r.y, r.z);
      if (!cone.inCone) continue;
      const imp = computeShoveImpulse(cone.dist, hasTwoHandWeapon, 1.05);
      r.x += cone.dirX * Math.min(0.65, imp.horizSpeedMs * 0.11);
      r.z += cone.dirZ * Math.min(0.65, imp.horizSpeedMs * 0.11);
      r.stumbleTimer = Math.max(r.stumbleTimer ?? 0, imp.staggerSec * 0.9);
      r.hp = Math.max(1, r.hp - imp.damage);
      r.hitFlashTimer = Math.max(r.hitFlashTimer ?? 0, 0.12);
      if (this.mpClient?.getStatus() === 'connected') {
        this.mpClient.send({ type: 'ai_damage', kind: 'raider', id: r.id, damage: imp.damage });
      }
      pushed++;
    }
    if (pushed > 0) {
      this.audio.playLungeBlock();
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.024);
    }
  }

  private convertNpcAndGroupToRaiders(hitNpc: FrontierNpc): void {
    // Keep the exact original character model, texture, outfit, and weapon!
    // Only transition the modular AI mind into hostile-to-player mode.
    const provoked = applyNpcHit(hitNpc, 0, this.npcs, true, this.player.x, this.player.z).provoked;
    if (provoked.length > 0) {
      this.pushBanner(`${hitNpc.name}${provoked.length > 1 ? ' and group' : ''} turned hostile!`);
    }
  }

  private applyStealthNpcAttack(
    npc: FrontierNpc,
    dmg: number,
    isHead: boolean,
    goreLimb: 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg' | undefined,
    allowGore: boolean,
    isQuietWeapon: boolean,
    hitX: number,
    hitY: number,
    hitZ: number,
    dirX: number,
    dirY: number,
    dirZ: number,
  ): void {
    // Allow dismembering downed NPC corpses with gore-capable weapons (tougher than rotting zombies)
    if (!npc.alive) {
      this.spawnBloodSplatterBurst(hitX, hitY, hitZ, -dirX, Math.max(0.18, -dirY + 0.14), -dirZ, isHead ? 10 : 7);
      this.playFleshImpact(hitX, hitY, hitZ, 0.96);
      this.npcRenderer.applyRagdollImpulse(npc.id, dirX * 2.1, 0.55, dirZ * 2.1, isHead ? 'head' : goreLimb ? 'limbs' : 'torso');
      if (allowGore && goreLimb) {
        npc.severedLimbs ??= {};
        if (!npc.severedLimbs[goreLimb]) {
          const hits = (npc.goreLimbHits ??= {});
          const evalRes = evaluateLimbDismemberment({
            targetKind: 'npc',
            isCorpse: true,
            priorLimbHits: hits[goreLimb],
            damage: dmg > 0 ? dmg : 38,
            heavyCleave: dmg <= 0 || dmg >= 42,
            isExplosive: false,
            weaponCode: dmg >= 1 ? this.getActiveWeaponState()?.code : undefined,
            meleeId: dmg <= 0 ? this.getActiveMeleeId() ?? 'fire_axe' : undefined,
          });
          hits[goreLimb] = evalRes.nextLimbHits;
          if (evalRes.severed) {
            npc.severedLimbs[goreLimb] = true;
            this.spawnGoreGib(hitX, hitY, hitZ, -dirX, 0.42, -dirZ, goreLimb);
          }
        }
      }
      return;
    }

    const victimInTown = !npc.isWanderer && !npc.isTrader;
    const playerInTown =
      victimInTown && npc.townCenterX !== undefined && npc.townCenterZ !== undefined
        ? Math.hypot(this.player.x - npc.townCenterX, this.player.z - npc.townCenterZ) <= 52
        : false;
    const pEyeY = this.player.y + (this.player.stance === 'prone' ? 0.38 : this.player.stance === 'crouch' ? 0.95 : 1.38);

    const witnesses: StealthWitnessSample[] = [];
    for (let k = 0; k < this.npcs.length; k++) {
      const w = this.npcs[k];
      if (!w.alive || w.id === npc.id) continue;
      const isSameTown = areNpcsSameTown(npc, w);
      const isSameGroup = Boolean(npc.groupId && w.groupId && npc.groupId === w.groupId);
      if (!isSameTown && !isSameGroup) continue;
      const distToVictimM = Math.hypot(w.x - npc.x, w.z - npc.z);
      const distToPlayerM = Math.hypot(w.x - this.player.x, w.z - this.player.z);
      if (distToVictimM > 46 && distToPlayerM > 46) continue;
      const wEyeY = w.y + 1.48;
      const coverToVictim = getNpcStealthCover(this.world, w.x, wEyeY, w.z, npc.x, npc.y + 1.15, npc.z);
      const coverToPlayer = getNpcStealthCover(this.world, w.x, wEyeY, w.z, this.player.x, pEyeY, this.player.z);
      witnesses.push({
        id: w.id,
        isSameTown,
        isSameGroup,
        distToVictimM,
        distToPlayerM,
        coverToVictim,
        coverToPlayer,
        seesVictim: coverToVictim === 'open' && distToVictimM <= 34,
      });
    }

    // Preliminary damage (apply stealth multiplier for clean assassinations)
    const preliminaryKill = npc.hp <= dmg * (isHead ? 1.6 : 1.0);
    const resp = evaluateStealthAttackResponse({
      playerStance: this.player.stance,
      isQuietWeapon,
      killedVictim: preliminaryKill,
      victimInTown,
      playerInTown,
      witnesses,
    });

    const stealthMult = resp.stealthAssassination ? 1.45 : 1.0;
    const finalDmg = dmg * (isHead ? 1.6 : 1.0) * stealthMult;

    this.spawnBloodSplatterBurst(hitX, hitY, hitZ, -dirX, Math.max(0.18, -dirY + 0.14), -dirZ, isHead ? 14 : 9);
    this.playFleshImpact(hitX, hitY, hitZ, isHead ? 1.12 : 0.98);
    this.hitMarkerTimer = 0.22;
    const res = applyNpcHit(npc, finalDmg, this.npcs, true, this.player.x, this.player.z, {
      stealthAssassination: resp.stealthAssassination,
    });
    this.hitMarkerKind = res.killed ? 'kill' : isHead ? 'headshot' : 'hit';
    if (res.killed) {
      npc.deathImpulseX = dirX * (isHead ? 3.1 : 2.3);
      npc.deathImpulseZ = dirZ * (isHead ? 3.1 : 2.3);
    }

    if (allowGore && goreLimb && (res.killed || isHead)) {
      npc.severedLimbs ??= {};
      if (!npc.severedLimbs[goreLimb]) {
        const hits = (npc.goreLimbHits ??= {});
        const evalRes = evaluateLimbDismemberment({
          targetKind: 'npc',
          isCorpse: false,
          isKill: res.killed,
          priorLimbHits: hits[goreLimb],
          damage: finalDmg,
          heavyCleave: finalDmg >= 55,
          weaponCode: this.getActiveWeaponState()?.code,
          meleeId: this.getActiveMeleeId() ?? undefined,
        });
        hits[goreLimb] = evalRes.nextLimbHits;
        if (evalRes.severed) {
          npc.severedLimbs[goreLimb] = true;
          this.spawnGoreGib(hitX, hitY, hitZ, -dirX, 0.44, -dirZ, goreLimb);
        }
      }
    }

    // Assign investigators to walk toward the player's last shot spot (foliage/sound/witness)
    for (const inv of resp.investigators) {
      const targetNpc = this.npcs.find((n) => n.id === inv.id);
      if (!targetNpc || !targetNpc.alive || targetNpc.hostileToPlayer) continue;
      targetNpc.investigateX = this.player.x;
      targetNpc.investigateZ = this.player.z;
      targetNpc.investigateTimer = Math.max(targetNpc.investigateTimer ?? 0, 14);
      targetNpc.investigateReason = inv.reason;
    }

    if (resp.townTurnedHostile) {
      const newlyHostile = turnTownHostile(npc, this.npcs, this.player.x, this.player.z);
      if (resp.reputationDelta < 0) {
        this.townReputation = Math.max(-100, this.townReputation + resp.reputationDelta);
        this.factionTownRep = clampFactionRep(this.factionTownRep + resp.reputationDelta * 2);
      }
      this.pushBanner(
        `TOWN TURNED HOSTILE!${resp.reputationDelta < 0 ? ` ${resp.reputationDelta} REP` : ''}${newlyHostile.length > 0 ? ` (${newlyHostile.length} alerted)` : ''}`,
      );
    } else if (resp.immediateAggroIds.length > 0) {
      const newlyHostile = turnTownHostile(npc, this.npcs, this.player.x, this.player.z);
      if (resp.reputationDelta < 0) {
        this.townReputation = Math.max(-100, this.townReputation + resp.reputationDelta);
        this.factionTownRep = clampFactionRep(this.factionTownRep + resp.reputationDelta * 2);
      }
      this.pushBanner(
        `${npc.name}${newlyHostile.length > 0 || res.provoked.length > 1 ? ' and town' : ''} turned hostile!${resp.reputationDelta < 0 ? ` ${resp.reputationDelta} REP` : ''}`,
      );
    } else if (resp.investigators.length > 0) {
      this.pushFeed(res.killed ? `Killed ${npc.name} — townsfolk are investigating!` : `Attacked ${npc.name} — townsfolk are checking your spot!`);
    } else if (resp.stealthAssassination && res.killed) {
      this.pushFeed(`Stealth assassination — ${npc.name} eliminated undetected.`);
    } else if (!res.killed && res.provoked.length > 0) {
      this.pushBanner(`${npc.name}${res.provoked.length > 1 ? ' and town' : ''} turned hostile!`);
    } else if (res.killed) {
      this.pushFeed(`Killed ${npc.name}.`);
    }
  }

  private checkPlayerProjectilesVsNpcs(dt: number): void {
    if (this.npcs.length === 0 || this.projectiles.length === 0) return;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p.alive || p.id < 0) continue;
      const segX = p.vx * dt;
      const segY = p.vy * dt;
      const segZ = p.vz * dt;
      const segLen = Math.hypot(segX, segY, segZ);
      if (segLen < 1e-4) continue;
      const dirX = segX / segLen;
      const dirY = segY / segLen;
      const dirZ = segZ / segLen;

      let bestNpc: FrontierNpc | null = null;
      let bestDist = segLen;
      let bestZone: 'head' | 'torso' | 'limbs' = 'torso';
      let bestLimb: 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg' | undefined;
      let bestHx = p.x;
      let bestHy = p.y;
      let bestHz = p.z;

      for (let j = this.npcs.length - 1; j >= 0; j--) {
        const npc = this.npcs[j];
        const rx = npc.x - p.x;
        const rz = npc.z - p.z;
        const pad = segLen + 2.4;
        if (rx * rx + rz * rz > pad * pad) continue;

        const rigHit = this.npcRenderer.raycastEntityRig(npc.id, p.x, p.y, p.z, dirX, dirY, dirZ, bestDist);
        if (rigHit && rigHit.dist < bestDist) {
          bestDist = rigHit.dist;
          bestNpc = npc;
          bestZone = rigHit.zone;
          bestLimb = rigHit.goreLimb;
          bestHx = rigHit.hx;
          bestHy = rigHit.hy;
          bestHz = rigHit.hz;
        }
      }

      if (!bestNpc) continue;
      const speedNow = Math.hypot(p.vx, p.vy, p.vz);
      const dmg = Math.max(12, Math.min(85, (0.5 * p.bulletMassKg * speedNow * speedNow) / 35)) * (p.energyScale ?? 1);
      const isHead = bestZone === 'head';
      const wCode = p.weaponCode ?? '';
      const hasSupp = Boolean(wCode && this.weaponAttachments[wCode]?.muzzle);
      const isQuiet = Boolean(p.isArrow) || !p.supersonic && hasSupp || (wCode ? computeWeaponStealthProfile(wCode, hasSupp, p.supersonic ? 148 : 112).isQuiet : false);
      const allowGore = !p.isArrow && isGoreCapableWeapon({ weaponCode: wCode || undefined, damage: dmg });

      this.applyStealthNpcAttack(
        bestNpc,
        dmg,
        isHead,
        bestLimb,
        allowGore,
        isQuiet,
        bestHx,
        bestHy,
        bestHz,
        dirX,
        dirY,
        dirZ,
      );
      if (p.isArrow) {
        this.stuckArrows.stick({
          hitX: bestHx,
          hitY: bestHy,
          hitZ: bestHz,
          dirX,
          dirY,
          dirZ,
          isBolt: p.weaponCode === 'wpn_crossbow_tactical',
          timeSec: this.simTime,
          attachTarget: this.npcRenderer.getAttachGroup(bestNpc.id),
        });
      }
      p.alive = false;
      this.projectiles.splice(i, 1);
    }
  }

  private pruneExpiredCorpses(): void {
    const deadInfCount = this.infected.reduce((acc, e) => acc + (e.alive ? 0 : 1), 0);
    const deadRaiCount = this.raiders.reduce((acc, e) => acc + (e.alive ? 0 : 1), 0);
    const totalDead = deadInfCount + deadRaiCount;
    if (deadInfCount > 0) {
      this.infected = this.infected.filter((e) => e.alive || !shouldPruneCorpse(e.deadAgeSec ?? 0, totalDead, MAX_CORPSES, CORPSE_TTL_SEC));
    }
    if (deadRaiCount > 0) {
      this.raiders = this.raiders.filter((e) => e.alive || !shouldPruneCorpse(e.deadAgeSec ?? 0, totalDead, MAX_CORPSES, CORPSE_TTL_SEC));
    }
    if (this.npcs.some((n) => !n.alive && n.questIds.length === 0)) {
      this.npcs = this.npcs.filter((n) => n.alive || n.questIds.length > 0 || !shouldPruneCorpse(n.deadAgeSec ?? 0, totalDead, MAX_CORPSES, CORPSE_TTL_SEC));
    }
  }

  /**
   * Executes real gameplay functionality for every Iron & Ashfall expansion block,
   * medical item, food/drink, weapon-maintenance item, fire-starter, light, and utility tool.
   * Returns true if the slot action was fully handled here.
   */
  private handleExpansionItemUse(slotIdx: number, item: InventorySlotItem): boolean {
    const expId = item.expansionItemId;
    if (!expId) return false;

    // 1. Expansion blocks always select their mapped placeable voxel block.
    const blk = EXPANSION_BLOCK_REGISTRY[expId];
    if (blk) {
      const blockId = item.blockId ?? getMappedExpansionBlockId(blk.id);
      this.selectBuildBlock(blockId);
      this.pushFeed(`Equipped ${blk.name} — ready to place.`);
      this.emitHud();
      return true;
    }

    const def = EXPANSION_ITEM_REGISTRY[expId];
    if (!def) return false;

    // 2. Utilities & Tools with real world interaction (lights, fire-starters, scout tools, lockpick, wire cutters)
    if (expId === 'item_oil_lantern' || expId === 'item_headlamp') {
      const lightId: keyof typeof HANDHELD_LIGHTS = expId === 'item_oil_lantern' ? 'hand_torch' : 'flashlight';
      grantOwnedLight(this.equipables, lightId);
      const turningOn = this.equipables.activeLight !== lightId || !this.equipables.lightOn;
      this.equipables.activeLight = lightId;
      this.equipables.lightOn = turningOn;
      if (turningOn && expId === 'item_oil_lantern') {
        this.player.bio.coreTempC = Math.min(37.4, this.player.bio.coreTempC + 0.9);
      }
      this.audio.playGatherChime();
      this.pushBanner(`${def.name}: ${turningOn ? 'ON [L]' : 'OFF [L]'}${expId === 'item_oil_lantern' && turningOn ? ' (+0.9°C warmth)' : ''}`);
      this.emitHud();
      return true;
    }

    if (expId === 'item_geiger_counter') {
      this.rebuildHotbarWheel();
      const idx = this.hotbarWheel.findIndex((h) => h.weaponCode === 'geiger' || h.id === 'item_geiger_counter');
      if (idx >= 0) this.selectHotbarIndex(idx);
      const rad = this.player.bio.currentRadRateMsvH;
      this.audio.playGeigerClick();
      this.pushBanner(`Geiger: ${rad.toFixed(2)} mSv/h · Dose: ${this.player.bio.radiationMsv.toFixed(1)} mSv`);
      this.emitHud();
      return true;
    }

    if (expId === 'item_field_compass') {
      const deg = ((Math.round((-this.player.yaw * 180) / Math.PI) % 360) + 360) % 360;
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const card = dirs[Math.round(deg / 45) % 8];
      this.pushBanner(`Bearing: ${card} ${deg}° · Pos (${Math.round(this.player.x)}, ${Math.round(this.player.z)})`);
      this.emitHud();
      return true;
    }

    if (expId === 'item_binoculars') {
      this.binocularsActive = !this.binocularsActive;
      this.audio.playWeaponCycle('bolt');
      this.pushBanner(
        this.binocularsActive
          ? `Binoculars: ${this.binocularsZoom}× PiP Zoom Active (scroll to zoom, use again to lower)`
          : 'Binoculars Lowered',
      );
      this.emitHud();
      return true;
    }

    if (expId === 'item_bow_drill' || expId === 'item_flint_and_steel' || expId === 'item_stormproof_matches') {
      const isCampfireKit = expId === 'item_flint_and_steel';
      if (isCampfireKit && this.activeCampfireKitPos) {
        const ak = this.activeCampfireKitPos;
        if (this.world.getBlock(ak.vx, ak.vy, ak.vz) === BLOCK_IDS.CAMPFIRE_HEARTH) {
          this.pushBanner('Campfire Kit already deployed — aim at it and press [G] to take it down first.');
          this.emitHud();
          return true;
        }
        this.activeCampfireKitPos = null;
      }
      const isRaining = this.climate.rainIntensity > 0.25;
      if (isRaining && !this.player.underRoof && expId !== 'item_stormproof_matches') {
        this.pushBanner('Rain extinguished the spark! Take shelter or use Stormproof Matches.');
        this.emitHud();
        return true;
      }
      const fx = this.player.x - Math.sin(this.player.yaw) * 1.4;
      const fz = this.player.z - Math.cos(this.player.yaw) * 1.4;
      const floorY = this.world.getSupportFloorY(fx, this.player.y + 0.8, fz, 0.25, 2.5);
      if (floorY !== null) {
        const vx = Math.floor(fx / 0.5);
        const vy = Math.floor((floorY + 0.05) / 0.5);
        const vz = Math.floor(fz / 0.5);
        if (this.world.getBlock(vx, vy, vz) === BLOCK_IDS.AIR) {
          this.world.setBlock(vx, vy, vz, BLOCK_IDS.CAMPFIRE_HEARTH, true);
          this.recordVoxelDelta(vx, vy, vz, BLOCK_IDS.CAMPFIRE_HEARTH);
          this.remeshAllDirtySubchunks(4.0);
          this.syncCampfireMeshes(true);
          this.player.bio.coreTempC = Math.min(37.4, this.player.bio.coreTempC + 0.8);
          this.audio.playGatherChime();
          if (isCampfireKit) {
            this.activeCampfireKitPos = { vx, vy, vz };
            item.quantity -= 1;
            if (item.quantity <= 0) this.inventory.slots[slotIdx] = null;
            this.pushBanner('Campfire Kit deployed! Aim & press [F] to cook, [G] to take down & reuse.');
          } else {
            this.pushBanner(`${def.name}: Ignited Campfire Hearth!`);
          }
        } else {
          if (isCampfireKit) {
            this.pushBanner('Spot is blocked — step into open ground to place your Campfire Kit.');
          } else {
            this.player.bio.coreTempC = Math.min(37.4, this.player.bio.coreTempC + 0.8);
            this.pushBanner(`${def.name}: Warmed hands (+0.8°C).`);
          }
        }
      } else {
        if (isCampfireKit) {
          this.pushBanner('Find solid ground to deploy your Campfire Kit.');
        } else {
          this.player.bio.coreTempC = Math.min(37.4, this.player.bio.coreTempC + 0.8);
          this.pushBanner(`${def.name}: Started tinder (+0.8°C).`);
        }
      }
      if (expId === 'item_stormproof_matches') {
        item.quantity -= 1;
        if (item.quantity <= 0) this.inventory.slots[slotIdx] = null;
      }
      this.emitHud();
      return true;
    }

    if (expId === 'item_wire_cutters') {
      const fx = this.player.x - Math.sin(this.player.yaw) * 1.5;
      const fz = this.player.z - Math.cos(this.player.yaw) * 1.5;
      let cleared = 0;
      for (let ox = -2; ox <= 2; ox++) {
        for (let oz = -2; oz <= 2; oz++) {
          for (let oy = -1; oy <= 2; oy++) {
            const vx = Math.floor(fx / 0.5) + ox;
            const vy = Math.floor(this.player.y / 0.5) + oy;
            const vz = Math.floor(fz / 0.5) + oz;
            const b = this.world.getBlock(vx, vy, vz);
            if (b === BLOCK_IDS.BARBED_WIRE_TRAP || b === BLOCK_IDS.SPIKE_TRAP) {
              this.world.setBlock(vx, vy, vz, BLOCK_IDS.AIR, true);
              cleared++;
            }
          }
        }
      }
      if (cleared > 0) {
        const scrap = makeExpansionInventoryItem('item_scrap_steel', cleared);
        if (scrap) this.addItemOrDrop(scrap);
        this.audio.playGatherChime();
        this.pushBanner(`Cut ${cleared} trap${cleared > 1 ? 's' : ''} — salvaged Scrap Steel!`);
      } else {
        this.pushFeed('Aim near Barbed Wire or Spike Traps to cut and salvage them.');
      }
      this.emitHud();
      return true;
    }

    if (expId === 'item_lockpick_set') {
      let best: WorldContainer | null = null;
      let bestDist = 4.6;
      for (const c of this.containers) {
        if (!c.searchable || c.opened) continue;
        const d = Math.hypot(c.x - this.player.x, c.y - this.player.y, c.z - this.player.z);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (best) {
        best.opened = true;
        const lootBonus = makeExpansionInventoryItem('item_scrap_steel', 2);
        if (lootBonus) this.addItemOrDrop(lootBonus);
        this.audio.playGatherChime();
        this.pushBanner(`Lockpicked ${best.label}! (+2 Scrap Steel bonus)`);
      } else {
        this.pushFeed('No locked container within 4.5m — approach a crate or locker.');
      }
      this.emitHud();
      return true;
    }

    // 3. Maintenance & Filter items
    if (def.functionalEffect?.jamClear || def.functionalEffect?.conditionRestorePct) {
      const activeWpn = this.getActiveWeaponState();
      if (activeWpn) {
        activeWpn.jammed = false;
      }
      let repaired = 0;
      for (const s of this.inventory.slots) {
        if (s?.conditionMeta && (s.category === 'weapon' || s.weaponCode)) {
          s.conditionMeta.jammed = false;
          if (s.conditionMeta.maxDurability) {
            const gain = Math.round(s.conditionMeta.maxDurability * ((def.functionalEffect.conditionRestorePct ?? 40) / 100));
            s.conditionMeta.durability = Math.min(s.conditionMeta.maxDurability, (s.conditionMeta.durability ?? 0) + gain);
          }
          repaired++;
        }
      }
      if (this.equippedGear.vest) {
        this.equippedGear.vest.durability = Math.min(100, this.equippedGear.vest.durability + 10);
        this.gearHudVersion++;
      }
      this.audio.playWeaponCycle('reload');
      this.pushBanner(`${def.name}: Cleared jams & restored firearm condition${repaired > 0 ? ` (${repaired} item${repaired > 1 ? 's' : ''})` : ''}.`);
      item.quantity -= 1;
      if (item.quantity <= 0) this.inventory.slots[slotIdx] = null;
      this.emitHud();
      return true;
    }

    if (def.functionalEffect?.edgeRestorePct) {
      const pct = def.functionalEffect.edgeRestorePct;
      let honed = 0;
      for (const s of this.inventory.slots) {
        if (s?.category === 'melee') {
          if (!s.conditionMeta) s.conditionMeta = { durability: 100, maxDurability: 100, edgeSharpness: 1 };
          s.conditionMeta.edgeSharpness = Math.min(1, (s.conditionMeta.edgeSharpness ?? 0.5) + pct / 100);
          if (s.conditionMeta.maxDurability) {
            s.conditionMeta.durability = Math.min(
              s.conditionMeta.maxDurability,
              (s.conditionMeta.durability ?? 0) + Math.round(s.conditionMeta.maxDurability * (pct / 100)),
            );
          }
          honed++;
        }
      }
      this.audio.playWhetstoneScrape();
      this.pushBanner(`${def.name}: Honed ${honed > 0 ? `${honed} blade(s)` : 'active tool'} (+${pct}% edge & durability).`);
      item.quantity -= 1;
      if (item.quantity <= 0) this.inventory.slots[slotIdx] = null;
      this.emitHud();
      return true;
    }

    if (def.functionalEffect?.filterMinutes) {
      const mins = def.functionalEffect.filterMinutes;
      if (this.equippedGear.face) {
        this.equippedGear.face.durability = Math.min(100, this.equippedGear.face.durability + 100);
        this.gearHudVersion++;
      }
      this.player.bio.radBufferMsv = Math.min(160, (this.player.bio.radBufferMsv ?? 0) + mins * 1.5);
      this.audio.playGatherChime();
      this.pushBanner(`${def.name}: Refilled respirator filter (+${mins} min air protection).`);
      item.quantity -= 1;
      if (item.quantity <= 0) this.inventory.slots[slotIdx] = null;
      this.emitHud();
      return true;
    }

    // 4. Medical & Food/Drink items — apply exact functionalEffect values via evaluateExpansionMedicalEffect
    if ((def.category === 'medical' || def.category === 'food_water') && def.functionalEffect) {
      const out = evaluateExpansionMedicalEffect(expId, Math.random());
      if (out) {
        const gStats = computeGearStats(this.equippedGear, this.skills.endurance.level);
        const cookMult = def.category === 'food_water' ? 1 + this.skills.cooking.level * 0.05 : gStats.healBonusMult;
        const bio = this.player.bio;
        if (out.hpDelta !== 0) {
          const heal = out.hpDelta > 0 ? out.hpDelta * cookMult * 0.45 : out.hpDelta * 0.45;
          for (const z of Object.values(bio.zones)) {
            z.hp = Math.min(100, Math.max(0, z.hp + heal));
          }
        }
        if (out.caloriesDelta !== 0) {
          bio.calories = Math.min(2500, Math.max(0, bio.calories + out.caloriesDelta * cookMult));
        }
        if (out.hydrationDelta !== 0) {
          bio.hydration = Math.min(100, Math.max(0, bio.hydration + out.hydrationDelta));
        }
        if (out.warmthDeltaC !== 0) {
          bio.coreTempC = Math.min(37.4, Math.max(32, bio.coreTempC + out.warmthDeltaC));
        }
        if (out.bleedReducedBy > 0) {
          const drop = out.bleedReducedBy >= 3 ? 1.0 : out.bleedReducedBy === 2 ? 0.65 : 0.35;
          for (const z of Object.values(bio.zones)) {
            if (z.bleeding > 0) z.bleeding = Math.max(0, z.bleeding - drop);
          }
          bio.bloodMl = Math.min(5000, bio.bloodMl + out.bleedReducedBy * 180);
        }
        if (out.infectionDelta !== 0) {
          bio.infection = Math.min(1, Math.max(0, (bio.infection ?? 0) + out.infectionDelta));
        }
        if (out.fractureStabilized) {
          for (const z of Object.values(bio.zones)) z.fractured = false;
        }
        if (out.foodPoisoningCured) {
          bio.foodPoisoning = 0;
        }
        if (out.radBufferAddedMsv > 0) {
          bio.radBufferMsv = Math.min(200, (bio.radBufferMsv ?? 0) + out.radBufferAddedMsv);
        }
        if (out.radDeltaMsv !== 0) {
          bio.radiationMsv = Math.max(0, bio.radiationMsv + out.radDeltaMsv);
        }
        if (out.painReliefSec > 0) {
          this.player.painkillerTimer = Math.max(this.player.painkillerTimer, out.painReliefSec);
        }
        if (out.staminaBoostSec > 0) {
          bio.staminaBoostTimer = Math.max(bio.staminaBoostTimer ?? 0, out.staminaBoostSec);
        }
        if (out.crashPenaltySec > 0) {
          bio.crashPenaltyTimer = Math.max(bio.crashPenaltyTimer ?? 0, out.crashPenaltySec);
        }
        if (out.returnedEmptyItemId) {
          const empty = makeExpansionInventoryItem(out.returnedEmptyItemId, 1);
          if (empty) this.addItemOrDrop(empty);
        }
        const notes: string[] = [];
        if (out.hpDelta > 0) notes.push(`+${Math.round(out.hpDelta)} HP`);
        if (out.caloriesDelta > 0) notes.push(`+${Math.round(out.caloriesDelta * cookMult)} kcal`);
        if (out.hydrationDelta !== 0) notes.push(`${out.hydrationDelta > 0 ? '+' : ''}${out.hydrationDelta} H₂O`);
        if (out.bleedReducedBy > 0) notes.push(`bleed -${out.bleedReducedBy}`);
        if (out.infectionDelta > 0.05) notes.push('infection risk!');
        else if (out.infectionDelta < -0.05) notes.push('sterilized');
        if (out.fractureStabilized) notes.push('fracture set');
        if (out.foodPoisoningCured) notes.push('poison cured');
        if (out.radBufferAddedMsv > 0) notes.push(`+${out.radBufferAddedMsv} mSv shield`);
        if (out.staminaBoostSec > 0) notes.push(`stamina ${out.staminaBoostSec}s`);
        if (out.painReliefSec > 0) notes.push(`pain relief ${out.painReliefSec}s`);
        this.audio.playGatherChime();
        this.pushFeed(`Used ${def.name}${notes.length > 0 ? ` (${notes.join(', ')})` : ''}.`);
        item.quantity -= 1;
        if (item.quantity <= 0) this.inventory.slots[slotIdx] = null;
        this.emitHud();
        return true;
      }
    }

    // 5. Fallback for empty containers / raw materials / unmapped
    if (def.category === 'raw_material') {
      this.pushFeed(`${def.name}: ${def.description}`);
      this.emitHud();
      return true;
    }

    return false;
  }

  private consumeMedicalOrFoodEffect(effectKind: NonNullable<InventorySlotItem['effectKind']>): boolean {
    const gStats = computeGearStats(this.equippedGear, this.skills.endurance.level);
    const healMult = gStats.healBonusMult;
    const cookMult = (1 + this.skills.cooking.level * 0.05) * healMult;
    if (
      effectKind === 'bandage' ||
      effectKind === 'splint' ||
      effectKind === 'ki_tablet' ||
      effectKind === 'ration' ||
      effectKind === 'charcoal' ||
      effectKind === 'antibiotics' ||
      effectKind === 'antiseptic' ||
      effectKind === 'electrolytes' ||
      effectKind === 'herbal_tea' ||
      effectKind === 'suture_kit' ||
      effectKind === 'stim_injector'
    ) {
      const msg = applyMedicalTreatment(this.player, effectKind);
      if (healMult > 1.01 && (effectKind === 'bandage' || effectKind === 'suture_kit')) {
        for (const z of Object.values(this.player.bio.zones)) {
          z.hp = Math.min(100, z.hp + 12 * (healMult - 1));
        }
      }
      if (effectKind === 'ration') {
        this.addItemOrDrop(makeMedicalInventoryItem('empty_can', 1));
      }
      this.pushFeed(msg);
      this.audio.playGatherChime();
      return true;
    }
    let matched = true;
    if (effectKind === 'painkillers') {
      this.player.painkillerTimer = 60;
      for (const z of Object.values(this.player.bio.zones)) {
        z.hp = Math.min(100, z.hp + 12 * healMult);
      }
      this.pushFeed('Painkillers active (60s) — boosted stamina & steadier aim.');
    } else if (effectKind === 'cbd_oil') {
      this.player.cbdHealTimer = 40;
      this.player.hempCalmTimer = Math.max(this.player.hempCalmTimer, 35);
      this.pushFeed('CBD Tincture Oil soothing wounds & lowering pulse.');
    } else if (effectKind === 'rolled_joint') {
      this.player.hempCalmTimer = 45;
      this.player.jointTimer = 50;
      this.player.bio.adrenaline = Math.max(0, this.player.bio.adrenaline - 0.5);
      this.pushBanner('HEMP JOINT — Altered Vision · +22% Damage Resist · Slight Endurance Drain');
      this.pushFeed('Rolled Hemp Joint active (50s): calm nerves, psychedelic haze, +22% dmg resist, slight stamina nerf.');
    } else if (effectKind === 'psilocybin_mushroom') {
      this.player.psilocybinTimer = 75;
      this.psilocybinPermanentBonus = Math.min(4, this.psilocybinPermanentBonus + 0.35);
      const lv = addSkillXp(this.skills, 'perception', 45);
      this.pushBanner('PSILOCYBIN VISION — Depth-of-Field & Contrast Shifted');
      if (lv.leveledUp) this.pushFeed(`${lv.skillLabel} leveled up to Lv.${lv.newLevel}!`);
    } else if (effectKind === 'lions_mane_mushroom') {
      this.player.bio.calories = Math.min(2500, this.player.bio.calories + 210 * cookMult);
      this.player.bio.hydration = Math.min(100, this.player.bio.hydration + 10 * cookMult);
      this.player.bio.stamina = Math.min(100, this.player.bio.stamina + 35);
      this.player.bio.zones.thorax.hp = Math.min(100, this.player.bio.zones.thorax.hp + 10 * healMult);
      addSkillXp(this.skills, 'perception', 20);
      this.pushFeed("Ate Lion's Mane Mushroom (+210 kcal, +35 Stamina, sharper focus).");
    } else if (effectKind === 'reishi_mushroom') {
      this.player.bio.foodPoisoning = Math.max(0, (this.player.bio.foodPoisoning ?? 0) - 0.55);
      this.player.bio.radiationMsv = Math.max(0, this.player.bio.radiationMsv - 15);
      for (const z of Object.values(this.player.bio.zones)) z.hp = Math.min(100, z.hp + 14 * healMult);
      this.pushFeed('Consumed Reishi Shelf Fungus (+14 HP, soothes poisoning & radiation).');
    } else if (effectKind === 'amanita_mushroom') {
      this.player.bio.foodPoisoning = Math.min(1, (this.player.bio.foodPoisoning ?? 0) + 0.72);
      this.player.bio.hydration = Math.max(0, this.player.bio.hydration - 14);
      this.player.bio.zones.thorax.hp = Math.max(15, this.player.bio.zones.thorax.hp - 12);
      this.pushBanner('TOXIC AMANITA! Severe nausea & poisoning — take Activated Charcoal!');
    } else if (effectKind === 'huckleberries') {
      this.player.bio.calories = Math.min(2500, this.player.bio.calories + 160 * cookMult);
      this.player.bio.hydration = Math.min(100, this.player.bio.hydration + 18 * cookMult);
      this.player.bio.zones.thorax.hp = Math.min(100, this.player.bio.zones.thorax.hp + 8 * healMult);
      this.pushFeed('Ate Wild Huckleberries (+18% H2O, +160 kcal).');
    } else if (effectKind === 'apple_red') {
      this.player.bio.calories = Math.min(2500, this.player.bio.calories + 180 * cookMult);
      this.player.bio.hydration = Math.min(100, this.player.bio.hydration + 14 * cookMult);
      this.player.bio.zones.thorax.hp = Math.min(100, this.player.bio.zones.thorax.hp + 6 * healMult);
      this.pushFeed('Ate Crisp Red Apple (+180 kcal, +14% H2O).');
    } else if (effectKind === 'apple_green') {
      this.player.bio.calories = Math.min(2500, this.player.bio.calories + 165 * cookMult);
      this.player.bio.hydration = Math.min(100, this.player.bio.hydration + 18 * cookMult);
      this.player.bio.zones.thorax.hp = Math.min(100, this.player.bio.zones.thorax.hp + 5 * healMult);
      this.pushFeed('Ate Tart Green Apple (+165 kcal, +18% H2O).');
    } else if (effectKind === 'apple_gold') {
      this.player.bio.calories = Math.min(2500, this.player.bio.calories + 220 * cookMult);
      this.player.bio.hydration = Math.min(100, this.player.bio.hydration + 16 * cookMult);
      this.player.bio.zones.thorax.hp = Math.min(100, this.player.bio.zones.thorax.hp + 12 * healMult);
      this.pushFeed('Ate Golden Honey Apple (+220 kcal, +16% H2O, +12 HP).');
    } else if (effectKind === 'cooked_meat') {
      this.player.bio.calories = Math.min(2500, this.player.bio.calories + 640 * cookMult);
      this.player.bio.coreTempC = Math.min(37.2, this.player.bio.coreTempC + 0.7);
      for (const z of Object.values(this.player.bio.zones)) z.hp = Math.min(100, z.hp + 20 * healMult);
      this.pushFeed('Ate Seared Venison Jerky (+640 kcal, +20 HP).');
    } else if (effectKind === 'roast_elk_steak') {
      this.player.bio.calories = Math.min(2500, this.player.bio.calories + 740 * cookMult);
      this.player.bio.hydration = Math.min(100, this.player.bio.hydration + 10);
      this.player.bio.coreTempC = Math.min(37.4, this.player.bio.coreTempC + 1.0);
      for (const z of Object.values(this.player.bio.zones)) z.hp = Math.min(100, z.hp + 34 * healMult);
      this.pushFeed('Ate Roast Elk Steak (+740 kcal, +34 HP).');
    } else if (effectKind === 'bear_medallion') {
      this.player.bio.calories = Math.min(2500, this.player.bio.calories + 860 * cookMult);
      this.player.bio.coreTempC = Math.min(37.4, this.player.bio.coreTempC + 1.2);
      for (const z of Object.values(this.player.bio.zones)) z.hp = Math.min(100, z.hp + 42 * healMult);
      this.pushFeed('Ate Glazed Bear Medallion (+860 kcal, +42 HP).');
    } else if (effectKind === 'smoked_rabbit') {
      this.player.bio.calories = Math.min(2500, this.player.bio.calories + 490 * cookMult);
      this.player.bio.hydration = Math.min(100, this.player.bio.hydration + 12);
      this.player.bio.coreTempC = Math.min(37.2, this.player.bio.coreTempC + 0.6);
      for (const z of Object.values(this.player.bio.zones)) z.hp = Math.min(100, z.hp + 26 * healMult);
      this.pushFeed('Ate Smoked Trail Rabbit (+490 kcal, +26 HP).');
    } else if (effectKind === 'venison_stew') {
      this.player.bio.calories = Math.min(2500, this.player.bio.calories + 680 * cookMult);
      this.player.bio.hydration = Math.min(100, this.player.bio.hydration + 42);
      this.player.bio.coreTempC = Math.min(37.5, this.player.bio.coreTempC + 1.6);
      for (const z of Object.values(this.player.bio.zones)) z.hp = Math.min(100, z.hp + 38 * healMult);
      this.pushFeed('Ate Hearty Venison Stew (+680 kcal, +42% H2O, +38 HP).');
    } else if (effectKind === 'water_bottle') {
      this.player.bio.hydration = Math.min(100, this.player.bio.hydration + 42);
      this.addItemOrDrop(makeMedicalInventoryItem('empty_bottle', 1));
      this.pushFeed('Drank Snowmelt Canteen (+42% H2O, kept empty bottle).');
    } else if (effectKind === 'murky_water') {
      this.player.bio.hydration = Math.min(100, this.player.bio.hydration + 24);
      this.player.bio.foodPoisoning = Math.min(1, (this.player.bio.foodPoisoning ?? 0) + 0.36);
      this.addItemOrDrop(makeMedicalInventoryItem('empty_bottle', 1));
      this.pushBanner('Drank UNBOILED creek water — stomach cramps! Take Charcoal or boil next time.');
    } else if (effectKind === 'raw_venison' || effectKind === 'raw_poultry') {
      this.player.bio.calories = Math.min(2500, this.player.bio.calories + (effectKind === 'raw_venison' ? 180 : 120));
      this.player.bio.foodPoisoning = Math.min(1, (this.player.bio.foodPoisoning ?? 0) + (effectKind === 'raw_poultry' ? 0.58 : 0.42));
      this.pushBanner(`Ate RAW ${effectKind === 'raw_poultry' ? 'poultry' : 'venison'} — food poisoning risk! Cook over heat.`);
    } else {
      matched = false;
    }
    if (matched) {
      this.audio.playGatherChime();
    }
    return matched;
  }

  dropInventorySlot(slotIdx: number): void {
    const item = this.inventory.slots[slotIdx];
    if (!item) return;
    this.inventory.slots[slotIdx] = null;
    this.dropItemToWorld(item);
    this.pushFeed(`Dropped ${item.name} on the ground.`);
    this.rebuildHotbarWheel();
    this.emitHud();
  }

  /** Removes an inventory slot cleanly (no ground drop). Never removes empty hand. */
  removeInventorySlot(slotIdx: number): void {
    const item = this.inventory.slots[slotIdx];
    if (!item) return;
    if (item.meleeId === 'empty_hand' || item.code === 'empty_hand' || item.code === 'slot_empty_hand') {
      return;
    }
    this.inventory.slots[slotIdx] = null;
    if (item.weaponCode) {
      const stillOwned = this.inventory.slots.some((s) => s && s.weaponCode === item.weaponCode);
      if (!stillOwned) {
        this.ownedWeaponCodes = this.ownedWeaponCodes.filter((c) => c !== item.weaponCode);
      }
    }
    this.pushFeed(`Removed ${item.name} from inventory.`);
    this.rebuildHotbarWheel();
    this.emitHud();
  }

  /** Removes the item represented by a live hotbar slot (never removes Empty Hands). */
  removeHotbarItem(hotbarIdx: number): void {
    const h = this.hotbarWheel[hotbarIdx];
    if (!h || h.kind === 'empty_hand' || h.id === 'slot_empty_hand') return;

    if (h.kind === 'weapon' && h.weaponCode) {
      this.ownedWeaponCodes = this.ownedWeaponCodes.filter((c) => c !== h.weaponCode);
      for (let i = 0; i < this.inventory.slots.length; i++) {
        const s = this.inventory.slots[i];
        if (s && s.weaponCode === h.weaponCode) this.inventory.slots[i] = null;
      }
    } else if (h.weaponCode === 'geiger' || h.id === 'item_geiger_counter') {
      for (let i = 0; i < this.inventory.slots.length; i++) {
        const s = this.inventory.slots[i];
        if (s && (s.expansionItemId === 'item_geiger_counter' || s.code?.toLowerCase().includes('geiger'))) {
          this.inventory.slots[i] = null;
        }
      }
    } else if (h.kind === 'melee' && h.meleeId && h.meleeId !== 'empty_hand') {
      for (let i = 0; i < this.inventory.slots.length; i++) {
        const s = this.inventory.slots[i];
        if (s && s.meleeId === h.meleeId) this.inventory.slots[i] = null;
      }
    } else if (h.kind === 'block' && h.blockId !== undefined) {
      for (let i = 0; i < this.inventory.slots.length; i++) {
        const s = this.inventory.slots[i];
        if (s && s.category === 'block' && s.blockId === h.blockId) this.inventory.slots[i] = null;
      }
    } else if (h.kind === 'food') {
      if (h.foodSlotIndex !== undefined && this.inventory.slots[h.foodSlotIndex]) {
        this.inventory.slots[h.foodSlotIndex] = null;
      } else if (this.equippedFoodSlotIdx !== null && this.inventory.slots[this.equippedFoodSlotIdx]) {
        this.inventory.slots[this.equippedFoodSlotIdx] = null;
      }
      this.equippedFoodSlotIdx = null;
      this.eatElapsedSec = 0;
    } else {
      for (let i = 0; i < this.inventory.slots.length; i++) {
        const s = this.inventory.slots[i];
        if (!s) continue;
        if (s.id === h.id || (h.weaponCode && s.weaponCode === h.weaponCode)) {
          this.inventory.slots[i] = null;
          break;
        }
      }
    }
    if (hotbarIdx < this.activeHotbarIndex) {
      this.activeHotbarIndex = Math.max(0, this.activeHotbarIndex - 1);
    } else if (hotbarIdx === this.activeHotbarIndex) {
      this.activeHotbarIndex = Math.max(0, hotbarIdx - 1);
    }
    this.pushFeed(`Removed ${h.label} from hotbar.`);
    this.rebuildHotbarWheel();
    this.emitHud();
  }

  dragTransferLoot(
    fromSide: 'player' | 'container',
    fromIdx: number,
    toSide: 'player' | 'container',
    toIdx: number,
  ): void {
    if (!this.openLootRef || !this.openLootTarget) return;
    const fromGrid = fromSide === 'player' ? this.inventory.slots : this.openLootRef.grid;
    const toGrid = toSide === 'player' ? this.inventory.slots : this.openLootRef.grid;
    transferBetweenSlotGrids(fromGrid, fromIdx, toGrid, toIdx);
    this.afterLootContainerTransfer();
  }

  quickTransferLoot(fromSide: 'player' | 'container', idx: number): void {
    if (!this.openLootRef || !this.openLootTarget) return;
    const fromGrid = fromSide === 'player' ? this.inventory.slots : this.openLootRef.grid;
    const toGrid = fromSide === 'player' ? this.openLootRef.grid : this.inventory.slots;
    const item = fromGrid[idx];
    if (!item) return;

    // Auto-absorb ammo or raw crafting materials directly if moving into player
    if (fromSide === 'container' && item.category === 'ammo' && item.ammoKey) {
      this.ammoReserves[item.ammoKey] = (this.ammoReserves[item.ammoKey] ?? 0) + item.quantity;
      fromGrid[idx] = null;
      this.audio.playLootTransfer('ammo');
      this.pushFeed(`Looted +${item.quantity} ${item.name}`);
      this.afterLootContainerTransfer();
      return;
    }
    if (fromSide === 'container' && item.category === 'material' && item.resourceKey) {
      const rk = item.resourceKey;
      const pouchRec = this.pouch as unknown as Record<string, number>;
      pouchRec[rk] = (pouchRec[rk] ?? 0) + item.quantity;
      fromGrid[idx] = null;
      this.audio.playLootTransfer('material');
      this.pushFeed(`Looted +${item.quantity} ${item.name}`);
      this.afterLootContainerTransfer();
      return;
    }

    if (quickTransferSlot(fromGrid, idx, toGrid)) {
      this.audio.playLootTransfer(item.category);
      this.afterLootContainerTransfer();
    } else {
      this.pushBanner('Backpack full — drop or equip an item!');
    }
  }

  takeAllLoot(): void {
    if (!this.openLootRef || !this.openLootTarget) return;
    const grid = this.openLootRef.grid;
    for (let i = 0; i < grid.length; i++) {
      if (grid[i]) {
        this.quickTransferLoot('container', i);
      }
    }
  }

  private afterLootContainerTransfer(): void {
    if (this.openLootRef && this.openLootTarget) {
      this.openLootTarget.slots = [...this.openLootRef.grid];
      if (this.openLootRef.container) {
        this.openLootRef.container.opened = true;
      }
      if (this.mpClient?.getStatus() === 'connected' && this.openLootTarget.kind === 'container') {
        this.mpClient.send({
          type: 'container_sync',
          containerId: this.openLootTarget.targetId,
          slots: this.openLootRef.grid.map((s) => (s ? { ...s } : null)),
        });
      }
    }
    this.syncOwnedWeaponsFromInventory();
    this.checkQuestInventoryProgress();
    this.rebuildHotbarWheel();
    this.emitHud();
  }

  // =========================================================================
  // Crafting, Quests, Map Waypoints & Fast Travel
  // =========================================================================

  craftRecipeById(recipeId: string): void {
    const recipe = CRAFTING_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return;
    const stationOk =
      recipe.station === 'hand' ||
      (this.nearBench ? isStationUnlocked(recipe.station, this.nearBench) : false) ||
      this.playMode === 'creative';
    if (!stationOk) {
      this.pushFeed(`Stand near a ${recipe.station} bench to craft ${recipe.name}.`);
      return;
    }
    if (this.playMode !== 'creative' && !canAffordRecipe(this.pouch, recipe, this.inventory.slots)) {
      this.pushFeed(`Missing materials for ${recipe.name}.`);
      return;
    }
    if (this.playMode !== 'creative' && !deductRecipeCost(this.pouch, recipe, this.inventory.slots)) {
      this.pushFeed(`Missing materials for ${recipe.name}.`);
      return;
    }

    const out = recipe.output;
    if (out.kind === 'resource') {
      this.pouch[out.resource] = (this.pouch[out.resource] ?? 0) + out.amount;
      this.pushFeed(`Crafted +${out.amount} ${out.resource}.`);
    } else if (out.kind === 'ammo') {
      const bonus = this.skills.crafting.level >= 3 ? 2 : 0;
      this.ammoReserves[out.ammoKey] = (this.ammoReserves[out.ammoKey] ?? 0) + out.amount + bonus;
      this.pushFeed(`Crafted +${out.amount + bonus} rounds.`);
    } else if (out.kind === 'block') {
      const ok = this.addItemOrDrop(makeBlockInventoryItem(out.blockId, out.amount));
      this.selectBuildBlock(out.blockId);
      this.pushFeed(ok ? `Crafted ${recipe.name}.` : `Crafted ${recipe.name} (dropped overflow at feet).`);
    } else if (out.kind === 'heal') {
      const gStats = computeGearStats(this.equippedGear, this.skills.endurance.level);
      const mult = (1 + this.skills.cooking.level * 0.06) * gStats.healBonusMult;
      for (const z of Object.values(this.player.bio.zones)) {
        z.hp = Math.min(100, z.hp + out.hp * 0.45 * mult);
        if (out.hp >= 24) z.bleeding = Math.max(0, z.bleeding - 0.5);
      }
      this.player.bio.bloodMl = Math.min(5000, this.player.bio.bloodMl + out.hp * 8);
      this.player.bio.calories = Math.min(2500, this.player.bio.calories + out.calories * mult);
      this.player.bio.hydration = Math.min(100, this.player.bio.hydration + out.hydration * mult);
      this.player.bio.coreTempC = Math.min(37.2, this.player.bio.coreTempC + out.warmthC);
      const ck = addSkillXp(this.skills, 'cooking', 24);
      if (ck.leveledUp) this.pushFeed(`${ck.skillLabel} Lv.${ck.newLevel}!`);
    } else if (out.kind === 'tool') {
      const ok = this.addItemOrDrop(makeMeleeInventoryItem(out.meleeId));
      this.pushFeed(ok ? `Crafted ${MELEE_WEAPONS[out.meleeId].name}.` : `Crafted ${MELEE_WEAPONS[out.meleeId].name} (dropped at feet).`);
    } else if (out.kind === 'weapon') {
      if (!this.ownedWeaponCodes.includes(out.weaponCode)) {
        this.ownedWeaponCodes.push(out.weaponCode);
      }
      const ok = this.addItemOrDrop(
        makeWeaponInventoryItem(out.weaponCode, FIREARM_DISPLAY_LABELS[out.weaponCode] ?? out.weaponCode),
      );
      this.pushFeed(
        ok
          ? `Crafted ${FIREARM_DISPLAY_LABELS[out.weaponCode] ?? out.weaponCode}.`
          : `Crafted ${FIREARM_DISPLAY_LABELS[out.weaponCode] ?? out.weaponCode} (dropped at feet).`,
      );
    } else if (out.kind === 'armor') {
      const gId = legacyArmorTierToGearId(out.armorTier);
      const gearDef = getGearItem(gId);
      const nextInst = makeGearInstance(gId);
      if (gearDef && nextInst) {
        const slotKey = gearDef.slot as 'head' | 'face' | 'vest' | 'jacket' | 'undersuit' | 'pants' | 'boots';
        const prev = this.equippedGear[slotKey];
        this.equippedGear[slotKey] = nextInst;
        if (prev) {
          this.handleGearOverflowItems([makeGearInventoryItem(prev.gearId, prev.durability)]);
        }
      }
      this.syncGearLoadoutEffects(`Crafted & Equipped ${ARMOR_TIERS[out.armorTier].name}`);
    } else if (out.kind === 'gear') {
      const gearDef = getGearItem(out.gearId);
      const nextInst = makeGearInstance(out.gearId);
      if (gearDef && nextInst) {
        if (gearDef.slot === 'trinket') {
          const item = makeGearInventoryItem(out.gearId);
          const freeSlot = (['trinket1', 'trinket2', 'trinket3', 'trinket4'] as const).find((ts) => !this.equippedGear[ts]);
          const dup = (['trinket1', 'trinket2', 'trinket3', 'trinket4'] as const).some(
            (ts) => this.equippedGear[ts]?.gearId === out.gearId,
          );
          if (freeSlot && !dup) {
            this.equippedGear[freeSlot] = nextInst;
            this.syncGearLoadoutEffects(`Crafted & Equipped ${gearDef.name}`);
          } else {
            const ok = this.addItemOrDrop(item);
            this.pushFeed(ok ? `Crafted ${gearDef.name} (stored in backpack).` : `Crafted ${gearDef.name} (dropped at feet).`);
          }
        } else {
          const slotKey = gearDef.slot as 'head' | 'face' | 'vest' | 'jacket' | 'undersuit' | 'pants' | 'boots' | 'backpack' | 'watch';
          const prev = this.equippedGear[slotKey];
          this.equippedGear[slotKey] = nextInst;
          if (prev) {
            this.handleGearOverflowItems([makeGearInventoryItem(prev.gearId, prev.durability)]);
          }
          this.syncGearLoadoutEffects(`Crafted & Equipped ${gearDef.name}`);
        }
      }
    } else if (out.kind === 'backpack') {
      const gId = legacyBackpackTierToGearId(out.backpackTier);
      if (gId) {
        const nextInst = makeGearInstance(gId);
        if (nextInst) {
          const prev = this.equippedGear.backpack;
          this.equippedGear.backpack = nextInst;
          if (prev) {
            this.handleGearOverflowItems([makeGearInventoryItem(prev.gearId, prev.durability)]);
          }
        }
      }
      this.syncGearLoadoutEffects(`Crafted & Equipped ${BACKPACK_TIERS[out.backpackTier].name}`);
    } else if (out.kind === 'light') {
      grantOwnedLight(this.equipables, out.lightId);
      this.equipables.lightOn = true;
      this.pushBanner(`Crafted ${HANDHELD_LIGHTS[out.lightId].name} [L]`);
    } else if (out.kind === 'attachment') {
      const attItem = makeAttachmentInventoryItem(out.attachmentId);
      if (attItem) {
        const ok = this.addItemOrDrop(attItem);
        this.pushFeed(ok ? `Crafted ${attItem.name} — press [V] on a compatible gun to mount.` : `Crafted ${attItem.name} (dropped at feet).`);
      }
    } else if (out.kind === 'cookware') {
      const cwItem = makeCookwareInventoryItem(out.cookwareId);
      const ok = this.addItemOrDrop(cwItem);
      this.pushFeed(ok ? `Crafted ${cwItem.name}.` : `Crafted ${cwItem.name} (dropped at feet).`);
    } else if (out.kind === 'medical_item') {
      const ok = this.addItemOrDrop(makeMedicalInventoryItem(out.effectKind, out.amount));
      this.pushFeed(ok ? `Crafted ${recipe.name}.` : `Crafted ${recipe.name} (dropped at feet).`);
    }

    const craftStats = computeGearStats(this.equippedGear, this.skills.endurance.level);
    const xpMult = recipe.station === 'campfire' || recipe.station === 'cooking' ? craftStats.fireCraftSpeedMult : 1.0;
    const cr = addSkillXp(this.skills, 'crafting', Math.round(22 * xpMult));
    if (cr.leveledUp) this.pushFeed(`${cr.skillLabel} Lv.${cr.newLevel}!`);
    this.audio.playQuestChime();
    this.rebuildHotbarWheel();
    this.emitHud();
  }

  /**
   * Creative-mode singleplayer Item Search grant for any Base 2K Catalog item.
   * Strictly disabled in Survival mode and Multiplayer sessions.
   */
  grantCatalogItem(catalogItemId: number): void {
    if (this.playMode !== 'creative' || this.mpClient?.getStatus() === 'connected') return;
    const item = MASTER_CATALOG[catalogItemId];
    if (!item) return;

    const blockId = item.id + 1;
    if (item.voxelBlock && getBlockTrait(blockId)) {
      const slot = makeBlockInventoryItem(blockId, 64);
      const leftover = addItemToGrid(this.inventory.slots, slot);
      this.selectBuildBlock(blockId);
      this.pushFeed(leftover === 0 ? `Added ${item.name} (×64)` : `Selected ${item.name} (backpack full)`);
      this.rebuildHotbarWheel();
      this.emitHud();
      return;
    }

    if (item.code in FIREARM_DISPLAY_LABELS || Boolean(item.firearm)) {
      this.ensureWeaponRuntimeState(item.code, item.name);
      if (!this.ownedWeaponCodes.includes(item.code)) {
        this.ownedWeaponCodes.push(item.code);
      }
      const dispName = FIREARM_DISPLAY_LABELS[item.code] ?? item.name;
      const leftover = addItemToGrid(
        this.inventory.slots,
        makeWeaponInventoryItem(item.code, dispName),
      );
      this.pushFeed(leftover === 0 ? `Equipped ${dispName}` : `Equipped ${dispName} to hotbar`);
      this.rebuildHotbarWheel();
      this.equipHotbarWeaponByCode(item.code);
      this.emitHud();
      return;
    }

    if (item.code in MELEE_WEAPONS) {
      const leftover = addItemToGrid(this.inventory.slots, makeMeleeInventoryItem(item.code as MeleeWeaponId));
      this.pushFeed(leftover === 0 ? `Added ${item.name}` : 'Backpack full — drop an item first.');
      this.rebuildHotbarWheel();
      this.emitHud();
      return;
    }

    if (getGearItem(item.code)) {
      const leftover = addItemToGrid(this.inventory.slots, makeGearInventoryItem(item.code));
      this.pushFeed(leftover === 0 ? `Added ${item.name}` : 'Backpack full — drop an item first.');
      this.rebuildHotbarWheel();
      this.emitHud();
      return;
    }

    const catMap: Record<string, InventorySlotItem['category']> = {
      natural_blocks: 'block',
      architectural_blocks: 'block',
      weapons_ammo: 'ammo',
      clothing_armor: 'equipable',
      raw_materials: 'material',
      tools_utilities: 'material',
      food_water: 'food',
      vehicle_parts: 'material',
      medical_supplies: 'medical',
      workstations_furniture: 'material',
    };
    const isStackable =
      item.category === 'raw_materials' ||
      item.category === 'weapons_ammo' ||
      item.category === 'food_water' ||
      item.category === 'medical_supplies';
    const slotItem: InventorySlotItem = {
      id: `cat_${item.id}_${Date.now().toString(36)}`,
      code: item.code,
      name: item.name,
      category: catMap[item.category] ?? 'material',
      quantity: isStackable ? 8 : 1,
      maxStack: isStackable ? 64 : 1,
      iconColor: '#8d7858',
      iconGlyph:
        item.category === 'medical_supplies'
          ? 'MED'
          : item.category === 'food_water'
            ? 'FOD'
            : item.category === 'weapons_ammo'
              ? 'AMO'
              : 'ITM',
      summary: item.summary || `${item.category.replace(/_/g, ' ')} (${item.massKg} kg)`,
      weightKg: item.massKg,
    };
    if (item.category === 'food_water') {
      slotItem.effectKind = item.name.toLowerCase().includes('water') ? 'water_bottle' : 'ration';
    } else if (item.category === 'medical_supplies') {
      const nl = item.name.toLowerCase();
      slotItem.effectKind = nl.includes('splint')
        ? 'splint'
        : nl.includes('pain')
          ? 'painkillers'
          : nl.includes('ki') || nl.includes('iodide')
            ? 'ki_tablet'
            : 'bandage';
    } else if (item.category === 'weapons_ammo') {
      const nl = item.name.toLowerCase();
      slotItem.ammoKey = nl.includes('12ga') || nl.includes('shell')
        ? 'shotgun12ga'
        : nl.includes('9mm') || nl.includes('357')
          ? 'pistol9mm'
          : nl.includes('22')
            ? 'rimfire22'
            : nl.includes('arrow')
              ? 'arrows'
              : nl.includes('300') || nl.includes('556')
                ? 'carbine300blk'
                : 'rifle3006';
    }
    const leftover = addItemToGrid(this.inventory.slots, slotItem);
    this.pushFeed(
      leftover === 0
        ? `Added ${item.name}${slotItem.quantity > 1 ? ` (×${slotItem.quantity})` : ''}`
        : 'Backpack full — drop an item first.',
    );
    this.rebuildHotbarWheel();
    this.emitHud();
  }

  /**
   * Creative-mode singleplayer Item Search grant for any Iron & Ashfall expansion item or block.
   * Strictly disabled in Survival mode and Multiplayer sessions.
   */
  grantExpansionItem(expansionId: string, quantity = 1): void {
    if (this.playMode !== 'creative' || this.mpClient?.getStatus() === 'connected') return;
    const item = makeExpansionInventoryItem(expansionId, quantity);
    if (!item) return;
    if (item.category === 'weapon' && item.weaponCode) {
      this.ensureWeaponRuntimeState(item.weaponCode, item.name);
      const alreadyOwned =
        this.ownedWeaponCodes.includes(item.weaponCode) &&
        this.inventory.slots.some((s) => s && s.weaponCode === item.weaponCode);
      if (alreadyOwned) {
        this.rebuildHotbarWheel();
        this.equipHotbarWeaponByCode(item.weaponCode);
        this.pushFeed(`Equipped ${item.name}`);
        this.emitHud();
        return;
      }
      const leftoverW = addItemToGrid(this.inventory.slots, item);
      if (leftoverW === 0) {
        if (!this.ownedWeaponCodes.includes(item.weaponCode)) this.ownedWeaponCodes.push(item.weaponCode);
        this.pushFeed(`Added ${item.name}`);
        this.rebuildHotbarWheel();
        this.equipHotbarWeaponByCode(item.weaponCode);
      } else {
        this.pushFeed(`Backpack full — remove an item before adding ${item.name}.`);
      }
      this.emitHud();
      return;
    }
    const leftover = addItemToGrid(this.inventory.slots, item);
    if (item.category === 'block' && item.blockId !== undefined) {
      this.selectBuildBlock(item.blockId);
    }
    this.pushFeed(
      leftover === 0
        ? `Added ${item.name}${item.quantity > 1 ? ` (×${item.quantity})` : ''}`
        : item.category === 'block'
          ? `Selected ${item.name} (backpack full)`
          : item.category === 'weapon' && item.weaponCode
            ? `Equipped ${item.name} to hotbar`
            : 'Backpack full — drop an item first.',
    );
    this.rebuildHotbarWheel();
    if (item.category === 'weapon' && item.weaponCode) {
      this.equipHotbarWeaponByCode(item.weaponCode);
    }
    this.emitHud();
  }

  private ensureWeaponRuntimeState(weaponCode: string, fallbackName?: string): void {
    if (this.weaponsByCode[weaponCode]) return;
    const cat = getCatalogItemByCode(weaponCode);
    const f = cat?.firearm;
    if (!f) return;
    this.weaponAttachments[weaponCode] ??= createDefaultWeaponAttachments(weaponCode);
    const eff = computeEffectiveFirearmStats(weaponCode, f, this.weaponAttachments[weaponCode]);
    const ammoKey = getWeaponAmmoKey(weaponCode);
    this.weaponsByCode[weaponCode] = {
      code: weaponCode,
      name: FIREARM_DISPLAY_LABELS[weaponCode] ?? cat?.name ?? fallbackName ?? weaponCode,
      caliber: f.caliber,
      ammoInMag: this.playMode === 'creative' ? eff.magCapacity : Math.min(2, eff.magCapacity),
      magCapacity: eff.magCapacity,
      chambered: true,
      reserveAmmo: this.ammoReserves[ammoKey] ?? 0,
      jammed: false,
      fouling: 0,
      fireCooldown: 0,
      reloadTimer: 0,
      suppressed: eff.suppressed,
      subsonic: f.subsonic,
    };
  }

  private equipHotbarWeaponByCode(weaponCode: string): void {
    const idx = this.hotbarWheel.findIndex((h) => h.kind === 'weapon' && h.weaponCode === weaponCode);
    if (idx >= 0) {
      this.selectHotbarIndex(idx);
    }
  }

  /**
   * Creative-mode direct grant for any base game item (weapon, melee, gear, attachment, cookware, light, block, med, food, ammo).
   */
  grantCreativeDirectItem(payload:
    | { kind: 'block'; blockId: number; qty?: number }
    | { kind: 'weapon'; weaponCode: string; label?: string }
    | { kind: 'melee'; meleeId: MeleeWeaponId }
    | { kind: 'gear'; gearId: string }
    | { kind: 'attachment'; attachmentId: string }
    | { kind: 'cookware'; cookwareId: CookwareId }
    | { kind: 'light'; lightId: keyof typeof HANDHELD_LIGHTS }
    | { kind: 'ammo'; ammoKey: NonNullable<InventorySlotItem['ammoKey']>; qty?: number }
    | { kind: 'medical'; effectKind: NonNullable<InventorySlotItem['effectKind']>; qty?: number }
    | { kind: 'bedroll' }
  ): void {
    if (this.playMode !== 'creative' || this.mpClient?.getStatus() === 'connected') return;
    let slot: InventorySlotItem | null = null;
    if (payload.kind === 'block') {
      slot = makeBlockInventoryItem(payload.blockId, payload.qty ?? 64);
      this.selectBuildBlock(payload.blockId);
    } else if (payload.kind === 'weapon') {
      const wLabel = payload.label ?? FIREARM_DISPLAY_LABELS[payload.weaponCode] ?? payload.weaponCode;
      this.ensureWeaponRuntimeState(payload.weaponCode, wLabel);
      const alreadyOwned =
        this.ownedWeaponCodes.includes(payload.weaponCode) &&
        this.inventory.slots.some((s) => s && s.weaponCode === payload.weaponCode);
      if (alreadyOwned) {
        this.rebuildHotbarWheel();
        this.equipHotbarWeaponByCode(payload.weaponCode);
        this.pushFeed(`Equipped ${wLabel}`);
        this.emitHud();
        return;
      }
      slot = makeWeaponInventoryItem(payload.weaponCode, wLabel);
      const leftoverW = addItemToGrid(this.inventory.slots, slot);
      if (leftoverW === 0) {
        if (!this.ownedWeaponCodes.includes(payload.weaponCode)) this.ownedWeaponCodes.push(payload.weaponCode);
        this.pushFeed(`Added ${slot.name}`);
        this.rebuildHotbarWheel();
        this.equipHotbarWeaponByCode(payload.weaponCode);
      } else {
        this.pushFeed(`Backpack full — remove an item before adding ${slot.name}.`);
      }
      this.emitHud();
      return;
    } else if (payload.kind === 'melee') {
      slot = makeMeleeInventoryItem(payload.meleeId);
    } else if (payload.kind === 'gear') {
      slot = makeGearInventoryItem(payload.gearId);
    } else if (payload.kind === 'attachment') {
      slot = makeAttachmentInventoryItem(payload.attachmentId);
    } else if (payload.kind === 'cookware') {
      slot = makeCookwareInventoryItem(payload.cookwareId);
    } else if (payload.kind === 'light') {
      grantOwnedLight(this.equipables, payload.lightId);
      this.equipables.activeLight = payload.lightId;
      this.equipables.lightOn = true;
      slot = makeEquipableInventoryItem(
        'light',
        payload.lightId,
        HANDHELD_LIGHTS[payload.lightId].name,
        `Handheld light — press [L] to toggle (warmth +${HANDHELD_LIGHTS[payload.lightId].warmthC.toFixed(1)}°C).`,
      );
    } else if (payload.kind === 'ammo') {
      slot = makeAmmoInventoryItem(payload.ammoKey, payload.qty ?? 60);
    } else if (payload.kind === 'medical') {
      slot = makeMedicalInventoryItem(payload.effectKind as Parameters<typeof makeMedicalInventoryItem>[0], payload.qty ?? 4);
    } else if (payload.kind === 'bedroll') {
      slot = makeBedrollInventoryItem();
    }
    if (!slot) return;
    const leftover = addItemToGrid(this.inventory.slots, slot);
    this.pushFeed(
      leftover === 0
        ? `Added ${slot.name}${slot.quantity > 1 ? ` (×${slot.quantity})` : ''}`
        : payload.kind === 'block'
          ? `Selected ${slot.name} (backpack full)`
          : 'Backpack full — drop an item first.',
    );
    this.rebuildHotbarWheel();
    this.emitHud();
  }

  /**
   * Creative-mode 3D model spawner (props, vehicles, furniture, workbenches, bicycles) right in front of the player.
   */
  spawnCreativeModel(
    modelGroup: 'prop' | 'furniture' | 'workbench' | 'vehicle',
    modelKind: string,
    label: string,
  ): void {
    if (this.playMode !== 'creative' || this.mpClient?.getStatus() === 'connected') return;
    const dist = modelGroup === 'prop' ? (modelKind === 'crashed_plane' ? 9.5 : 5.2) : 2.6;
    const px = this.player.x - Math.sin(this.player.yaw) * dist;
    const pz = this.player.z - Math.cos(this.player.yaw) * dist;
    const floorY = this.world.getSupportFloorY(px, this.player.y + 1.5, pz, 0.35, 5.0);
    const placeY = floorY ?? this.player.y;
    const uid = `cr_${modelKind}_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;

    if (modelGroup === 'vehicle') {
      const existingIdx = this.inventory.slots.findIndex((s) => s?.vehicleKind === modelKind);
      if (existingIdx < 0) {
        addItemToGrid(this.inventory.slots, {
          id: `veh_${modelKind}_${Date.now().toString(36)}`,
          code: `vehicle_${modelKind}`,
          name: label,
          category: 'material',
          quantity: 1,
          maxStack: 1,
          iconColor: '#c98a4a',
          iconGlyph: 'VEH',
          summary: `Right-click to place ${label}. Left-click in Creative to break.`,
          vehicleKind: modelKind,
        });
      }
      this.rebuildHotbarWheel();
      const vIdx = this.hotbarWheel.findIndex((h) => h.kind === 'vehicle' && h.vehicleKind === modelKind);
      if (vIdx >= 0) {
        this.activeHotbarIndex = vIdx;
        this.applyActiveHotbarToViewmodel();
      }
      this.pushBanner(`${label} equipped — Right-click to place`);
      this.emitHud();
      return;
    }

    if (modelGroup === 'prop') {
      this.props.push({
        id: uid,
        kind: modelKind as WorldPropPlacement['kind'],
        x: px,
        y: placeY,
        z: pz,
        yaw: this.player.yaw + Math.PI * 0.5,
        label,
      });
      this.propsRenderer.sync(this.props, this.isSubchunkReadyForProps);
      this.syncExtraColliders();
      this.pushBanner(`Spawned ${label}`);
      this.emitHud();
      return;
    }

    if (modelGroup === 'workbench') {
      const blockId =
        modelKind === 'smithing'
          ? BLOCK_IDS.SMITHING_FORGE
          : modelKind === 'reloading'
            ? BLOCK_IDS.RELOADING_BENCH
            : modelKind === 'cooking'
              ? BLOCK_IDS.COOKING_HERBAL_BENCH
              : BLOCK_IDS.CARPENTRY_BENCH;
      const vx = Math.floor(px / 0.5);
      const vy = Math.floor((placeY + 0.05) / 0.5);
      const vz = Math.floor(pz / 0.5);
      this.world.setBlock(vx, vy, vz, blockId, true);
      this.pushBanner(`Placed ${label}`);
      this.emitHud();
      return;
    }

    if (modelGroup === 'furniture') {
      const searchable = modelKind !== 'bed' && modelKind !== 'bedroll' && modelKind !== 'couch' && modelKind !== 'coffee_table';
      this.containers.push({
        id: uid,
        kind: modelKind as ContainerKind,
        label,
        x: px,
        y: placeY,
        z: pz,
        yaw: this.player.yaw,
        lootTier: modelKind === 'ambulance_med' ? 'medical' : modelKind === 'gun_case' ? 'gunshop' : modelKind === 'vault_locker' ? 'vault' : 'civilian',
        searchable,
        opened: false,
        slots: null,
      });
      this.furnitureRenderer.sync(this.containers, this.isSubchunkReadyForProps);
      this.syncExtraColliders();
      this.pushBanner(`Spawned ${label}`);
      this.emitHud();
    }
  }

  private checkQuestInventoryProgress(): void {
    const hasMedcase = this.inventory.slots.some(
      (s) => s?.code === 'quest_carol_medcase' || s?.code === 'qst_ambulance_medcase',
    );
    for (const q of this.quests) {
      if (q.status === 'completed') continue;
      if (q.kind === 'gather_hemp_yarrow') {
        q.currentCount = Math.min(q.targetCount, Math.min(2, this.pouch.hemp >= 4 ? 2 : Math.floor(this.pouch.hemp / 2)) + Math.min(2, this.pouch.yarrowHerbs));
      } else if (q.kind === 'ambulance_medcase') {
        q.currentCount = hasMedcase ? 1 : 0;
      } else if (q.kind === 'bring_venison') {
        q.currentCount = Math.min(q.targetCount, this.pouch.rawVenison);
      }
    }
  }

  acceptNpcQuest(questId: string): void {
    const q = this.quests.find((x) => x.id === questId);
    if (!q || q.status !== 'available') return;
    q.status = 'active';
    this.checkQuestInventoryProgress();
    this.audio.playQuestChime();
    this.pushFeed(`Quest Accepted: ${q.title}`);
    if (this.activeNpcDialogue) {
      this.activeNpcDialogue = {
        ...this.activeNpcDialogue,
        quests: this.quests.filter((x) => this.activeNpcDialogue && x.giverNpcId === this.activeNpcDialogue.npcId),
      };
    }
    this.emitHud();
  }

  completeNpcQuest(questId: string): void {
    const q = this.quests.find((x) => x.id === questId);
    if (!q || q.status !== 'active' || q.currentCount < q.targetCount) return;

    if (q.kind === 'gather_hemp_yarrow') {
      this.pouch.hemp = Math.max(0, this.pouch.hemp - 4);
      this.pouch.yarrowHerbs = Math.max(0, this.pouch.yarrowHerbs - 2);
      if (!this.equippedGear.watch) {
        this.equippedGear.watch = makeGearInstance('field_wristwatch');
      }
      if (BACKPACK_TIERS[this.equipables.backpackTier].slots < 18) {
        const prevPack = this.equippedGear.backpack;
        this.equippedGear.backpack = makeGearInstance('daypack');
        if (prevPack) {
          this.handleGearOverflowItems([makeGearInventoryItem(prevPack.gearId, prevPack.durability)]);
        }
      }
      this.syncGearLoadoutEffects();
      addSkillXp(this.skills, 'crafting', 120);
      this.pushBanner('Quest Complete: Trail Daypack & Wristwatch!');
    } else if (q.kind === 'ambulance_medcase') {
      if (!removeItemCodeFromGrid(this.inventory.slots, 'quest_carol_medcase', 1)) {
        removeItemCodeFromGrid(this.inventory.slots, 'qst_ambulance_medcase', 1);
      }
      this.addItemOrDrop(makeMedicalInventoryItem('cbd_oil', 3));
      this.addItemOrDrop(makeMedicalInventoryItem('painkillers', 3));
      this.addItemOrDrop(makeMedicalInventoryItem('ki_tablet', 2));
      addSkillXp(this.skills, 'endurance', 140);
      this.pushBanner('Quest Complete: Trauma Supplies Granted!');
    } else if (q.kind === 'clear_raiders') {
      if (!this.ownedWeaponCodes.includes('wpn_3030_lever')) {
        this.ownedWeaponCodes.push('wpn_3030_lever');
      }
      this.addItemOrDrop(makeWeaponInventoryItem('wpn_3030_lever', FIREARM_DISPLAY_LABELS.wpn_3030_lever));
      this.ammoReserves.rifle3006 += 24;
      addSkillXp(this.skills, 'zombies', 160);
      this.pushBanner('Quest Complete: Saddleline .30-30 Lever Rifle!');
    } else if (q.kind === 'bring_venison') {
      this.pouch.rawVenison = Math.max(0, this.pouch.rawVenison - 3);
      if (!this.ownedWeaponCodes.includes('wpn_hunting_bow')) {
        this.ownedWeaponCodes.push('wpn_hunting_bow');
      }
      this.addItemOrDrop(makeWeaponInventoryItem('wpn_hunting_bow', FIREARM_DISPLAY_LABELS.wpn_hunting_bow));
      this.ammoReserves.arrows += 16;
      addSkillXp(this.skills, 'hunting', 150);
      this.pushBanner('Quest Complete: Compound Hunting Bow!');
    }

    q.status = 'completed';
    const persXp = addSkillXp(this.skills, 'persuasion', 22);
    if (persXp.leveledUp) this.pushFeed(`${persXp.skillLabel} Lv.${persXp.newLevel}!`);
    this.townReputation = Math.min(100, this.townReputation + 25);
    this.pushFeed(`Town Reputation +25 (${this.townReputation} — ${getReputationTier(this.townReputation).label})`);
    this.audio.playQuestChime();
    this.rebuildHotbarWheel();
    if (this.activeNpcDialogue) {
      const repInfo = getReputationTier(this.townReputation);
      this.activeNpcDialogue = {
        ...this.activeNpcDialogue,
        quests: this.quests.filter((x) => this.activeNpcDialogue && x.giverNpcId === this.activeNpcDialogue.npcId),
        townReputation: this.townReputation,
        repTierLabel: repInfo.label,
        repDiscountPct: repInfo.discountPct,
        repTierColor: repInfo.color,
        shopOffers: getShopOffersForNpc(
          this.activeNpcDialogue.npcId,
          this.townReputation,
          this.pouch as unknown as Record<string, number | undefined>,
          this.skills.charisma.level,
          this.skills.persuasion.level,
        ),
      };
    }
    this.emitHud();
  }

  purchaseShopOffer(offerId: string): void {
    const offer = findShopOfferById(offerId) ?? SHOP_OFFERS.find((o) => o.id === offerId);
    if (!offer) return;
    if (this.townReputation < offer.minRep) {
      this.pushFeed(`Need Rep ${offer.minRep} to barter for ${offer.label}.`);
      return;
    }
    if (offer.unique && offer.rewardKind === 'weapon' && this.ownedWeaponCodes.includes(offer.rewardCode)) {
      this.pushFeed(`You already own ${offer.label}.`);
      return;
    }
    const chLv = this.skills.charisma.level;
    const peLv = this.skills.persuasion.level;
    const pouchRec = this.pouch as unknown as Record<string, number>;
    for (const c of offer.baseCosts) {
      const req = getEffectiveCost(c.amount, this.townReputation, chLv, peLv);
      if ((pouchRec[c.key] ?? 0) < req) {
        this.pushFeed(`Not enough ${c.key} for ${offer.label}.`);
        return;
      }
    }
    for (const c of offer.baseCosts) {
      const req = getEffectiveCost(c.amount, this.townReputation, chLv, peLv);
      pouchRec[c.key] = Math.max(0, (pouchRec[c.key] ?? 0) - req);
    }

    if (offer.rewardKind === 'medical' && offer.medKind) {
      this.addItemOrDrop(makeMedicalInventoryItem(offer.medKind, offer.rewardQty));
    } else if (offer.rewardKind === 'ammo' && offer.ammoKind) {
      this.ammoReserves[offer.ammoKind] = (this.ammoReserves[offer.ammoKind] ?? 0) + offer.rewardQty;
    } else if (offer.rewardKind === 'weapon') {
      if (offer.rewardCode === 'wpn_machete') {
        this.addItemOrDrop(makeMeleeInventoryItem('machete'));
      } else {
        this.ensureWeaponRuntimeState(offer.rewardCode, offer.label);
        if (!this.ownedWeaponCodes.includes(offer.rewardCode)) {
          this.ownedWeaponCodes.push(offer.rewardCode);
        }
        const label = FIREARM_DISPLAY_LABELS[offer.rewardCode] ?? offer.label;
        this.addItemOrDrop(makeWeaponInventoryItem(offer.rewardCode, label));
      }
    } else if (offer.rewardKind === 'gear') {
      this.addItemOrDrop(makeGearInventoryItem(offer.rewardCode, 100));
    } else if (offer.rewardKind === 'resource' && offer.resourceKind) {
      pouchRec[offer.resourceKind] = (pouchRec[offer.resourceKind] ?? 0) + offer.rewardQty;
    }

    this.townReputation = Math.min(100, this.townReputation + 4);
    const chUp = addSkillXp(this.skills, 'charisma', 18);
    if (chUp.leveledUp) this.pushFeed(`${chUp.skillLabel} Lv.${chUp.newLevel}!`);
    const peUp = addSkillXp(this.skills, 'persuasion', 12);
    if (peUp.leveledUp) this.pushFeed(`${peUp.skillLabel} Lv.${peUp.newLevel}!`);
    this.audio.playGatherChime();
    this.pushBanner(`Traded: ${offer.label} (+4 Rep)`);
    this.rebuildHotbarWheel();
    if (this.activeNpcDialogue) {
      const repInfo = getReputationTier(this.townReputation);
      this.activeNpcDialogue = {
        ...this.activeNpcDialogue,
        townReputation: this.townReputation,
        repTierLabel: repInfo.label,
        repDiscountPct: repInfo.discountPct,
        repTierColor: repInfo.color,
        shopOffers: getShopOffersForNpc(
          this.activeNpcDialogue.npcId,
          this.townReputation,
          this.pouch as unknown as Record<string, number | undefined>,
          this.skills.charisma.level,
          this.skills.persuasion.level,
        ),
      };
    }
    this.emitHud();
  }

  private spotStructureInSight(): void {
    this.camera.getWorldDirection(_fwd);
    _fwd.normalize();
    const camDir = _fwd;
    let bestIdx = -1;
    let bestDot = 0.962; // ~15.8° spotting cone when aiming toward distant structures
    let bestDist = Infinity;
    this.genWorld.pois.forEach((p, idx) => {
      const pid = `poi_${idx}`;
      if (this.discoveredPoiIds.has(pid) || this.taggedPoiIds.has(pid)) return;
      const dx = p.x - this.player.x;
      const dz = p.z - this.player.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 16 || dist > 380) return;
      const toX = dx / dist;
      const toZ = dz / dist;
      const dotXZ = toX * camDir.x + toZ * camDir.z;
      if (dotXZ > bestDot && dist < bestDist) {
        bestDot = dotXZ;
        bestIdx = idx;
        bestDist = dist;
      }
    });
    if (bestIdx >= 0) {
      const pid = `poi_${bestIdx}`;
      this.taggedPoiIds.add(pid);
      this.audio.playQuestChime();
      this.pushBanner(`Uncharted Site Tagged (${Math.round(bestDist)}m) — check PDA [M]`);
      this.emitHud();
    } else {
      this.pushFeed('No untagged structure in crosshair.');
    }
  }

  setWaypoint(x: number, z: number, label: string): void {
    this.waypoint = { x, z, label };
    this.pushFeed(`Waypoint set: ${label}`);
    this.emitHud();
  }

  clearWaypoint(): void {
    this.waypoint = null;
    this.emitHud();
  }

  fastTravelToPoi(poiId: string): void {
    const idx = parseInt(poiId.replace('poi_', ''), 10);
    const poi = Number.isFinite(idx) ? this.genWorld.pois[idx] : undefined;
    if (!poi || !this.discoveredPoiIds.has(poiId)) return;

    const tx = poi.x + 2;
    const tz = poi.z + 2;
    this.world.ensureColumn(Math.floor(tx / 8), Math.floor(tz / 8));
    const ty = this.world.getGroundHeightAt(tx, tz) + 0.1;
    this.player.x = tx;
    this.player.y = ty;
    this.player.z = tz;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;
    this.updateDiscoveryAroundPlayer();
    this.pushBanner(`Fast-Traveled to ${poi.name}`);
    this.resumeFromModal();
  }

  // =========================================================================
  // Toggles, Weather, Actions
  // =========================================================================

  private isFreeCamAllowed(): boolean {
    return this.playMode === 'creative' && this.mpClient?.getStatus() !== 'connected';
  }

  cycleCameraMode(): void {
    this.collidesWithLootPrompt = null;
    const allowFree = this.isFreeCamAllowed();
    if (this.cameraMode === 'first') {
      this.cameraMode = 'third';
      this.freeCamInitialized = false;
      this.pushFeed('Camera: 3rd-Person Shoulder [F5]');
    } else if (this.cameraMode === 'third' && allowFree) {
      this.cameraMode = 'free';
      this.freeCamYaw = this.player.yaw;
      this.freeCamPitch = Math.max(-0.85, Math.min(0.85, this.player.pitch));
      const bX = Math.sin(this.player.yaw);
      const bZ = Math.cos(this.player.yaw);
      this.freeCamPos.set(
        this.player.x + bX * 3.0,
        this.player.y + this.player.eyeHeight + 0.65,
        this.player.z + bZ * 3.0,
      );
      this.freeCamInitialized = true;
      this.pushFeed('Camera: Freecam [F5] — WASD + Space/Shift to fly');
    } else {
      this.cameraMode = 'first';
      this.freeCamInitialized = false;
      this.pushFeed('Camera: First-Person [F5]');
    }
    this.emitHud();
  }

  isNvgEquipped(): boolean {
    return (
      this.equippedGear.face?.gearId === 'nvg_goggles' ||
      this.equippedGear.head?.gearId === 'nvg_goggles'
    );
  }

  getAmbientLux(): number {
    const h = ((this.climate.timeOfDayHours % 24) + 24) % 24;
    const raw = 0.5 - 0.5 * Math.cos((h / 24) * Math.PI * 2);
    const dayLux = Math.max(0.04, Math.min(1.0, Math.pow(raw, 0.72) * 1.05));
    return this.inCave ? Math.min(dayLux, 0.14) : dayLux;
  }

  toggleNvg(): void {
    if (!this.isNvgEquipped()) {
      this.nvgOn = false;
      this.pushFeed('Equip PVS-31 Night Vision Goggles in Face slot first.');
      this.emitHud();
      return;
    }
    this.nvgOn = !this.nvgOn;
    this.localPlayerRig.setNvgActive(this.nvgOn);
    this.audio.playWeaponCycle('bolt');
    this.pushBanner(this.nvgOn ? 'PVS-31 NVG ENGAGED [N]' : 'PVS-31 NVG STOWED [N]');
    this.emitHud();
  }

  toggleLight(): void {
    const activeWpn = this.getActiveWeaponState();
    const eff = activeWpn ? this.getEffectiveFirearmStats(activeWpn.code) : null;
    if (eff?.hasFlashlight && this.equipables.ownedLights.length === 0) {
      this.toggleWeaponLight();
      return;
    }
    if (this.equipables.ownedLights.length === 0) {
      if (this.playMode === 'creative') {
        grantOwnedLight(this.equipables, 'flashlight');
      } else {
        this.pushFeed('Find or craft a Flashlight, Torch, or Rail Light first.');
        return;
      }
    }
    const next = cycleOwnedLight(this.equipables);
    if (eff?.hasFlashlight) {
      this.weaponLightOn = next !== 'none';
    }
    this.audio.playWeaponCycle('bolt');
    this.pushFeed(next === 'none' ? 'Light turned OFF.' : `Light active: ${HANDHELD_LIGHTS[next].name}`);
    this.emitHud();
  }

  isMuted(): boolean {
    return this.audio.muted;
  }

  toggleMute(): void {
    this.audio.setMuted(!this.audio.muted);
    this.emitHud();
  }

  setWeather(preset: WeatherPreset): void {
    applyWeatherPreset(this.climate, preset, true, true);
    const moon = getMoonPhase(this.climate.dayCount);
    const diffHpMult = this.difficulty === 'scavenger' ? 0.8 : this.difficulty === 'hardcore' ? 1.25 : 1.0;
    applyMoonPhaseHpScaling(this.infected, moon.zombieHpMult * diffHpMult);
    if (this.playMode === 'creative' && this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'admin_cmd', cmd: 'set_weather', weather: preset });
    }
    this.remeshAllDirtySubchunks(4.0);
    this.emitHud();
  }

  setTimeOfDay(hours: number): void {
    const norm = ((hours % 24) + 24) % 24;
    this.climate.timeOfDayHours = norm;
    if (this.playMode === 'creative' && this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'admin_cmd', cmd: 'set_time', hours: norm });
    }
    this.emitHud();
  }

  getAdminPlayerRoster(): Array<{ id: string; name: string; isSelf: boolean; godMode: boolean; invisible: boolean; playMode: 'survival' | 'creative'; x: number; y: number; z: number }> {
    const myId = this.mpClient?.getPlayerId() ?? 'local';
    const roster: Array<{ id: string; name: string; isSelf: boolean; godMode: boolean; invisible: boolean; playMode: 'survival' | 'creative'; x: number; y: number; z: number }> = [
      {
        id: myId,
        name: this.characterName || 'Survivor',
        isSelf: true,
        godMode: this.adminGodMode || this.playMode === 'creative',
        invisible: this.adminInvisible,
        playMode: this.playMode,
        x: this.player?.x ?? 0,
        y: this.player?.y ?? 0,
        z: this.player?.z ?? 0,
      },
    ];
    if (this.mpClient?.getStatus() === 'connected') {
      for (const rp of this.mpClient.getRemotePlayers()) {
        roster.push({
          id: rp.id,
          name: rp.name,
          isSelf: false,
          godMode: Boolean(rp.godMode),
          invisible: Boolean(rp.invisible),
          playMode: rp.playMode === 'creative' ? 'creative' : 'survival',
          x: rp.x,
          y: rp.y,
          z: rp.z,
        });
      }
    }
    return roster;
  }

  setAdminPlayMode(targetId: string, mode: 'survival' | 'creative'): void {
    const myId = this.mpClient?.getPlayerId() ?? 'local';
    const isMp = this.mpClient?.getStatus() === 'connected';
    if (isMp) {
      this.mpClient!.send({ type: 'admin_cmd', cmd: 'set_playmode', targetId, playMode: mode });
      this.pushFeed(`Requested ${mode.toUpperCase()} mode for ${targetId === myId ? 'you' : targetId}.`);
    } else if (targetId === myId || targetId === 'local') {
      this.playMode = mode;
      if (mode === 'creative') {
        applyCreativeInvincibility(this.player);
      }
      this.rebuildHotbarWheel();
      this.pushFeed(`Game mode set to ${mode.toUpperCase()}.`);
    }
    this.emitHud();
  }

  healAdminPlayer(targetId: string): void {
    const myId = this.mpClient?.getPlayerId() ?? 'local';
    if (targetId === myId || targetId === 'local') {
      applyCreativeInvincibility(this.player);
      this.pushFeed('Health, blood, food & stamina restored.');
    }
    if (this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'admin_cmd', cmd: 'heal_player', targetId });
    }
    this.emitHud();
  }

  clearAdminInventory(targetId: string): void {
    const myId = this.mpClient?.getPlayerId() ?? 'local';
    if (targetId === myId || targetId === 'local') {
      this.inventory.slots.fill(null);
      this.ownedWeaponCodes = [];
      this.equippedFoodSlotIdx = null;
      this.eatElapsedSec = 0;
      this.rebuildHotbarWheel();
      this.pushFeed('Inventory cleared.');
    }
    if (this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'admin_cmd', cmd: 'clear_inv', targetId });
    }
    this.emitHud();
  }

  private placeHeldVehicleItem(vehicleKind: string): void {
    const dist = vehicleKind === 'crashed_plane' ? 9.5 : vehicleKind === 'broken_ambulance' || vehicleKind === 'broken_pickup' || vehicleKind === 'broken_sedan' ? 4.8 : 2.9;
    const px = this.player.x - Math.sin(this.player.yaw) * dist;
    const pz = this.player.z - Math.cos(this.player.yaw) * dist;
    const floorY = this.world.getSupportFloorY(px, this.player.y + 1.8, pz, 0.35, 6.0);
    const placeY = floorY ?? this.player.y;
    const yaw = this.player.yaw + Math.PI * 0.5;
    const uid = `veh_${vehicleKind}_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;

    if (vehicleKind === 'bicycle' || vehicleKind === 'moped') {
      const bike = createBicycle(px, placeY, pz, yaw, vehicleKind);
      this.bicycles.push(bike);
      this.bicycleRenderer.sync(this.bicycles);
    } else if (vehicleKind === 'kayak') {
      const kayak = createKayak(px, placeY + 0.15, pz, yaw);
      this.kayaks.push(kayak);
      this.kayakRenderer.sync(this.kayaks, this.mountedKayakId, this.kayakShakeTimer);
    } else {
      const label = vehicleKind.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
      this.props.push({
        id: uid,
        kind: vehicleKind as WorldPropPlacement['kind'],
        x: px,
        y: placeY,
        z: pz,
        yaw,
        label,
      });
      this.propsRenderer.sync(this.props, this.isSubchunkReadyForProps);
      this.syncExtraColliders();
    }

    if (this.playMode !== 'creative') {
      const idx = this.inventory.slots.findIndex((s) => s?.vehicleKind === vehicleKind);
      if (idx >= 0) {
        const slot = this.inventory.slots[idx]!;
        if (slot.quantity > 1) {
          slot.quantity -= 1;
        } else {
          this.inventory.slots[idx] = null;
        }
        this.rebuildHotbarWheel();
      }
    }
    this.audio.playMaterialImpact('metal', 'place');
    this.pushFeed(`Placed ${vehicleKind.replace(/_/g, ' ')}.`);
    this.emitHud();
  }

  private tryBreakVehicleAtCrosshair(): boolean {
    if (this.playMode !== 'creative') return false;
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.getLeanedEyePos(_eye);
    const maxDist = 6.0;
    let bestDist = maxDist;
    let hitType: 'bike' | 'kayak' | 'prop' | null = null;
    let hitIdx = -1;
    let hitX = 0;
    let hitY = 0;
    let hitZ = 0;

    const testSphere = (x: number, y: number, z: number, radius: number): number | null => {
      const vx = x - _eye.x;
      const vy = y - _eye.y;
      const vz = z - _eye.z;
      const t = vx * _fwd.x + vy * _fwd.y + vz * _fwd.z;
      if (t < 0.2 || t > bestDist + radius) return null;
      const dx = vx - _fwd.x * t;
      const dy = vy - _fwd.y * t;
      const dz = vz - _fwd.z * t;
      if (dx * dx + dy * dy + dz * dz <= radius * radius) return Math.max(0.1, t);
      return null;
    };

    for (let i = 0; i < this.bicycles.length; i++) {
      const b = this.bicycles[i];
      if (b.id === this.mountedBikeId) continue;
      const d = testSphere(b.x, b.y + 0.72, b.z, 1.05);
      if (d !== null && d < bestDist) {
        bestDist = d; hitType = 'bike'; hitIdx = i; hitX = b.x; hitY = b.y + 0.7; hitZ = b.z;
      }
    }
    for (let i = 0; i < this.kayaks.length; i++) {
      const k = this.kayaks[i];
      if (k.id === this.mountedKayakId) continue;
      const d = testSphere(k.x, k.y + 0.35, k.z, 1.25);
      if (d !== null && d < bestDist) {
        bestDist = d; hitType = 'kayak'; hitIdx = i; hitX = k.x; hitY = k.y + 0.4; hitZ = k.z;
      }
    }
    const vehPropKinds = new Set(['broken_pickup', 'broken_sedan', 'broken_ambulance', 'moving_truck', 'couch_vehicle', 'crashed_plane']);
    for (let i = 0; i < this.props.length; i++) {
      const pr = this.props[i];
      const kindStr = pr.kind as string;
      if (!vehPropKinds.has(kindStr)) continue;
      const rad = kindStr === 'crashed_plane' ? 3.8 : kindStr === 'moving_truck' ? 2.9 : kindStr === 'couch_vehicle' ? 1.3 : 2.35;
      const d = testSphere(pr.x, pr.y + (kindStr === 'crashed_plane' ? 1.6 : 1.05), pr.z, rad);
      if (d !== null && d < bestDist) {
        bestDist = d; hitType = 'prop'; hitIdx = i; hitX = pr.x; hitY = pr.y + 1.0; hitZ = pr.z;
      }
    }

    if (!hitType || hitIdx < 0) return false;
    if (hitType === 'bike') {
      this.bicycles.splice(hitIdx, 1);
      this.bicycleRenderer.sync(this.bicycles);
    } else if (hitType === 'kayak') {
      this.kayaks.splice(hitIdx, 1);
      this.kayakRenderer.sync(this.kayaks, this.mountedKayakId, this.kayakShakeTimer);
    } else {
      this.props.splice(hitIdx, 1);
      this.propsRenderer.sync(this.props, this.isSubchunkReadyForProps);
      this.syncExtraColliders();
    }
    this.spawnParticles(hitX, hitY, hitZ, 12, 0xb8b2a6, 4.2, 0.08);
    this.audio.playMaterialImpact('metal', 'break');
    this.creativeBreakCooldown = 0.28;
    this.pushFeed('Removed vehicle.');
    this.emitHud();
    return true;
  }

  setAdminGodMode(targetId: string, enabled: boolean): void {
    const myId = this.mpClient?.getPlayerId() ?? 'local';
    if (targetId === myId || targetId === 'local') {
      this.adminGodMode = enabled;
      this.pushFeed(`God Mode ${enabled ? 'ENABLED' : 'DISABLED'}.`);
    }
    if (this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'admin_cmd', cmd: 'set_godmode', targetId, enabled });
    }
    this.emitHud();
  }

  setAdminInvisible(targetId: string, enabled: boolean): void {
    const myId = this.mpClient?.getPlayerId() ?? 'local';
    if (targetId === myId || targetId === 'local') {
      this.adminInvisible = enabled;
      this.pushFeed(`Invisibility ${enabled ? 'ENABLED' : 'DISABLED'}.`);
    }
    if (this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'admin_cmd', cmd: 'set_invisible', targetId, enabled });
    }
    this.emitHud();
  }

  teleportToPlayer(targetId: string): void {
    if (this.mpClient?.getStatus() === 'connected') {
      const rp = this.mpClient.getRemotePlayers().find((p) => p.id === targetId);
      if (rp) {
        this.player.x = rp.x + 1.2;
        this.player.y = rp.y;
        this.player.z = rp.z;
        this.player.vx = 0;
        this.player.vy = 0;
        this.player.vz = 0;
        this.mpClient.send({ type: 'admin_cmd', cmd: 'tp_to_player', targetId });
        this.pushFeed(`Teleported to ${rp.name}.`);
        this.emitHud();
      }
    }
  }

  teleportPlayerToMe(targetId: string): void {
    if (this.mpClient?.getStatus() === 'connected') {
      const rp = this.mpClient.getRemotePlayers().find((p) => p.id === targetId);
      this.mpClient.send({ type: 'admin_cmd', cmd: 'tp_player_to_me', targetId });
      this.pushFeed(`Teleported ${rp?.name ?? targetId} to you.`);
      this.emitHud();
    }
  }

  private registerGeneratedTowns(
    towns: readonly TownMetadata[] | undefined,
    diffHpMult: number,
    crashX: number,
    crashZ: number,
  ): void {
    if (!towns || towns.length === 0) return;
    for (const town of towns) {
      if (this.knownTowns.some((t) => t.id === town.id)) continue;
      this.knownTowns.push(town);
      if (!town.isAbandoned) {
        // Ensure streamed lived-in towns (including the randomized guaranteed NPC town within 1500 blocks!) get NPCs
        const tx = town.cxVx * VOXEL_SIZE;
        const tz = town.czVx * VOXEL_SIZE;
        const hasNearbyNpc = this.npcs.some((n) => !n.isWanderer && !n.isTrader && Math.hypot(n.x - tx, n.z - tz) <= 45);
        if (!this.spawnedNpcTownIds.has(town.id) && !hasNearbyNpc) {
          const spawned = spawnFrontierTownNpcs(this.world, tx, tz);
          if (spawned.length > 0) {
            this.npcs.push(...spawned);
            this.spawnedNpcTownIds.add(town.id);
            this.townInitialNpcCounts.set(`${town.name}_${Math.round(tx)}_${Math.round(tz)}`, spawned.length);
          }
        }
        continue;
      }
      if (this.spawnedAbandonedRaiderTowns.has(town.id)) continue;
      const pts = town.raiderPatrolPoints;
      if (!pts || pts.length === 0) continue;
      // Pick up to 2 patrol points safely clear of the crash site
      let spawnedAny = false;
      const count = pts.length >= 2 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const pt = pts[i];
        if (Math.hypot(pt.x - crashX, pt.z - crashZ) < 58) continue;
        const squadSize = i === 0 ? 2 : 1;
        const squad = spawnRaiderSquadAt(
          this.world,
          pt.x,
          pt.z,
          squadSize,
          diffHpMult,
          undefined,
          this.playerHasFirearm(),
        );
        this.raiders.push(...squad);
        spawnedAny = true;
      }
      if (spawnedAny) {
        this.spawnedAbandonedRaiderTowns.add(town.id);
      }
    }
  }

  private evaluateLiveTownRescues(): void {
    if (this.npcs.length === 0) return;
    const npcsByTown = new Map<string, FrontierNpc[]>();
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (!n.alive || n.isWanderer || n.isTrader || !n.townId) continue;
      let bucket = npcsByTown.get(n.townId);
      if (!bucket) {
        bucket = [];
        npcsByTown.set(n.townId, bucket);
      }
      bucket.push(n);
    }
    if (npcsByTown.size === 0) return;

    const zSnaps = this.infected
      .filter((z) => z.alive)
      .map((z) => ({
        id: String(z.id),
        alive: z.alive,
        x: z.x,
        z: z.z,
        bangingDoor: Boolean(z.bangingDoor),
      }));

    for (const [tid, bucket] of npcsByTown.entries()) {
      const npcSnaps = bucket.map((n) => {
        const doorX = n.activeDoor ? (n.activeDoor.vx + 0.5) * VOXEL_SIZE : n.x;
        const doorZ = n.activeDoor ? (n.activeDoor.vz + 0.5) * VOXEL_SIZE : n.z;
        const trappedInside =
          n.routineState === 'indoors' &&
          zSnaps.some((z) => Math.hypot(z.x - doorX, z.z - doorZ) <= 13.5);
        return {
          id: n.id,
          alive: n.alive,
          x: n.x,
          z: n.z,
          trappedInside,
          doorX,
          doorZ,
        };
      });

      const prevSiege = Boolean(this.townRescuePrevAllTrapped.get(tid));
      const res = evaluateTownRescueState(npcSnaps, zSnaps, prevSiege, 14);
      if (res.rescueCompleted) {
        this.townReputation = Math.min(100, this.townReputation + res.reputationReward);
        this.factionTownRep = clampFactionRep(this.factionTownRep + res.reputationReward * 2);
        this.townRescuePrevAllTrapped.set(tid, false);
        const matchTown = this.knownTowns.find(
          (t) =>
            bucket[0]?.townCenterX !== undefined &&
            bucket[0]?.townCenterZ !== undefined &&
            Math.hypot(t.cxVx * VOXEL_SIZE - bucket[0].townCenterX, t.czVx * VOXEL_SIZE - bucket[0].townCenterZ) <= 36,
        );
        const label = matchTown?.name ?? 'THE TOWN';
        this.pushBanner(`SAVED ${label.toUpperCase()}! +${res.reputationReward} REP`);
        this.pushFeed(
          `Town Rescue Complete! +${res.reputationReward} Reputation (${this.townReputation} — ${getReputationTier(this.townReputation).label})`,
        );
      } else {
        this.townRescuePrevAllTrapped.set(tid, res.allLivingTrapped && res.besiegingZombieIds.length > 0);
      }
    }
  }

  triggerWorldEvent(kind: 'airdrop' | 'raider_ambush' | 'distress_cache'): void {
    if (!this.player) return;
    const ang = Math.random() * Math.PI * 2;
    if (kind === 'airdrop') {
      const dist = 38 + Math.random() * 44;
      const ax = this.player.x + Math.cos(ang) * dist;
      const az = this.player.z + Math.sin(ang) * dist;
      this.world.ensureColumn(Math.floor(ax / 8), Math.floor(az / 8));
      const gy = this.world.getGroundHeightAt(ax, az);
      const { drop, ping } = createAirdropEvent(ax, az, gy, 'Supply Airdrop Inbound');
      this.airdrops.push(drop);
      this.pdaEventPings.push(ping);
      this.buildAirdropVisual(drop);
      this.audio.playPdaPing();
      this.pushBanner('PDA PING: Supply Airdrop Inbound — Check Map [M]');
      this.pushFeed(`[PDA] Supply Airdrop beacon descending ~${Math.round(dist)}m away!`);
    } else if (kind === 'distress_cache') {
      const dist = 30 + Math.random() * 38;
      const cx = this.player.x + Math.cos(ang) * dist;
      const cz = this.player.z + Math.sin(ang) * dist;
      this.world.ensureColumn(Math.floor(cx / 8), Math.floor(cz / 8));
      const gy = this.world.getGroundHeightAt(cx, cz);
      const { cache, ping } = createDistressCacheEvent(cx, cz, gy, 'Distress Beacon Cache');
      this.distressCaches.push(cache);
      this.pdaEventPings.push(ping);
      this.buildDistressCacheVisual(cache);
      this.audio.playPdaPing();
      this.pushBanner('PDA PING: Distress Flare Sighted — Check Map [M]');
      this.pushFeed(`[PDA] Faint ELT distress beacon pinging ~${Math.round(dist)}m away.`);
    } else {
      const dist = 52 + Math.random() * 26;
      const rx = this.player.x + Math.cos(ang) * dist;
      const rz = this.player.z + Math.sin(ang) * dist;
      const hasGuns = this.playerHasFirearm();
      const squad = spawnRaiderSquadAt(this.world, rx, rz, 3, 1.0, { x: this.player.x, z: this.player.z, kind: 'ambush' }, hasGuns);
      this.raiders.push(...squad);
      this.pdaEventPings.push(createAmbushPing(rx, rz, 'Raider Ambush Squad'));
      this.audio.playPdaPing();
      this.pushBanner('PDA PING: Raider Ambush Spotted — Check Map [M]');
      this.pushFeed(hasGuns ? `[PDA] Armed raider squad spotted ~${Math.round(dist)}m out!` : `[PDA] Scavenger raider squad spotted ~${Math.round(dist)}m out!`);
    }
    this.emitHud();
  }

  private ensureAirdropMaterials(): void {
    if (this.airdropCrateGeo) return;
    this.airdropCrateGeo = new THREE.BoxGeometry(1.18, 0.78, 1.08);
    this.airdropStrapGeo = new THREE.BoxGeometry(1.22, 0.11, 1.12);
    this.airdropChuteGeo = new THREE.SphereGeometry(2.35, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.48);
    this.airdropCrateMat = makeStenciledCanvasMat(64, 64, (ctx, w, h) => {
      ctx.fillStyle = '#44563a';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#242e1f';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.fillStyle = '#d4b44a';
      ctx.fillRect(10, 12, 24, 5);
      ctx.fillStyle = '#ebe4d2';
      ctx.fillRect(10, 22, 38, 3);
      ctx.fillRect(10, 28, 26, 3);
      ctx.fillStyle = '#cf5a26';
      ctx.fillRect(0, 44, w, 8);
      ctx.fillStyle = '#242e1f';
      for (let x = 0; x < w; x += 12) ctx.fillRect(x, 44, 6, 8);
    }, { roughness: 0.58, metalness: 0.28 });
    this.airdropStrapMat = makePbrMaterial({ baseHex: 0xd96626, accentHex: 0x6e2e0f, pattern: 'canvas_weave', roughness: 0.74, metalness: 0.05 });
    this.airdropChuteMat = makeStenciledCanvasMat(64, 32, (ctx, w, h) => {
      ctx.fillStyle = '#e6ded0';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 16) {
        ctx.fillStyle = (x / 16) % 2 === 0 ? '#d96626' : '#e6ded0';
        ctx.fillRect(x, 0, 8, h);
        ctx.fillStyle = '#5c5347';
        ctx.fillRect(x, 0, 1, h);
      }
      ctx.fillStyle = '#474139';
      ctx.fillRect(0, h - 3, w, 3);
    }, { roughness: 0.88, metalness: 0.02, doubleSide: true, nearest: false });
    this.airdropSteelMat = makePbrMaterial({ baseHex: 0x353c42, accentHex: 0x1a1e21, pattern: 'riveted_steel', roughness: 0.42, metalness: 0.76 });
    this.airdropWoodMat = makePbrMaterial({ baseHex: 0x86613e, accentHex: 0x4b331d, pattern: 'wood_plank', roughness: 0.88, metalness: 0.04 });
    this.airdropFlareMat = makePbrMaterial({ baseHex: 0xb02e22, accentHex: 0x4d120c, pattern: 'painted_metal', roughness: 0.45, metalness: 0.22 });
  }

  private buildAirdropVisual(drop: ActiveAirdrop): void {
    this.ensureAirdropMaterials();
    const grp = new THREE.Group();
    // Wooden slat pallet skid base
    for (const sz of [-0.46, 0, 0.46]) {
      const skid = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.09, 0.16), this.airdropWoodMat!);
      skid.position.set(0, 0.045, sz);
      skid.receiveShadow = true;
      grp.add(skid);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.40, 0.05, 1.24), this.airdropWoodMat!);
    deck.position.y = 0.115;
    deck.receiveShadow = true;
    grp.add(deck);
    // Stenciled olive steel drop crate + steel corner brackets + orange cargo straps
    const crate = new THREE.Mesh(this.airdropCrateGeo!, this.airdropCrateMat!);
    crate.position.y = 0.52;
    crate.castShadow = true;
    crate.receiveShadow = true;
    grp.add(crate);
    for (const cx of [-0.59, 0.59]) {
      for (const cz of [-0.54, 0.54]) {
        const br = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.82, 0.08), this.airdropSteelMat!);
        br.position.set(cx, 0.52, cz);
        grp.add(br);
      }
    }
    const strap = new THREE.Mesh(this.airdropStrapGeo!, this.airdropStrapMat!);
    strap.position.y = 0.52;
    grp.add(strap);
    for (const sx of [-0.34, 0.34]) {
      const vStrap = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.82, 1.12), this.airdropStrapMat!);
      vStrap.position.set(sx, 0.52, 0);
      grp.add(vStrap);
    }
    // Smoking red flare canister & blinking strobe beacon mast on top corner
    const flare = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.24, 8), this.airdropFlareMat!);
    flare.position.set(0.45, 0.94, 0.32);
    flare.rotation.z = 0.38;
    grp.add(flare);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.34, 6), this.airdropSteelMat!);
    mast.position.set(-0.42, 1.07, -0.34);
    grp.add(mast);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff6224,
      emissive: new THREE.Color(0xd9380c),
      emissiveIntensity: 0.78,
      roughness: 0.25,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 6), beaconMat);
    beacon.position.set(-0.42, 1.27, -0.34);
    grp.add(beacon);

    // Parachute canopy + 8 shroud lines anchored to crate corner D-rings
    const chuteGrp = new THREE.Group();
    const chute = new THREE.Mesh(this.airdropChuteGeo!, this.airdropChuteMat!);
    chute.position.y = 3.25;
    chute.castShadow = true;
    chuteGrp.add(chute);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x3b352e });
    const corners: Array<[number, number]> = [
      [-0.56, -0.50], [0.56, -0.50], [0.56, 0.50], [-0.56, 0.50],
      [0, -0.50], [0, 0.50], [-0.56, 0], [0.56, 0],
    ];
    const shroudPos = new Float32Array(corners.length * 2 * 3);
    for (let i = 0; i < corners.length; i++) {
      const [cx, cz] = corners[i];
      const ang = (i / corners.length) * Math.PI * 2;
      const o = i * 6;
      shroudPos[o] = cx;
      shroudPos[o + 1] = 0.90;
      shroudPos[o + 2] = cz;
      shroudPos[o + 3] = Math.cos(ang) * 2.15;
      shroudPos[o + 4] = 3.32;
      shroudPos[o + 5] = Math.sin(ang) * 2.15;
    }
    const shroudGeo = new THREE.BufferGeometry();
    shroudGeo.setAttribute('position', new THREE.BufferAttribute(shroudPos, 3));
    chuteGrp.add(new THREE.LineSegments(shroudGeo, lineMat));
    grp.add(chuteGrp);
    grp.position.set(drop.x, drop.y, drop.z);
    this.scene.add(grp);
    this.airdropMeshes.set(drop.id, { grp, chuteGrp, beaconMat });
  }

  private buildDistressCacheVisual(cache: ActiveDistressCache): void {
    this.ensureAirdropMaterials();
    const grp = new THREE.Group();
    const tarp = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.04, 0.92), this.airdropCrateMat!);
    tarp.position.y = 0.02;
    tarp.receiveShadow = true;
    grp.add(tarp);
    const pelican = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.30, 0.50), this.airdropStrapMat!);
    pelican.position.set(-0.08, 0.18, 0.04);
    pelican.castShadow = true;
    grp.add(pelican);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.79, 0.05, 0.53), this.airdropSteelMat!);
    rim.position.set(-0.08, 0.32, 0.04);
    grp.add(rim);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.022, 0.68, 6), this.airdropSteelMat!);
    mast.position.set(0.32, 0.38, -0.22);
    grp.add(mast);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xffaa30,
      emissive: new THREE.Color(0xd96810),
      emissiveIntensity: 0.72,
      roughness: 0.25,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), beaconMat);
    beacon.position.set(0.32, 0.74, -0.22);
    grp.add(beacon);
    const flare = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 8), this.airdropFlareMat!);
    flare.position.set(0.42, 0.09, 0.24);
    flare.rotation.z = 1.25;
    grp.add(flare);
    grp.position.set(cache.x, cache.y, cache.z);
    this.scene.add(grp);
    this.distressCacheMeshes.set(cache.id, { grp, beaconMat });
  }

  private disposeWorldEventVisual(grp: THREE.Group, beaconMat: THREE.MeshStandardMaterial): void {
    const sharedGeos = new Set<THREE.BufferGeometry | null>([
      this.airdropCrateGeo,
      this.airdropStrapGeo,
      this.airdropChuteGeo,
    ]);
    const disposedLineMats = new Set<THREE.Material>();
    grp.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        if (obj.geometry && !sharedGeos.has(obj.geometry)) {
          obj.geometry.dispose();
        }
      }
      if (obj instanceof THREE.Line && obj.material instanceof THREE.Material) {
        if (!disposedLineMats.has(obj.material)) {
          disposedLineMats.add(obj.material);
          obj.material.dispose();
        }
      }
    });
    beaconMat.dispose();
  }

  private spawnBulletTracer(sx: number, sy: number, sz: number, ex: number, ey: number, ez: number, colorHex = 0xffdd94): void {
    if (!this.tracerSegments) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(this.tracerPositions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(this.tracerColors, 3));
      const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false });
      const segs = new THREE.LineSegments(geo, mat);
      segs.frustumCulled = false;
      this.scene.add(segs);
      this.tracerSegments = segs;
    }
    const idx = this.tracerCursor;
    this.tracerCursor = (this.tracerCursor + 1) % 24;
    const slot = this.tracerSlots[idx];
    const r = ((colorHex >> 16) & 255) / 255;
    const g = ((colorHex >> 8) & 255) / 255;
    const b = (colorHex & 255) / 255;
    slot.active = true;
    slot.ttl = 0.055;
    slot.maxTtl = 0.055;
    slot.r = r;
    slot.g = g;
    slot.b = b;
    const base = idx * 6;
    this.tracerPositions[base + 0] = sx;
    this.tracerPositions[base + 1] = sy;
    this.tracerPositions[base + 2] = sz;
    this.tracerPositions[base + 3] = ex;
    this.tracerPositions[base + 4] = ey;
    this.tracerPositions[base + 5] = ez;
    this.tracerColors[base + 0] = r;
    this.tracerColors[base + 1] = g;
    this.tracerColors[base + 2] = b;
    this.tracerColors[base + 3] = r;
    this.tracerColors[base + 4] = g;
    this.tracerColors[base + 5] = b;
    (this.tracerSegments.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.tracerSegments.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  private ensureGoreTextures(): void {
    if (this.goreTexturesReady) return;
    this.goreTexturesReady = true;
    const mkTex = (base: string, dark: string, light: string, seed: number): THREE.CanvasTexture => {
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 16;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 16, 16);
      let s = seed >>> 0;
      const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 0xffffffff; };
      for (let i = 0; i < 64; i++) {
        ctx.fillStyle = rnd() < 0.58 ? dark : light;
        ctx.fillRect(Math.floor(rnd() * 16), Math.floor(rnd() * 16), rnd() < 0.3 ? 2 : 1, rnd() < 0.3 ? 2 : 1);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };
    this.goreFleshTex = mkTex('#761714', '#400807', '#a82c24', 9127);
    this.goreBoneTex = mkTex('#c8bea6', '#8d826c', '#e6dec9', 4419);
    this.goreGibMat.map = this.goreFleshTex;
    this.goreGibMat.needsUpdate = true;
    this.goreBoneMat.map = this.goreBoneTex;
    this.goreBoneMat.needsUpdate = true;
  }

  private spawnGoreGib(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    kind: 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg',
  ): void {
    this.ensureGoreTextures();
    // Spawn a tight, visceral burst of small textured gore chunks & bone shards instead of whole flying limbs
    const chunkCount = kind === 'head' ? 7 : 5;
    const poolKeys: Array<'head' | 'arm' | 'leg'> = ['head', 'arm', 'leg'];
    for (let c = 0; c < chunkCount; c++) {
      if (this.activeGoreGibs.length > 52) {
        const old = this.activeGoreGibs.shift();
        if (old) {
          old.mesh.visible = false;
          this.scene.remove(old.mesh);
          if (this.goreGibPool[old.kind].length < 24) this.goreGibPool[old.kind].push(old.mesh);
        }
      }
      const poolKey = poolKeys[(c + (kind === 'head' ? 0 : 1)) % poolKeys.length];
      const geo = poolKey === 'head' ? this.goreHeadGeo : poolKey === 'arm' ? this.goreArmGeo : this.goreLegGeo;
      const isBone = c === chunkCount - 1 && Math.random() < 0.7;
      const mat = isBone ? this.goreBoneMat : this.goreGibMat;
      let mesh = this.goreGibPool[poolKey].pop();
      if (mesh) {
        mesh.material = mat;
        mesh.visible = true;
      } else {
        mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = false;
      }
      const sc = isBone ? 0.8 + Math.random() * 0.45 : 0.65 + Math.random() * 0.7;
      mesh.scale.set(sc * (0.8 + Math.random() * 0.45), sc * (0.75 + Math.random() * 0.4), sc * (0.8 + Math.random() * 0.45));
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      mesh.position.set(x + (Math.random() - 0.5) * 0.18, y + (Math.random() - 0.5) * 0.12, z + (Math.random() - 0.5) * 0.18);
      this.scene.add(mesh);
      // Keep burst tight near the corpse (no 10ft flying limbs!)
      this.activeGoreGibs.push({
        mesh,
        kind: poolKey,
        vx: nx * (0.75 + Math.random() * 0.95) + (Math.random() - 0.5) * 1.45,
        vy: Math.max(0.85, Math.min(2.6, ny * 1.1 + 1.05 + Math.random() * 1.15)),
        vz: nz * (0.75 + Math.random() * 0.95) + (Math.random() - 0.5) * 1.45,
        rx: (Math.random() - 0.5) * 16,
        ry: (Math.random() - 0.5) * 16,
        ttl: 11.0 + Math.random() * 4.0,
      });
    }
    const bloodY = this.world.getGroundHeightAt(x, z);
    this.decalManager.spawnBloodDecal(
      x + (Math.random() - 0.5) * 0.35,
      bloodY,
      z + (Math.random() - 0.5) * 0.35,
      0, 1, 0,
      kind === 'head' ? 0.72 + Math.random() * 0.35 : 0.52 + Math.random() * 0.25,
    );
    this.audio.playZombieGorePop();
  }

  igniteNearbyTimberDemo(): void {
    const fwdX = -Math.sin(this.player.yaw) * Math.cos(this.player.pitch);
    const fwdY = Math.sin(this.player.pitch);
    const fwdZ = -Math.cos(this.player.yaw) * Math.cos(this.player.pitch);
    const hit = this.world.raycast(
      this.player.x,
      this.player.y + this.player.eyeHeight,
      this.player.z,
      fwdX,
      fwdY,
      fwdZ,
      5.5,
      true,
      false,
    );
    const cx = hit ? hit.vx : Math.floor((this.player.x + fwdX * 2) / VOXEL_SIZE);
    const cy = hit ? hit.vy : Math.floor((this.player.y + 0.5) / VOXEL_SIZE);
    const cz = hit ? hit.vz : Math.floor((this.player.z + fwdZ * 2) / VOXEL_SIZE);

    let burntCrops = 0;
    let ignited = 0;
    for (let dy = -2; dy <= 3; dy++) {
      for (let dz = -4; dz <= 4; dz++) {
        for (let dx = -4; dx <= 4; dx++) {
          const vx = cx + dx;
          const vy = cy + dy;
          const vz = cz + dz;
          if (!this.world.inBounds(vx, vy, vz)) continue;
          const bId = this.world.getBlock(vx, vy, vz);
          if (bId === BLOCK_IDS.CANNABIS_CROP) {
            this.world.setBlock(vx, vy, vz, BLOCK_IDS.BURNT_CROP, true);
            this.recordVoxelDelta(vx, vy, vz, BLOCK_IDS.BURNT_CROP);
            burntCrops++;
            this.spawnParticles((vx + 0.5) * VOXEL_SIZE, (vy + 0.6) * VOXEL_SIZE, (vz + 0.5) * VOXEL_SIZE, 6, 0x3b3530, 2.2, 0.08);
          } else {
            const tr = getBlockTrait(bId);
            if (tr && tr.ignitionTempK > 0 && this.propagation.igniteVoxel(this.world, vx, vy, vz)) {
              ignited++;
            }
          }
        }
      }
    }
    if (burntCrops > 0) {
      this.pushFeed(`Fire scorched ${burntCrops} hemp plants into smoldering burnt crops.`);
      this.audio.playFireCrackle();
    } else if (ignited > 0) {
      this.pushFeed(`Ignited ${ignited} flammable timber voxels.`);
      this.audio.playFireCrackle();
    }
    this.remeshAllDirtySubchunks(4.0);
  }

  private recordVoxelDelta(vx: number, vy: number, vz: number, blockId: number): void {
    const key = `${vx},${vy},${vz}`;
    if (this.voxelDeltaByKey.size !== this.voxelDeltas.length) {
      this.voxelDeltaByKey.clear();
      for (let i = 0; i < this.voxelDeltas.length; i++) {
        const d = this.voxelDeltas[i];
        this.voxelDeltaByKey.set(`${d.vx},${d.vy},${d.vz}`, d);
      }
    }
    const existing = this.voxelDeltaByKey.get(key);
    if (existing) {
      existing.blockId = blockId;
    } else {
      const entry = { vx, vy, vz, blockId };
      this.voxelDeltas.push(entry);
      this.voxelDeltaByKey.set(key, entry);
    }
    if (!this.mpSuppressNetEmit && this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'voxel_edit', vx, vy, vz, blockId });
    }
  }

  private recordVoxelBatch(entries: NetVoxelDelta[]): void {
    if (entries.length === 0) return;
    if (this.voxelDeltaByKey.size !== this.voxelDeltas.length) {
      this.voxelDeltaByKey.clear();
      for (let i = 0; i < this.voxelDeltas.length; i++) {
        const d = this.voxelDeltas[i];
        this.voxelDeltaByKey.set(d.vx + ',' + d.vy + ',' + d.vz, d);
      }
    }
    const toSend: NetVoxelDelta[] = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const key = e.vx + ',' + e.vy + ',' + e.vz;
      const existing = this.voxelDeltaByKey.get(key);
      if (existing) {
        existing.blockId = e.blockId;
      } else {
        const copy: NetVoxelDelta = { vx: e.vx, vy: e.vy, vz: e.vz, blockId: e.blockId };
        this.voxelDeltas.push(copy);
        this.voxelDeltaByKey.set(key, copy);
      }
      toSend.push({ vx: e.vx, vy: e.vy, vz: e.vz, blockId: e.blockId });
    }
    if (!this.mpSuppressNetEmit && this.mpClient?.getStatus() === 'connected') {
      for (let i = 0; i < toSend.length; i += 128) {
        this.mpClient.send({ type: 'voxel_batch', deltas: toSend.slice(i, i + 128) });
      }
    }
  }

  public undoBuildEdit(): boolean {
    const res = popUndoBatch(this.buildHistory);
    if (!res) return false;
    const undoBatch: NetVoxelDelta[] = [];
    for (const w of res.writes) {
      if (!this.world.inBounds(w.vx, w.vy, w.vz)) continue;
      this.world.setBlock(w.vx, w.vy, w.vz, w.blockId, true);
      undoBatch.push({ vx: w.vx, vy: w.vy, vz: w.vz, blockId: w.blockId });
    }
    this.recordVoxelBatch(undoBatch);
    if (this.playMode !== 'creative') {
      for (const [blockId, delta] of res.materialDeltas.entries()) {
        if (delta > 0) {
          this.addItemOrDrop(makeBlockInventoryItem(blockId, delta));
        } else if (delta < 0) {
          removeItemCodeFromGrid(this.inventory.slots, `block_${blockId}`, -delta);
        }
      }
    }
    this.syncExtraColliders();
    this.rebuildHotbarWheel();
    this.remeshAllDirtySubchunks(4.5);
    this.audio.playReloadStep('shell_in');
    this.pushFeed(
      this.playMode === 'creative'
        ? `Undid ${res.batch.label} (${res.writes.length} block${res.writes.length === 1 ? '' : 's'}).`
        : `Undid ${res.batch.label} — materials refunded.`,
    );
    this.emitHud();
    return true;
  }

  public redoBuildEdit(): boolean {
    const res = popRedoBatch(this.buildHistory);
    if (!res) return false;
    if (this.playMode !== 'creative') {
      for (const [blockId, delta] of res.materialDeltas.entries()) {
        if (delta < 0 && this.getAvailableBlockCount(blockId) < -delta) {
          // Put batch back onto redoStack since player lacks materials
          this.buildHistory.undoStack.pop();
          this.buildHistory.redoStack.push(res.batch);
          this.pushFeed('Not enough blocks in inventory to redo edit.');
          return false;
        }
      }
    }
    const redoBatch: NetVoxelDelta[] = [];
    for (const w of res.writes) {
      if (!this.world.inBounds(w.vx, w.vy, w.vz)) continue;
      this.world.setBlock(w.vx, w.vy, w.vz, w.blockId, true);
      if (w.blockId !== BLOCK_IDS.AIR) this.world.markPlayerPlaced(w.vx, w.vy, w.vz);
      redoBatch.push({ vx: w.vx, vy: w.vy, vz: w.vz, blockId: w.blockId });
    }
    this.recordVoxelBatch(redoBatch);
    if (this.playMode !== 'creative') {
      for (const [blockId, delta] of res.materialDeltas.entries()) {
        if (delta > 0) {
          this.addItemOrDrop(makeBlockInventoryItem(blockId, delta));
        } else if (delta < 0) {
          removeItemCodeFromGrid(this.inventory.slots, `block_${blockId}`, -delta);
        }
      }
    }
    this.syncExtraColliders();
    this.rebuildHotbarWheel();
    this.remeshAllDirtySubchunks(4.5);
    this.audio.playReloadStep('mag_in');
    this.pushFeed(`Redid ${res.batch.label} (${res.writes.length} block${res.writes.length === 1 ? '' : 's'}).`);
    this.emitHud();
    return true;
  }

  // =========================================================================
  // Event Binding (Half-Life Raw Mouse Look + Smooth Wheel + Keyboard)
  // =========================================================================

  private bindEvents(): void {
    const unlockOnce = () => {
      this.audio.unlock();
      if (this.mode === 'title') {
        this.audio.startTitleMusic();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      unlockOnce();
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      const code = e.code;
      const kb = resolveKeybindings(this.settings.keybindings);

      if (code === kb.minimalHud) {
        e.preventDefault();
        this.hudMinimalF1 = !this.hudMinimalF1;
        this.emitHud();
        return;
      }

      if (code === kb.perfOverlay) {
        e.preventDefault();
        this.perfOverlayVisible = !this.perfOverlayVisible;
        if (this.perfOverlayVisible) {
          this.emitPerfStats();
        } else {
          this.onPerfStats?.({
            fps: -1,
            frameMs: 0,
            drawCalls: 0,
            triangles: 0,
            chunkRebuilds: 0,
            dirtyChunks: 0,
            loadedChunks: 0,
            activeLights: 0,
            preset: this.settings.graphicsPreset,
          });
        }
        return;
      }

      if (code === kb.fullscreen) {
        e.preventDefault();
        this.toggleFullscreen();
        return;
      }

      if (this.mode === 'title' || this.mode === 'dead') return;

      // 10-step Building Undo / Redo (Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y)
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (code === 'KeyZ' || code === 'KeyY')) {
        if (this.mode === 'playing' && !this.hasAnyModalOpen()) {
          e.preventDefault();
          if (code === 'KeyY' || e.shiftKey) this.redoBuildEdit();
          else this.undoBuildEdit();
          return;
        }
      }

      if (code === 'AltLeft' || code === 'AltRight') {
        e.preventDefault();
        if (!e.repeat && this.mode === 'playing' && !this.hasAnyModalOpen() && !this.buildRadialOpen) {
          this.buildRadialOpen = true;
          this.buildRadialHoverIndex = Math.max(0, BUILD_WAND_MODES.findIndex((m) => m.id === this.buildWandMode));
          this.buildRadialCursorX = 0;
          this.buildRadialCursorY = 0;
          this.emitBuildRadialState();
        }
        return;
      }

      if (code === 'BracketLeft' || code === 'BracketRight') {
        const activeBlk = this.hotbarWheel[this.activeHotbarIndex];
        if (this.buildRadialOpen || activeBlk?.kind === 'block') {
          e.preventDefault();
          const delta = code === 'BracketRight' ? 1 : -1;
          const nextScale = clampBuildScale(this.buildWallScale + delta);
          if (nextScale !== this.buildWallScale) {
            this.buildWallScale = nextScale;
            this.pushFeed(`Build Scale: ${nextScale}×${nextScale}`);
            this.emitBuildRadialState();
            this.emitHud();
          }
          return;
        }
      }

      if (code === kb.pause || code === 'Escape') {
        e.preventDefault();
        if (this.buildDragMode !== 'none') {
          this.cancelBuildDrag();
          return;
        }
        if (this.activeSearch) {
          this.activeSearch = null;
          this.pushFeed('Cancelled search.');
          this.emitHud();
          return;
        }
        if (this.weaponCustomizerOpen || this.activeCookingStationKey !== null) {
          this.weaponCustomizerOpen = false;
          this.activeCookingStationKey = null;
          this.onModalAction?.('close_modals');
          this.resumeFromModal();
        } else if (this.hasAnyModalOpen()) {
          this.onModalAction?.('close_modals');
          this.resumeFromModal();
        } else if (this.mode === 'paused' || this.mpPauseOpen) {
          this.resumeFromModal();
        } else {
          this.pauseGame();
        }
        return;
      }

      if (code === kb.inventory || (kb.inventory === 'Tab' && code === 'KeyI')) {
        e.preventDefault();
        this.preferredDrawerTab = 'equipment';
        this.onModalAction?.('toggle_drawer');
        return;
      }
      if (code === kb.map) {
        e.preventDefault();
        this.onModalAction?.('toggle_map');
        return;
      }
      if (code === kb.notepad) {
        e.preventDefault();
        this.onModalAction?.('toggle_notepad');
        return;
      }
      if (code === kb.blockPicker) {
        if (this.playMode !== 'creative') return;
        e.preventDefault();
        this.onModalAction?.('toggle_blocks');
        return;
      }
      if (code === kb.toggleCustom && !e.repeat) {
        e.preventDefault();
        const active = this.hotbarWheel[this.activeHotbarIndex];
        if (this.playMode === 'creative' && active?.kind !== 'weapon' && this.mountedBikeId === null && this.mountedKayakId === null) {
          this.toggleCreativeFlight();
        } else {
          this.toggleWeaponCustomizer();
        }
        return;
      }

      if (this.hasAnyModalOpen() || this.mode !== 'playing') return;

      if (code === kb.spotStructure && !e.repeat) {
        e.preventDefault();
        this.spotStructureInSight();
        return;
      }

      this.keys.add(code);

      if (code === kb.jump) {
        if (this.mountedBikeId !== null) {
          this.dismountBicycle();
        } else if (this.mountedKayakId !== null) {
          this.dismountKayak();
        } else if (this.playMode === 'creative') {
          const nowMs = performance.now();
          if (!e.repeat && nowMs - this.lastSpacePressMs < 290) {
            this.toggleCreativeFlight();
            this.lastSpacePressMs = 0;
          } else {
            if (!e.repeat) this.lastSpacePressMs = nowMs;
            if (!this.player.creativeFlying && !this.tryStartLedgeMantle()) {
              this.jumpJustPressed = true;
            }
          }
        } else if (!this.tryStartLedgeMantle()) {
          this.jumpJustPressed = true;
        }
      }
      if (code === kb.crouch) {
        if (!this.player.creativeFlying) {
          const isSprintHeld = (this.keys.has(kb.sprint) || this.keys.has('ShiftRight')) && this.player.isSprinting;
          if (isSprintHeld && this.player.grounded && !this.player.isSwimming && !this.player.isSliding) {
            this.slideJustPressed = true;
          } else {
            this.crouchToggled = !this.crouchToggled;
            if (this.crouchToggled) this.proneToggled = false;
          }
        }
      }
      if (code === kb.prone) {
        if (!this.player.creativeFlying) {
          const isSprintHeld = (this.keys.has(kb.sprint) || this.keys.has('ShiftRight')) && this.player.isSprinting;
          if (isSprintHeld && this.player.grounded && !this.player.isSwimming && !this.player.isSliding) {
            this.slideToPronePending = true;
            this.proneToggled = true;
            this.crouchToggled = false;
          } else {
            this.proneToggled = !this.proneToggled;
            if (this.proneToggled) this.crouchToggled = false;
          }
        }
      }
      if (code === kb.toggleLight) {
        this.toggleLight();
      }
      if (code === kb.ignite) {
        this.igniteNearbyTimberDemo();
      }
      if (code === kb.reload) {
        this.startReload();
      }
      const cycleActiveFireMode = () => {
        const aw = this.getActiveWeaponState();
        if (aw && aw.code !== 'wpn_hunting_bow' && aw.code !== 'wpn_slingshot' && aw.code !== 'wpn_slingshot_pro') {
          const modes = getWeaponFireModes(aw.code);
          if (modes.length > 1) {
            const cur = resolveFireMode(aw.code, this.fireModeByWeapon[aw.code]);
            const next = cycleFireMode(aw.code, cur);
            this.fireModeByWeapon[aw.code] = next;
            this.burstRemaining = 0;
            this.pushFeed(`Fire mode: ${formatFireModeLabel(next)}`);
            this.emitHud();
          }
        }
      };
      if (code === kb.toggleNvg && !e.repeat) {
        if (this.isNvgEquipped()) {
          this.toggleNvg();
        } else if (kb.toggleNvg === 'KeyN') {
          cycleActiveFireMode();
        }
      } else if (code === kb.switchFireMode && !e.repeat) {
        cycleActiveFireMode();
      }
      if (code === kb.toggleThirdPerson && !e.repeat) {
        e.preventDefault();
        this.cycleCameraMode();
      }
      if (code === kb.toggleFreeCam && !e.repeat) {
        e.preventDefault();
        if (!this.isFreeCamAllowed()) {
          if (this.cameraMode === 'free') {
            this.cameraMode = 'first';
            this.freeCamInitialized = false;
          }
          this.pushFeed('Freecam is only available in Creative Singleplayer.');
          this.emitHud();
          return;
        }
        this.collidesWithLootPrompt = null;
        if (this.cameraMode === 'free') {
          this.cameraMode = 'first';
          this.freeCamInitialized = false;
          this.pushFeed('Camera: First-Person [F5]');
        } else {
          this.cameraMode = 'free';
          this.freeCamYaw = this.player.yaw;
          this.freeCamPitch = Math.max(-0.85, Math.min(0.85, this.player.pitch));
          this.freeCamPos.set(
            this.player.x + Math.sin(this.player.yaw) * 3.0,
            this.player.y + this.player.eyeHeight + 0.65,
            this.player.z + Math.cos(this.player.yaw) * 3.0,
          );
          this.freeCamInitialized = true;
          this.pushFeed('Camera: Freecam [F6] — WASD + Space/Shift to fly');
        }
        this.emitHud();
      }
      if (code === kb.interact) {
        const target = this.computeCrosshairTarget();
        if (target.action) {
          this.interactAnimTimer = 0.36;
          target.action();
        } else {
          this.performShove();
        }
      }
      if (code === kb.buildShape) {
        if (this.tryPickupAimedBedroll() || this.tryPickupAimedCampfireKit()) {
          return;
        }
        this.buildShape =
          this.buildShape === 'single'
            ? 'wall2x2'
            : this.buildShape === 'wall2x2'
              ? 'floor3x1'
              : this.buildShape === 'floor3x1'
                ? 'post3'
                : 'single';
        this.pushFeed(`Build pattern: ${BUILD_SHAPE_LABELS[this.buildShape]}`);
        this.emitHud();
      }

      // Direct hotbar slot bindings (customizable 1..9) — or radial build tool quick-pick while Alt is held
      const slotCodes = [
        kb.slot1, kb.slot2, kb.slot3, kb.slot4, kb.slot5,
        kb.slot6, kb.slot7, kb.slot8, kb.slot9,
      ];
      const slotIdx = slotCodes.indexOf(code);
      if (this.buildRadialOpen && slotIdx >= 0 && slotIdx < BUILD_WAND_MODES.length) {
        this.buildRadialHoverIndex = slotIdx;
        this.buildWandMode = BUILD_WAND_MODES[slotIdx].id;
        this.emitBuildRadialState();
        return;
      }
      if (slotIdx >= 0 && slotIdx < this.hotbarWheel.length) {
        this.selectHotbarIndex(slotIdx);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
      if (e.code === 'AltLeft' || e.code === 'AltRight') {
        this.closeBuildRadial(true);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      unlockOnce();
      if (this.mode !== 'playing' || this.mpStagingActive || this.mpPauseOpen || this.hasAnyModalOpen()) return;
      if (e.target !== this.renderer.domElement && !this.pointerLocked) return;

      if (!this.pointerLocked && typeof this.renderer.domElement.requestPointerLock === 'function') {
        this.acquirePointerLock();
      }
      this.draggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      if (e.button === 0) {
        if (this.buildDragMode !== 'none') {
          this.cancelBuildDrag();
          return;
        }
        this.mouseLeftDown = true;
        const active = this.hotbarWheel[this.activeHotbarIndex];
        const onMopedPassenger =
          this.mountedBikeId !== null && this.mountedVehicleSeat === 1;
        if ((this.mountedBikeId !== null && !onMopedPassenger) || this.mountedKayakId !== null || this.player.isSwimming) {
          return;
        } else if (active?.kind === 'food') {
          return;
        } else if (active?.kind === 'weapon') {
          if (this.player.isSprinting) return;
          if (active.weaponCode === 'wpn_hunting_bow' || active.weaponCode === 'wpn_slingshot' || active.weaponCode === 'wpn_slingshot_pro') {
            const wState = this.weaponsByCode[active.weaponCode];
            if (wState && wState.ammoInMag <= 0) {
              this.startReload();
            } else if (!wState || (wState.fireCooldown <= 0 && wState.reloadTimer <= 0)) {
              this.isDrawingBow = true;
              this.bowDrawTime = 0;
            }
          } else {
            const mode = resolveFireMode(active.weaponCode ?? '', this.fireModeByWeapon[active.weaponCode ?? '']);
            this.fireCurrentWeapon();
            if (mode === 'burst') {
              const extra = getBurstRoundCount(active.weaponCode ?? '', mode) - 1;
              if (extra > 0) {
                const cat = active.weaponCode ? getCatalogItemByCode(active.weaponCode) : null;
                this.burstRemaining = extra;
                this.burstNextShotCooldown = 60 / Math.max(60, cat?.firearm?.rpm ?? 600);
              }
            }
          }
        } else {
          // Flipped block controls: LMB breaks/mines on blocks & empty hands (melee weapons do NOT break blocks in Creative!)
          if (this.playMode === 'creative' && active?.kind !== 'melee') {
            if (this.tryBreakVehicleAtCrosshair()) {
              return;
            }
            _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
            this.getLeanedEyePos(_eye);
            const hit = this.world.raycast(_eye.x, _eye.y, _eye.z, _fwd.x, _fwd.y, _fwd.z, 3.8, true, true);
            if (hit) {
              this.crackOverlayMesh.visible = false;
              this.breakVoxelAndCollect(hit.vx, hit.vy, hit.vz, hit.blockId, this.getActiveMeleeId());
              this.creativeBreakCooldown = 0.25;
            } else {
              this.creativeBreakCooldown = 0;
            }
          }
          this.isChargingMelee = true;
          this.meleeChargeTime = 0;
        }
      } else if (e.button === 2) {
        const shiftRightHeld = e.shiftKey || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
        if (this.mountedBikeId !== null) {
          // Disable ADS/scope zoom completely while riding bike or moped
          this.mouseRightDown = false;
          if (shiftRightHeld) {
            this.dismountBicycle();
          }
          return;
        }
        if (this.mountedKayakId !== null) {
          // Disable ADS/scope zoom completely while riding kayak
          this.mouseRightDown = false;
          return;
        }
        this.mouseRightDown = true;
        const active = this.hotbarWheel[this.activeHotbarIndex];
        if (active?.kind === 'weapon') {
          this.emitHud();
        }
        if (shiftRightHeld && this.tryInteractMopedCrate(true)) {
          return;
        }
        if (active?.kind === 'block' && active.blockId !== undefined) {
          const shiftHeld = e.shiftKey || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
          const blkId = active.blockId;
          const isSpecialMulti =
            blkId === BLOCK_IDS.VAULT_TRAPDOOR_CLOSED ||
            blkId === BLOCK_IDS.WOOD_TRAPDOOR_CLOSED ||
            Boolean(getDoorFamily(blkId)) ||
            isWorkbenchBlock(blkId);
          // Do not let Alt (the radial wheel key) silently force 'line' mode over the player's chosen mode!
          if (this.buildRadialOpen) {
            this.closeBuildRadial(true);
            return;
          }
          if (this.buildWandMode === 'line' && !isSpecialMulti) {
            this.beginBuildDrag('line', blkId);
          } else if (this.buildWandMode === 'wall_drag' && !isSpecialMulti) {
            this.beginBuildDrag('wall', blkId);
          } else if (this.buildWandMode === 'floor_drag' && !isSpecialMulti) {
            this.beginBuildDrag('floor', blkId);
          } else if (shiftHeld && this.buildWandMode === 'single' && !isSpecialMulti) {
            this.beginBuildDrag('wall', blkId);
          } else {
            this.tryPlaceSelectedBlock();
            if (this.buildWandMode === 'single') {
              this.buildPlaceRepeatTimer = 0.16;
            }
          }
        } else if (active?.kind === 'vehicle' && active.vehicleKind) {
          this.placeHeldVehicleItem(active.vehicleKind);
        } else if (active?.kind === 'melee' && active.meleeId === 'shovel') {
          this.tryTerraformWithShovel();
        }
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      this.draggingLook = false;
      if (e.button === 0) {
        this.mouseLeftDown = false;
        this.creativeBreakCooldown = 0;
        this.eatElapsedSec = 0;
        if (this.isDrawingBow) {
          const activeDraw = this.hotbarWheel[this.activeHotbarIndex];
          if (activeDraw?.kind === 'weapon' && (activeDraw.weaponCode === 'wpn_slingshot' || activeDraw.weaponCode === 'wpn_slingshot_pro')) {
            this.releaseSlingshot();
          } else if (activeDraw?.kind === 'weapon' && activeDraw.weaponCode === 'wpn_hunting_bow') {
            this.releaseHuntingBow();
          }
          this.isDrawingBow = false;
          this.bowDrawTime = 0;
        }
        if (this.isChargingMelee) {
          const active = this.hotbarWheel[this.activeHotbarIndex];
          if (active && (active.kind === 'melee' || active.kind === 'empty_hand')) {
            const held = this.meleeChargeTime;
            // Tap deadzone always triggers a crisp light attack; only true holds trigger heavy cleave!
            if (this.miningElapsed < 0.25) {
              this.performMeleeSwing(isHeavyMeleeCharge(held));
            }
          }
          this.isChargingMelee = false;
          this.meleeChargeTime = 0;
        }
        this.miningTargetKey = null;
        this.miningElapsed = 0;
      } else if (e.button === 2) {
        this.mouseRightDown = false;
        this.buildPlaceRepeatTimer = 0;
        this.buildLastPlacedKey = '';
        if (this.buildDragMode !== 'none') {
          this.commitBuildDrag();
        }
        if (this.hotbarWheel[this.activeHotbarIndex]?.kind === 'weapon') {
          this.emitHud();
        }
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (this.mode !== 'playing' || this.mpPauseOpen || this.hasAnyModalOpen()) return;
      if (!this.pointerLocked && !this.draggingLook) return;

      let dx = 0;
      let dy = 0;
      if (this.pointerLocked) {
        dx = e.movementX;
        dy = e.movementY;
        // Reject synthetic browser pointer-lock warp spikes (>220px in a single event)
        if (Math.abs(dx) > 220 || Math.abs(dy) > 220) return;
      } else {
        dx = e.clientX - this.lastPointerX;
        dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        if (Math.abs(dx) > 220 || Math.abs(dy) > 220) return;
      }

      if (this.buildRadialOpen) {
        this.buildRadialCursorX += dx;
        this.buildRadialCursorY += dy;
        const rLen = Math.hypot(this.buildRadialCursorX, this.buildRadialCursorY);
        if (rLen > 12) {
          // Clamp vector smoothly so switching wedges stays snappy
          if (rLen > 88) {
            this.buildRadialCursorX = (this.buildRadialCursorX / rLen) * 88;
            this.buildRadialCursorY = (this.buildRadialCursorY / rLen) * 88;
          }
          // Wedge 0 is straight up (-PI/2), clockwise around the wheel
          const ang = Math.atan2(this.buildRadialCursorY, this.buildRadialCursorX) + Math.PI / 2;
          const norm = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          const count = BUILD_WAND_MODES.length;
          const idx = Math.floor(((norm + Math.PI / count) % (Math.PI * 2)) / ((Math.PI * 2) / count));
          if (idx !== this.buildRadialHoverIndex) {
            this.buildRadialHoverIndex = idx;
            this.emitBuildRadialState();
          }
        }
        return;
      }

      // Snappy Half-Life raw mouse response (zero lerp lag!)
      const activeWpn = this.getActiveWeaponState();
      const effStats = activeWpn ? this.getEffectiveFirearmStats(activeWpn.code) : null;
      const isMounted = this.mountedBikeId !== null || this.mountedKayakId !== null;
      const adsNow = this.mouseRightDown && activeWpn !== null && !isMounted;
      const scopeZoom = adsNow && effStats ? Math.max(0.18, Math.min(0.85, effStats.adsFov / Math.max(40, this.settings.fov))) : 1.0;
      const sens = 0.0022 * this.settings.mouseSensitivity * scopeZoom;
      this.lookDeltaYawAccum = Math.max(-0.22, Math.min(0.22, this.lookDeltaYawAccum - dx * sens));
      this.lookDeltaPitchAccum = Math.max(-0.22, Math.min(0.22, this.lookDeltaPitchAccum - dy * sens));
      if (this.cameraMode === 'free') {
        this.freeCamYaw -= dx * sens;
        this.freeCamPitch = Math.max(-1.45, Math.min(1.45, this.freeCamPitch - dy * sens));
      } else if ((this.mountedBikeId !== null && this.mountedVehicleSeat === 0) || this.mountedKayakId !== null) {
        // Locked forward pitch on bicycle/moped-driver/kayak — head looks side-to-side while handlebars/paddle stay anchored!
        this.bikeHeadYawOffset = Math.max(-1.12, Math.min(1.12, this.bikeHeadYawOffset - dx * sens));
      } else {
        this.player.yaw -= dx * sens;
        this.player.pitch = Math.max(-1.52, Math.min(1.52, this.player.pitch - dy * sens));
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (this.mode !== 'playing' || this.hasAnyModalOpen()) return;
      e.preventDefault();
      if (Math.abs(e.deltaY) < 2) return;
      const dir = e.deltaY > 0 ? 1 : -1;
      if (this.buildRadialOpen) {
        if (e.shiftKey) {
          this.buildWallScale = clampBuildScale(this.buildWallScale - dir);
          this.emitBuildRadialState();
          return;
        }
        const count = BUILD_WAND_MODES.length;
        this.buildRadialHoverIndex = (this.buildRadialHoverIndex + dir + count) % count;
        this.emitBuildRadialState();
        return;
      }
      if (this.binocularsActive) {
        const tiers = [4, 8, 12];
        const idx = Math.max(0, tiers.indexOf(this.binocularsZoom));
        const nextIdx = Math.max(0, Math.min(tiers.length - 1, idx - dir));
        if (nextIdx !== idx) {
          this.binocularsZoom = tiers[nextIdx];
          this.audio.playWeaponCycle('bolt');
          this.emitHud();
        }
        return;
      }
      this.selectHotbarIndex(this.activeHotbarIndex + dir);
    };

    const onPointerLockChange = () => {
      const nowLocked = document.pointerLockElement === this.renderer.domElement;
      const wasLocked = this.pointerLocked;
      this.pointerLocked = nowLocked;
      if (wasLocked && !nowLocked && this.mode === 'playing' && !this.mpPauseOpen && !this.hasAnyModalOpen()) {
        if (performance.now() > this.pointerLockGraceUntil) {
          this.pauseGame();
        }
      }
      this.emitHud();
    };

    const onContextMenu = (e: MouseEvent) => {
      if (this.mode === 'playing') e.preventDefault();
    };

    const onFullscreenChange = () => {
      this.settings.fullscreen = Boolean(document.fullscreenElement);
      this.emitHud();
    };

    const onStartMpDrop = () => {
      if (!this.mpStagingActive) return;
      this.mpStagingActive = false;
      this.player.x = this.mpStagingAnchor.x;
      this.player.y = this.mpStagingAnchor.y + 52;
      this.player.z = this.mpStagingAnchor.z;
      this.player.vx = 0;
      this.player.vy = -2.2;
      this.player.vz = 0;
      this.player.grounded = false;
      this.lastAirVy = 0;
      this.startMultiplayerParachute();
      this.acquirePointerLock();
      this.pushBanner('Parachuting In — WASD Steer · Space Flare');
      this.emitHud();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('scarred:start-mp-drop', onStartMpDrop);
    this.renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    this.renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      cancelAnimationFrame(this.frameId);
      if (this.idlePacingTimer) {
        clearTimeout(this.idlePacingTimer);
        this.idlePacingTimer = 0;
      }
    };
    const onContextRestored = () => {
      this.contextLost = false;
      this.dirtyShadow = true;
      this.forceRenderOnce = true;
      this.renderer.shadowMap.needsUpdate = this.renderer.shadowMap.enabled;
      if (!this.isSoftwareGl) {
        try {
          this.renderer.compile(this.scene, this.camera);
        } catch {
          // ignore
        }
      }
      this.lastFrameMs = performance.now();
      this.scheduleNextFrame();
    };
    const onVisibilityChange = () => {
      this.pageHidden = Boolean(document.hidden);
      if (this.pageHidden) {
        cancelAnimationFrame(this.frameId);
        if (this.idlePacingTimer) {
          clearTimeout(this.idlePacingTimer);
          this.idlePacingTimer = 0;
        }
        if (this.softwareGlPacingTimer) {
          clearTimeout(this.softwareGlPacingTimer);
          this.softwareGlPacingTimer = 0;
        }
      } else if (!this.disposed && !this.contextLost) {
        this.forceRenderOnce = true;
        this.lastFrameMs = performance.now();
        this.scheduleNextFrame();
      }
    };
    this.pageHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;
    document.addEventListener('visibilitychange', onVisibilityChange);
    this.renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

    this.resizeObserver = new ResizeObserver(() => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      if (w < 2 || h < 2) return;
      this.applyResolutionAndPixelRatio();
      this.forceRenderOnce = true;
    });
    this.resizeObserver.observe(this.container);

    // Store cleanup handle on instance
    this.cleanupListeners = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('scarred:start-mp-drop', onStartMpDrop);
      this.renderer.domElement.removeEventListener('wheel', onWheel);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      this.renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      this.renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      this.resizeObserver?.disconnect();
    };
  }

  private cleanupListeners: () => void = () => {};

  // =========================================================================
  // Weapons, Ballistics, Explosive Barrels, Melee Cleave & Progressive Mining
  // =========================================================================

  private startReload(): void {
    const w = this.getActiveWeaponState();
    if (!w || w.reloadTimer > 0) return;
    if (w.ammoInMag >= w.magCapacity) return;
    const ammoKey = getWeaponAmmoKey(w.code);
    const avail = this.playMode === 'creative' ? 999 : this.ammoReserves[ammoKey] ?? 0;
    if (avail <= 0) {
      this.pushFeed('No spare ammunition in pouches.');
      return;
    }
    const zSkillSpeed = Math.max(0.62, 1 - this.skills.zombies.level * 0.032);
    const gearReloadMult = computeGearStats(this.equippedGear, this.skills.endurance.level).reloadSpeedMult;
    const eff = this.getEffectiveFirearmStats(w.code);
    const baseByWeapon: Record<string, number> = {
      wpn_hunting_bow: 0.52,
      wpn_crossbow_tactical: 1.35,
      wpn_12ga_pump: 1.05,
      wpn_trench_1897: 1.15,
      wpn_dbl_12ga: 1.18,
      wpn_saiga_12ga_auto: 1.65,
      wpn_benelli_m4_12ga: 1.28,
      wpn_ksg_12ga_bullpup: 1.48,
      wpn_3030_lever: 1.25,
      wpn_357_revolver: 1.55,
      wpn_9mm_pistol: 1.12,
      wpn_1911_45_acp: 1.08,
      wpn_deagle_50_ae: 1.34,
      wpn_mac10_9mm_machine: 1.22,
      wpn_mp5_smg: 1.32,
      wpn_p90_pdw_57: 1.62,
      wpn_vector_45_smg: 1.26,
      wpn_ump45_smg: 1.34,
      wpn_uzi_micro_9mm: 1.16,
      wpn_ar15_556: 1.48,
      wpn_scar_h_308: 1.52,
      wpn_aug_a3_556: 1.44,
      wpn_famas_f1_556: 1.52,
      wpn_galil_ace_762: 1.58,
      wpn_sks_classic_762: 1.45,
      wpn_akm_762: 1.62,
      wpn_300blk_suppressed: 1.42,
      wpn_ranch_3006_bolt: 1.68,
      wpn_m24_sniper_308: 1.78,
      wpn_barrett_50_amr: 2.35,
      wpn_svd_dragunov_762: 1.66,
      wpn_mk14_ebr_762: 1.56,
      wpn_22lr_trail: 1.15,
    };
    const baseReload = baseByWeapon[w.code] ?? 1.32;
    w.reloadTimer = Math.max(0.25, baseReload * zSkillSpeed * gearReloadMult * (eff?.reloadSpeedMult ?? 1));
    this.activeReloadTotal = Math.max(0.1, w.reloadTimer);
    this.reloadFoleyFiredMask = 0;
    this.lastReloadCode = w.code;
    this.emitHud();
  }

  private releaseHuntingBow(): void {
    const w = this.weaponsByCode['wpn_hunting_bow'];
    if (!w) return;
    if (w.ammoInMag <= 0) {
      this.startReload();
      return;
    }
    const drawFactor = Math.min(1, 0.35 + (this.bowDrawTime / 0.65) * 0.65);
    const cat = getCatalogItemByCode('wpn_hunting_bow');
    if (!cat?.firearm) return;

    w.ammoInMag -= 1;
    this.audio.playBowRelease(drawFactor);
    this.viewmodel.triggerFire(0.55, true);

    const arrowTrait: FirearmTrait = {
      ...cat.firearm,
      muzzleVelocityMs: cat.firearm.muzzleVelocityMs * drawFactor,
      spreadRad: cat.firearm.spreadRad * (1.5 - drawFactor * 0.9),
    };
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.getLeanedEyePos(_eye);
    if (this.cameraMode === 'third') {
      // Converge arrow straight onto the center-screen 3P crosshair ray
      const camAimHit = this.world.raycast(this.camera.position.x, this.camera.position.y, this.camera.position.z, _fwd.x, _fwd.y, _fwd.z, 90, false, false);
      const aimDist = camAimHit ? Math.max(1.5, camAimHit.distanceM) : 60;
      const aimX = this.camera.position.x + _fwd.x * aimDist;
      const aimY = this.camera.position.y + _fwd.y * aimDist;
      const aimZ = this.camera.position.z + _fwd.z * aimDist;
      _fwd.set(aimX - _eye.x, aimY - _eye.y, aimZ - _eye.z).normalize();
    }
    const fwd = _fwd;
    const eyePos = _eye;
    const bloom = getAccuracyBloomFactor(this.player);
    const spawned = spawnFirearmProjectiles(
      arrowTrait,
      eyePos.x,
      eyePos.y,
      eyePos.z,
      fwd.x,
      fwd.y,
      fwd.z,
      this.climate.ambientTempC,
      0.002 + bloom * 0.008,
      { energyScale: 8.2 },
    );
    for (const p of spawned) p.weaponCode = w.code;
    this.projectiles.push(...spawned);
    const arrowWallHit = this.world.raycast(eyePos.x, eyePos.y, eyePos.z, fwd.x, fwd.y, fwd.z, 65, false, false);
    const arrowMaxDist = this.getClosestEntityRayDist(eyePos, fwd, arrowWallHit ? arrowWallHit.distanceM : 65);
    this.checkShotHitVehicle(eyePos, fwd, arrowMaxDist, Math.round(22 + drawFactor * 20), 'arrow');
    if (this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({
        type: 'projectile_fire',
        proj: {
          ownerId: this.mpClient.getPlayerId() ?? '',
          x: eyePos.x,
          y: eyePos.y,
          z: eyePos.z,
          dx: fwd.x,
          dy: fwd.y,
          dz: fwd.z,
          weaponCode: w.code,
          suppressed: Boolean(cat.firearm.suppressed),
        },
      });
    }
    if (w.ammoInMag === 0 && (this.ammoReserves.arrows > 0 || this.playMode === 'creative')) {
      this.startReload();
    }
  }

  private releaseSlingshot(): void {
    const drawFactor = Math.min(1, 0.42 + (this.bowDrawTime / 0.55) * 0.58);
    this.lastSlingshotDrawFactor = drawFactor;
    this.fireCurrentWeapon({
      velocityMult: drawFactor,
      spreadMult: 1.4 - drawFactor * 0.72,
    });
  }

  private checkPvpHit(eyePos: THREE.Vector3, fwd: THREE.Vector3, maxRangeM: number, baseDamage: number): boolean {
    if (this.mpClient?.getStatus() !== 'connected') return false;
    const targets = this.remotePlayerRenderer.getHitMeshes();
    if (targets.length === 0) return false;
    this.pvpRaycaster.set(eyePos, fwd);
    this.pvpRaycaster.near = 0.25;
    this.pvpRaycaster.far = maxRangeM;
    const meshList = this.pvpMeshScratch;
    meshList.length = 0;
    for (let i = 0; i < targets.length; i++) meshList.push(targets[i].mesh);
    const hits = this.pvpRaycaster.intersectObjects(meshList, true);
    if (hits.length === 0) return false;
    const h = hits[0];
    if (!this.hasClearLineOfSight(eyePos.x, eyePos.y, eyePos.z, h.point.x, h.point.y, h.point.z)) return false;
    let owner: (typeof targets)[number] | null = null;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      let cur: THREE.Object3D | null = h.object;
      while (cur) {
        if (cur === t.mesh) {
          owner = t;
          break;
        }
        cur = cur.parent;
      }
      if (owner) break;
    }
    if (!owner) return false;
    const rp = this.mpClient.getRemotePlayer(owner.playerId);
    if (rp && rp.godMode) return false;
    // Allow PvP BEFORE joining a team! Block friendly fire ONLY when both share a real joined team.
    if (areSameJoinedTeam(this.playerTeam, rp?.team)) return false;
    const relY = rp ? h.point.y - rp.y : 1.0;
    const zone = relY > 1.36 ? 'head' : relY > 0.72 ? 'thorax' : 'leftLeg';
    const dmg = Math.round(Math.max(8, Math.min(95, baseDamage * (zone === 'head' ? 1.85 : zone === 'thorax' ? 1.0 : 0.65))));
    this.mpClient.send({ type: 'player_hit', targetId: owner.playerId, damage: dmg, zone });
    this.spawnBloodSplatterBurst(h.point.x, h.point.y, h.point.z, fwd.x, fwd.y, fwd.z, 9);
    this.hitMarkerTimer = 0.24;
    this.hitMarkerKind = zone === 'head' ? 'headshot' : 'hit';
    this.playFleshImpact(h.point.x, h.point.y, h.point.z, zone === 'head' ? 1.15 : 1.0);
    return true;
  }

  private fireCurrentWeapon(opts?: { velocityMult?: number; spreadMult?: number }): void {
    if (this.player?.isSprinting) return;
    if (this.player.isSwimming) return;
    const w = this.getActiveWeaponState();
    if (!w || w.fireCooldown > 0 || w.reloadTimer > 0) return;
    if (w.ammoInMag <= 0) {
      this.startReload();
      return;
    }
    const cat = getCatalogItemByCode(w.code);
    if (!cat?.firearm) return;
    const firearm = cat.firearm;
    const loadout = this.weaponAttachments[w.code] ?? {};
    const eff = computeEffectiveFirearmStats(w.code, firearm, loadout);

    w.ammoInMag -= 1;
    w.fireCooldown = 60 / Math.max(30, firearm.rpm);
    this.shootAnimTimer = 0.14;

    // Perception skill + arm injury/sickness tremor + attachments
    const perc = getPerceptionModifiers(
      this.skills.perception.level,
      this.psilocybinPermanentBonus,
      this.player.psilocybinTimer > 0,
    );
    const armTremor = getArmAimPenaltyFactor(this.player);
    const recoil = computeFirearmRecoil(
      firearm,
      cat.massKg + eff.extraWeightKg,
      this.player.stance,
      this.mouseRightDown,
      Math.max(0.1, this.player.bio.stamina / 100),
      eff.recoilImpulseNs,
    );
    // Valve-style responsive recoil: crisp snap kick into a recovering spring + subtle permanent climb.
    // On ironsights, front & rear sights stay locked together while the screen/camera lifts cleanly!
    const effRecoilSight = eff.scopeVisual ?? 'none';
    const ironScreenBoost = this.mouseRightDown && effRecoilSight === 'none' ? 1.14 : 1.0;
    const pKick = recoil.pitchKickRad * perc.recoilMult * armTremor * ironScreenBoost;
    const yKick = recoil.yawKickRad * perc.recoilMult * armTremor * ironScreenBoost;
    this.recoilPitchOffset = Math.min(0.20, this.recoilPitchOffset + pKick * 0.90);
    this.recoilYawOffset = Math.max(-0.085, Math.min(0.085, this.recoilYawOffset + yKick * 0.85));
    this.player.pitch = Math.min(1.5, this.player.pitch + pKick * 0.30);
    this.player.yaw += yKick * 0.22;
    this.trauma = Math.min(1, this.trauma + recoil.pitchKickRad * 3.1);
    // Subtle per-shot vignette pulse scaled to weapon impulse (softened when suppressed)
    this.shotVignetteTimer = 0.22;
    this.shotVignetteIntensity = Math.min(
      0.42,
      Math.max(0.08, (eff.recoilImpulseNs / 14) * (eff.suppressed ? 0.55 : 1.0) * 0.24),
    );
    // Building ADS sustained-fire vignette (stamina-like tunnel: climbs on shots, builds longer in full auto, relaxes slowly)
    if (this.mouseRightDown) {
      const fireModeNow = resolveFireMode(w.code, this.fireModeByWeapon[w.code]);
      const stepBuild = isHoldToFireMode(fireModeNow) ? 0.068 : 0.09;
      this.adsFireVignette = Math.min(0.62, this.adsFireVignette + stepBuild);
    }
    const vmRecoilStr = Math.min(1.65, 0.62 + recoil.pitchKickRad * 9);
    this.viewmodel.triggerFire(vmRecoilStr, eff.suppressed, eff.muzzleFlashMult, w.fireCooldown);
    if (!eff.suppressed && w.code !== 'wpn_hunting_bow' && w.code !== 'wpn_slingshot' && w.code !== 'wpn_slingshot_pro' && w.code !== 'wpn_crossbow_tactical') {
      this.localPlayerRig.triggerMuzzleFlash(Math.max(0.65, eff.muzzleFlashMult), vmRecoilStr);
    }

    const ac = computeShotAcoustics(firearm, this.climate.ambientTempC, {
      suppressedOverride: eff.suppressed,
      soundDbDelta: eff.soundDbDelta,
      velocityOverrideMs: eff.muzzleVelocityMs,
    });
    // Unified real-life shoulder sway: in 1P, main camera ALREADY carries the breathing sway,
    // so bullets fire dead-center down the scope crosshair with zero double-offset!
    if (this.cameraMode === 'third') {
      _aimEuler.set(this.scopeSwayPitchRad, this.scopeSwayYawRad, 0, 'YXZ');
      _fwd.set(0, 0, -1).applyEuler(_aimEuler).applyQuaternion(this.camera.quaternion).normalize();
    } else {
      _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    }
    this.getLeanedEyePos(_eye);
    if (this.cameraMode === 'third') {
      // Converge bullets accurately onto whatever sits under the centered 3P crosshair
      const camAimHit = this.world.raycast(this.camera.position.x, this.camera.position.y, this.camera.position.z, _fwd.x, _fwd.y, _fwd.z, 120, false, false);
      const aimDist = camAimHit ? Math.max(1.5, camAimHit.distanceM) : 85;
      const tx = this.camera.position.x + _fwd.x * aimDist;
      const ty = this.camera.position.y + _fwd.y * aimDist;
      const tz = this.camera.position.z + _fwd.z * aimDist;
      _fwd.set(tx - _eye.x, ty - _eye.y, tz - _eye.z).normalize();
    }
    const fwd = _fwd;
    const eyePos = _eye;

    const bloom = getAccuracyBloomFactor(this.player);
    const adsFactor = this.mouseRightDown ? 0.24 : 1.0;
    const crouchSway = this.player.stance !== 'stand' ? eff.crouchSwayMult : 1.0;
    const calmFactor = this.player.hempCalmTimer > 0 ? 0.68 : 1.0;
    const swayRad =
      (eff.baseSway * perc.swayMult * crouchSway * adsFactor * armTremor +
        bloom * (this.mouseRightDown ? 0.011 : 0.018)) *
      calmFactor;

    const spawned = spawnFirearmProjectiles(
      firearm,
      eyePos.x,
      eyePos.y,
      eyePos.z,
      fwd.x,
      fwd.y,
      fwd.z,
      this.climate.ambientTempC,
      swayRad,
      {
        velocityOverrideMs: eff.muzzleVelocityMs * (opts?.velocityMult ?? 1),
        spreadOverrideRad: eff.spreadRad * (opts?.spreadMult ?? 1),
        penBonus: eff.penBonus,
      },
    );
    for (const p of spawned) p.weaponCode = w.code;
    this.projectiles.push(...spawned);

    // Check immediate PvP hit against remote players (LOS-occluded; skip slow slingshot rocks)
    if (this.mpClient?.getStatus() === 'connected') {
      if (w.code !== 'wpn_slingshot' && w.code !== 'wpn_slingshot_pro') {
        const approxKeDmg = Math.max(14, Math.min(58, (0.5 * (firearm.bulletMassG * 0.001) * eff.muzzleVelocityMs * eff.muzzleVelocityMs) / 48));
        this.checkPvpHit(eyePos, fwd, 210, approxKeDmg * (firearm.pellets ? 1.15 : 1));
      }
      this.mpClient.send({
        type: 'projectile_fire',
        proj: {
          ownerId: this.mpClient.getPlayerId() ?? '',
          x: eyePos.x,
          y: eyePos.y,
          z: eyePos.z,
          dx: fwd.x,
          dy: fwd.y,
          dz: fwd.z,
          weaponCode: w.code,
          suppressed: eff.suppressed,
          speedMs: Math.round(eff.muzzleVelocityMs),
          attachments: sanitizeNetWeaponAttachments(loadout),
        },
      });
    }

    // Wear down improvised Oil-Can Suppressor durability (~30 shots)
    if (loadout.muzzle === 'muz_oil_can_supp') {
      const dk = `${w.code}:muzzle`;
      const nextDur = (this.weaponAttachmentDurability[dk] ?? 100) - 3.4;
      if (nextDur <= 0) {
        delete loadout.muzzle;
        delete this.weaponAttachmentDurability[dk];
        this.syncWeaponStatsFromAttachments(w.code);
        this.pushBanner('Improvised Oil-Can Suppressor blew out!');
      } else {
        this.weaponAttachmentDurability[dk] = nextDur;
      }
    }

    // Stealth acoustic footprint for zombies, raiders, survivors & wildlife
    const stealthProf = computeWeaponStealthProfile(w.code, eff.suppressed, ac.muzzleReportDb);
    this.soundStimuli.push({
      x: eyePos.x,
      y: eyePos.y,
      z: eyePos.z,
      db: stealthProf.db,
      age: 0,
    });
    spookWildlifeByNoise(this.wildlife, this.birds, eyePos.x, eyePos.z, stealthProf.wildlifeSpookM, {
      shotDirX: fwd.x,
      shotDirZ: fwd.z,
      directCorridorM: 2.8,
      alertDurationSec: 1.15,
    });

    // Realistic Raider hearing with voxel wall occlusion!
    if (!stealthProf.isQuiet || eff.suppressed) {
      notifyRaidersOfGunshot(
        this.raiders,
        eyePos.x,
        eyePos.z,
        stealthProf.isQuiet,
        this.world,
        eyePos.y,
        stealthProf.raiderAlertM,
      );
      if (!stealthProf.isQuiet) {
        this.propsRenderer.scatterFireflies(eyePos.x, eyePos.y, eyePos.z, 16, 4.2);
      }
    }

    // Exact lean-aware world barrel tip for tracers & subtle smoke puff!
    let mx = eyePos.x + fwd.x * 0.55;
    let my = eyePos.y - 0.06 + fwd.y * 0.55;
    let mz = eyePos.z + fwd.z * 0.55;
    if (this.cameraMode === 'first') {
      this.viewmodel.getMuzzleWorldPos(this._muzzleWorldPos);
      mx = this._muzzleWorldPos.x;
      my = this._muzzleWorldPos.y;
      mz = this._muzzleWorldPos.z;
    } else if (this.cameraMode === 'third' && this.localPlayerRig.root.visible) {
      this.localPlayerRig.getMuzzleWorldPos(this._muzzleWorldPos);
      mx = this._muzzleWorldPos.x;
      my = this._muzzleWorldPos.y;
      mz = this._muzzleWorldPos.z;
    }

    // Loud punchy caliber-matched gunshot audio (or realistic bow/crossbow/slingshot!)
    if (w.code === 'wpn_slingshot' || w.code === 'wpn_slingshot_pro') {
      this.audio.playSlingshotTwang(this.lastSlingshotDrawFactor ?? 0.85);
    } else if (w.code === 'wpn_crossbow_tactical') {
      this.audio.playCrossbowFire();
    } else {
      const wc = w.code;
      const caliberWeight =
        wc.includes('barrett') || wc.includes('50_amr')
          ? 1.78
          : wc.includes('black_powder') || wc.includes('musket')
            ? 1.64
            : wc.includes('deagle') || wc.includes('300_mag') || wc.includes('45_70') || wc.includes('44_mag') || wc.includes('trailhawk')
              ? 1.48
              : firearm.pellets && firearm.pellets > 1
                ? 1.38
                : wc.includes('3006') ||
                    wc.includes('308') ||
                    wc.includes('762') ||
                    wc.includes('7_62') ||
                    wc.includes('m24') ||
                    wc.includes('scar_h') ||
                    wc.includes('svd') ||
                    wc.includes('mk14') ||
                    wc.includes('sks') ||
                    wc.includes('akm') ||
                    wc.includes('pipe_rifle') ||
                    wc.includes('357') ||
                    wc.includes('pipe_revolver') ||
                    wc.includes('45_wheelgun')
                  ? 1.36
                  : wc.includes('22lr') || wc.includes('22_lr') || wc.includes('22_revolver')
                    ? 0.85
                    : 1.0;
      this.audio.playGunshot(
        eff.suppressed,
        ac.hasSupersonicCrack,
        Boolean(firearm.pellets && firearm.pellets > 1),
        firearm.action,
        1.0,
        0,
        caliberWeight,
      );
      // Subtle 3D tracer streak strictly from leaned muzzle barrel along fired trajectory
      const trHit = this.world.raycast(eyePos.x, eyePos.y, eyePos.z, fwd.x, fwd.y, fwd.z, 90, false);
      const tDist = trHit ? trHit.distanceM : 90;
      const vehMaxDist = this.getClosestEntityRayDist(eyePos, fwd, tDist);
      const carDmg = Math.max(18, Math.min(54, firearm.bulletMassG * eff.muzzleVelocityMs * 0.008));
      this.checkShotHitVehicle(eyePos, fwd, vehMaxDist, carDmg * (firearm.pellets ? Math.min(2.2, firearm.pellets * 0.35) : 1), 'bullet');
      this.spawnBulletTracer(
        mx,
        my,
        mz,
        eyePos.x + fwd.x * tDist,
        eyePos.y + fwd.y * tDist,
        eyePos.z + fwd.z * tDist,
        eff.suppressed ? 0x8ea6b0 : 0xf2d7a2,
      );
    }

    // Subtle smoke puff only (sticks to leaned barrel; zero 3D flash cubes!)
    if (w.code !== 'wpn_slingshot' && w.code !== 'wpn_slingshot_pro' && w.code !== 'wpn_crossbow_tactical') {
      this.spawnParticles(mx, my, mz, eff.suppressed ? 1 : 2, 0x9aa0a6, 1.35, 0.042);
    }

    if (w.ammoInMag === 0) {
      const ammoKey = getWeaponAmmoKey(w.code);
      if (this.playMode === 'creative' || (this.ammoReserves[ammoKey] ?? 0) > 0) {
        this.startReload();
      }
    }
    this.emitHud();
  }

  private hasClearLineOfSight(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): boolean {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dz = z2 - z1;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.2) return true;
    const hit = this.world.raycast(x1, y1, z1, dx / d, dy / d, dz / d, Math.max(0.05, d - 0.15), false, false);
    return !hit;
  }

  private performMeleeSwing(heavyCleave: boolean): void {
    // Only allow next swing once previous melee animation has completed!
    if (this.meleeCooldown > 0 || this.swingAnimTimer > 0.02 || this.player.isSwimming) return;
    const toolId = this.getActiveMeleeId();
    const spec = MELEE_WEAPONS[toolId];
    // Locate equipped/inventory melee slot so edge sharpness & durability genuinely affect combat
    const activeSlot = this.hotbarWheel[this.activeHotbarIndex];
    const invSlot =
      activeSlot?.kind === 'melee'
        ? this.inventory.slots.find((s) => s?.category === 'melee' && s.meleeId === toolId)
        : undefined;
    const sharpness01 = invSlot?.conditionMeta?.edgeSharpness ?? 1.0;
    const durPct =
      invSlot?.conditionMeta && typeof invSlot.conditionMeta.durability === 'number' && invSlot.conditionMeta.maxDurability
        ? (invSlot.conditionMeta.durability / Math.max(1, invSlot.conditionMeta.maxDurability)) * 100
        : 100;

    const previewOutcome = resolveLiveMeleeAttack({
      toolId,
      expansionItemId: invSlot?.expansionItemId,
      heavyPowerSwing: heavyCleave,
      edgeSharpness01: sharpness01,
      durabilityPct: durPct,
      targetDistanceM: 0.5,
    });
    const staminaCost = previewOutcome.staminaCost;
    if (this.player.bio.stamina < staminaCost * 0.5 && this.playMode !== 'creative') return;

    this.player.bio.stamina = Math.max(0, this.player.bio.stamina - staminaCost * 0.7);
    this.meleeCooldown = spec.swingSec;
    this.swingAnimTimer = 0.28;
    this.swingCamDuration = heavyCleave ? 0.44 : 0.33;
    this.swingCamTimer = this.swingCamDuration;
    this.swingCamHeavy = heavyCleave;
    this.swingCamDir = heavyCleave ? 1 : -this.swingCamDir;
    this.viewmodel.triggerSwing(heavyCleave);
    this.audio.playMeleeCleave();
    this.trauma = Math.min(1, this.trauma + (heavyCleave ? 0.14 : 0.06));

    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.getLeanedEyePos(_eye);
    const fwd = _fwd;
    const eye = _eye;

    this.soundStimuli.push({ x: eye.x, y: eye.y, z: eye.z, db: previewOutcome.noiseDb, age: 0 });

    // Match melee reach reliably to visual weapon length (+0.38m clearance for body radius)
    const reach = spec.reachM + 0.38 + (heavyCleave ? 0.38 : 0);
    const maxHits = previewOutcome.maxTargets;
    const damageScale = 1 + this.skills.zombies.level * 0.06;
    const dmg = previewOutcome.damage * damageScale;

    let hitCount = 0;
    let totalEdgeWear = 0;
    let totalDurWear = 0;
    let anyLungeStopped = false;

    // 0. Check remote PvP survivors in melee arc
    if (this.mpClient?.getStatus() === 'connected') {
      this.checkPvpHit(eye, fwd, reach + 0.4, dmg * 0.72);
    }

    // 1. Check infected targets in cleave arc (supports window-slat thrusting & lunge blocking!)
    for (const inf of this.infected) {
      if (!inf.alive || hitCount >= maxHits) continue;
      const ty = inf.y + (inf.archetype === 'crawler' ? 0.35 : 1.15);
      const dx = inf.x - eye.x;
      const dy = ty - eye.y;
      const dz = inf.z - eye.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > reach + 0.35) continue;
      const dot = dist > 0.01 ? (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist : 1;
      if (dot < (heavyCleave ? 0.38 : 0.65)) continue;
      if (!this.hasClearLineOfSight(eye.x, eye.y, eye.z, inf.x, ty, inf.z)) continue;

      const isLunging =
        inf.state === 'windup' ||
        inf.archetype === 'fresh_sprinter' ||
        inf.archetype === 'uranium_ghoul';
      const hitOutcome = resolveLiveMeleeAttack({
        toolId,
        expansionItemId: invSlot?.expansionItemId,
        heavyPowerSwing: heavyCleave,
        edgeSharpness01: sharpness01,
        durabilityPct: durPct,
        targetDistanceM: Math.max(0.2, dist - 0.35),
        targetIsLunging: isLunging,
      });

      const zone = dy > 0.12 ? 'head' : 'torso';
      const ke = hitOutcome.damage * damageScale * 22 * (hitOutcome.lungeStopped ? 1.35 : 1.0);
      const meleeGoreCapable = isGoreCapableWeapon({ meleeId: toolId, heavyCleave, damage: hitOutcome.damage * damageScale });
      const res = applyInfectedBallisticHit(inf, zone, ke, 2, fwd.x, fwd.z, this.player.x, this.player.z, this.infected, meleeGoreCapable);
      if (hitOutcome.lungeStopped) {
        anyLungeStopped = true;
        inf.vx = fwd.x * 5.2;
        inf.vz = fwd.z * 5.2;
        inf.stumbleTimer = Math.max(inf.stumbleTimer ?? 0, 0.65);
        this.audio.playLungeBlock();
      } else if (heavyCleave && Math.random() < hitOutcome.crippleChance) {
        inf.stumbleTimer = Math.max(inf.stumbleTimer ?? 0, 0.45);
      }
      if (this.mpClient?.getStatus() === 'connected') {
        this.mpClient.send({ type: 'ai_damage', kind: 'infected', id: inf.id, damage: res.damageDealt });
      }
      this.spawnBloodSplatterBurst(inf.x, inf.y + (zone === 'head' ? 1.52 : 1.08), inf.z, fwd.x, fwd.y, fwd.z, heavyCleave ? 14 : 9);
      if (meleeGoreCapable && res.goreLimb) {
        if (res.goreLimb === 'head') this.audio.playBoneCrunch(false);
        this.spawnGoreGib(inf.x, inf.y + (zone === 'head' ? 1.52 : 1.08), inf.z, fwd.x, Math.max(0.35, fwd.y + 0.35), fwd.z, res.goreLimb);
      } else if (meleeGoreCapable && (heavyCleave || res.killed)) {
        const goreKinds: Array<'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg'> =
          zone === 'head' ? ['head'] : ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
        const gKind = goreKinds[Math.floor(Math.random() * goreKinds.length)];
        if (gKind === 'head') this.audio.playBoneCrunch(false);
        this.spawnGoreGib(inf.x, inf.y + (zone === 'head' ? 1.52 : 1.08), inf.z, fwd.x, 0.42, fwd.z, gKind);
      }
      this.hitMarkerTimer = 0.2;
      this.hitstopTimer = Math.max(this.hitstopTimer, hitOutcome.lungeStopped ? 0.072 : heavyCleave ? 0.062 : 0.036);
      this.trauma = Math.min(1, this.trauma + (hitOutcome.lungeStopped ? 0.34 : heavyCleave ? 0.28 : 0.16));
      totalEdgeWear += hitOutcome.edgeWear;
      totalDurWear += hitOutcome.durabilityWear;
      hitCount++;
      const sfxProfile: 'blunt' | 'slash' | 'pierce' =
        hitOutcome.woundProfile === 'pierce'
          ? 'pierce'
          : hitOutcome.woundProfile === 'slash'
            ? 'slash'
            : 'blunt';
      this.audio.playMeleeWoundImpact(sfxProfile, heavyCleave);
      if (res.killed) {
        this.handleInfectedKilled(inf);
      } else {
        this.infectedRenderer.addWoundDecal(
          inf.id,
          zone,
          inf.x - fwd.x * 0.12,
          inf.y + (zone === 'head' ? 1.52 : 1.08),
          inf.z - fwd.z * 0.12,
          -fwd.x,
          0.12,
          -fwd.z,
          zone === 'head' ? 0.12 : 0.15,
        );
        this.playFleshImpact(inf.x, inf.y + (zone === 'head' ? 1.52 : 1.08), inf.z, heavyCleave ? 1.12 : 0.96);
      }
    }
    if (invSlot?.conditionMeta && hitCount > 0 && this.playMode !== 'creative') {
      const prevSharp = invSlot.conditionMeta.edgeSharpness ?? 1.0;
      invSlot.conditionMeta.edgeSharpness = Math.max(0.05, prevSharp - totalEdgeWear);
      const prevDur = invSlot.conditionMeta.durability ?? invSlot.conditionMeta.maxDurability ?? 100;
      invSlot.conditionMeta.durability = Math.max(0, prevDur - totalDurWear);
      if (prevSharp >= 0.35 && invSlot.conditionMeta.edgeSharpness < 0.35) {
        this.pushBanner(`${invSlot.name} edge is DULL — hone with a Limestone Whetstone!`);
      }
    }
    if (anyLungeStopped) {
      this.pushFeed('Braced polearm stopped lunge!');
    }

    // 2. Check raiders in cleave arc (voxel LOS occluded!)
    for (const r of this.raiders) {
      if (!r.alive || hitCount >= maxHits) continue;
      const ty = r.y + 1.1;
      const dx = r.x - eye.x;
      const dy = ty - eye.y;
      const dz = r.z - eye.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > reach + 0.35) continue;
      const dot = dist > 0.01 ? (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist : 1;
      if (dot < (heavyCleave ? 0.38 : 0.65)) continue;
      if (!this.hasClearLineOfSight(eye.x, eye.y, eye.z, r.x, ty, r.z)) continue;
      const res = applyRaiderHit(r, dy > 0.15 ? 'head' : 'torso', dmg * 20, fwd.x, fwd.z, this.world, { isMelee: true });
      if (this.mpClient?.getStatus() === 'connected') {
        this.mpClient.send({ type: 'ai_damage', kind: 'raider', id: r.id, damage: res.damageDealt });
      }
      if (res.blocked) {
        this.audio.playMeleeBlock(true);
        this.spawnParticles(r.x - fwd.x * 0.25, r.y + 1.25, r.z - fwd.z * 0.25, 8, 0xffe49c, 4.2, 0.04);
        this.pushFeed('Blocked! Raider deflected your strike.');
      } else {
        this.spawnBloodSplatterBurst(r.x, r.y + 1.1, r.z, fwd.x, fwd.y, fwd.z, heavyCleave ? 12 : 8);
      }
      const rMeleeGore = !res.blocked && isGoreCapableWeapon({ meleeId: toolId, heavyCleave, damage: dmg });
      if (rMeleeGore) {
        const rZoneHead = dy > 0.15;
        const rGoreKinds: Array<'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg'> =
          rZoneHead ? ['head'] : ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
        const rgKind = rGoreKinds[Math.floor(Math.random() * rGoreKinds.length)];
        r.severedLimbs ??= {};
        if (!r.severedLimbs[rgKind]) {
          const hits = (r.goreLimbHits ??= {});
          const evalRes = evaluateLimbDismemberment({
            targetKind: 'raider',
            meleeId: toolId,
            heavyCleave,
            damage: dmg * (heavyCleave ? 1.45 : 1.0),
            isCorpse: false,
            isKill: res.killed,
            priorLimbHits: hits[rgKind],
          });
          hits[rgKind] = evalRes.nextLimbHits;
          if (evalRes.severed) {
            r.severedLimbs[rgKind] = true;
            this.spawnGoreGib(r.x, r.y + (rZoneHead ? 1.52 : 1.08), r.z, fwd.x, 0.42, fwd.z, rgKind);
          }
        }
      }
      this.hitMarkerTimer = 0.2;
      this.hitstopTimer = Math.max(this.hitstopTimer, heavyCleave ? 0.058 : 0.034);
      this.trauma = Math.min(1, this.trauma + (res.blocked ? 0.08 : heavyCleave ? 0.26 : 0.15));
      hitCount++;
      if (res.killed) this.handleRaiderKilled(r);
    }

    // 2b. Check town/neutral survivors in cleave arc — stealth assassination, witnesses & town-wide aggro
    for (let ni = this.npcs.length - 1; ni >= 0; ni--) {
      const npc = this.npcs[ni];
      if (!npc.alive || hitCount >= maxHits) continue;
      const ty = npc.y + 1.05;
      const dx = npc.x - eye.x;
      const dy = ty - eye.y;
      const dz = npc.z - eye.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > reach + 0.35) continue;
      const dot = dist > 0.01 ? (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist : 1;
      if (dot < (heavyCleave ? 0.4 : 0.65)) continue;
      if (!this.hasClearLineOfSight(eye.x, eye.y, eye.z, npc.x, ty, npc.z)) continue;
      const nRig = this.npcRenderer.raycastEntityRig(npc.id, eye.x, eye.y, eye.z, fwd.x, fwd.y, fwd.z, reach + 0.6);
      const nIsHead = nRig ? nRig.zone === 'head' : dy > 0.15;
      const nLimb = nRig?.goreLimb ?? (nIsHead ? 'head' : 'leftArm');
      const npcBlocked = !nIsHead && (npc.blockingTimer ?? 0) > 0;
      const nMeleeGore = !npcBlocked && isGoreCapableWeapon({ meleeId: toolId, heavyCleave, damage: dmg });
      if (npcBlocked) {
        this.audio.playMeleeBlock(npc.role === 'sheriff' || npc.role === 'guard');
        this.spawnParticles(npc.x - fwd.x * 0.25, npc.y + 1.2, npc.z - fwd.z * 0.25, 6, 0xffe49c, 3.8, 0.04);
        this.pushFeed(`${npc.name} blocked your melee strike!`);
      } else if (npc.alive && !npcBlocked && Math.random() < 0.42) {
        npc.blockingTimer = 0.55 + Math.random() * 0.3;
      }
      this.applyStealthNpcAttack(
        npc,
        dmg * (heavyCleave ? 1.35 : 1.0) * (npcBlocked ? 0.36 : 1.0),
        nIsHead,
        nLimb,
        nMeleeGore,
        true,
        nRig ? nRig.hx : npc.x,
        nRig ? nRig.hy : ty,
        nRig ? nRig.hz : npc.z,
        fwd.x,
        fwd.y,
        fwd.z,
      );
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.034);
      this.trauma = Math.min(1, this.trauma + (npcBlocked ? 0.08 : 0.14));
      hitCount++;
    }

    // 3. Check animals in cleave arc (voxel LOS occluded!)
    for (const a of this.wildlife) {
      if (!a.alive || hitCount >= maxHits) continue;
      const ty = a.y + 0.6;
      const dx = a.x - eye.x;
      const dy = ty - eye.y;
      const dz = a.z - eye.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > reach + 0.4) continue;
      const dot = dist > 0.01 ? (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist : 1;
      if (dot < (heavyCleave ? 0.42 : 0.68)) continue;
      if (!this.hasClearLineOfSight(eye.x, eye.y, eye.z, a.x, ty, a.z)) continue;
      const res = applyAnimalHit(a, dmg * 20, eye.x, eye.z);
      this.spawnBloodSplatterBurst(a.x, a.y + 0.6, a.z, fwd.x, fwd.y, fwd.z, heavyCleave ? 10 : 7);
      this.hitMarkerTimer = 0.18;
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.028);
      this.trauma = Math.min(1, this.trauma + 0.12);
      hitCount++;
      if (res.killed) {
        this.pushFeed(`Felled ${ANIMAL_SPECS[a.species].label} — press [F] to skin/loot.`);
        addSkillXp(this.skills, 'hunting', 26);
      }
    }

    // 3b. Allow melee dismemberment on downed corpses (infected, raiders, NPCs, wildlife)
    if (hitCount === 0) {
      const cGore = isGoreCapableWeapon({ meleeId: toolId, heavyCleave, damage: dmg });
      if (cGore) {
        const corpseReach = reach + 0.7;
        for (const inf of this.infected) {
          if (inf.alive) continue;
          const dx = inf.x - eye.x;
          const dz = inf.z - eye.z;
          if (dx * dx + dz * dz > (corpseReach + 2.2) * (corpseReach + 2.2)) continue;
          const h = this.infectedRenderer.raycastEntityRig(inf.id, eye.x, eye.y, eye.z, fwd.x, fwd.y, fwd.z, corpseReach);
          if (!h) continue;
          this.spawnBloodSplatterBurst(h.hx, h.hy, h.hz, -fwd.x, 0.25, -fwd.z, 10);
          this.playFleshImpact(h.hx, h.hy, h.hz, 0.96);
          this.infectedRenderer.applyRagdollImpulse(inf.id, fwd.x * 2.2, 0.55, fwd.z * 2.2, h.zone);
          if (h.goreLimb) {
            inf.severedLimbs ??= {};
            if (!inf.severedLimbs[h.goreLimb]) {
              inf.severedLimbs[h.goreLimb] = true;
              if (h.goreLimb === 'head') this.audio.playBoneCrunch(false);
              this.spawnGoreGib(h.hx, h.hy, h.hz, fwd.x, 0.42, fwd.z, h.goreLimb);
            }
          }
          hitCount++;
          break;
        }
        if (hitCount === 0) {
          for (const r of this.raiders) {
            if (r.alive) continue;
            const dx = r.x - eye.x;
            const dz = r.z - eye.z;
            if (dx * dx + dz * dz > (corpseReach + 2.2) * (corpseReach + 2.2)) continue;
            const h = this.raiderRenderer.raycastEntityRig(r.id, eye.x, eye.y, eye.z, fwd.x, fwd.y, fwd.z, corpseReach);
            if (!h) continue;
            this.spawnBloodSplatterBurst(h.hx, h.hy, h.hz, -fwd.x, 0.25, -fwd.z, 10);
            this.playFleshImpact(h.hx, h.hy, h.hz, 0.96);
            this.raiderRenderer.applyRagdollImpulse(r.id, fwd.x * 2.2, 0.55, fwd.z * 2.2, h.zone);
            if (h.goreLimb) {
              r.severedLimbs ??= {};
              if (!r.severedLimbs[h.goreLimb]) {
                const hits = (r.goreLimbHits ??= {});
                const evalRes = evaluateLimbDismemberment({
                  targetKind: 'raider',
                  meleeId: toolId,
                  heavyCleave,
                  damage: dmg,
                  isCorpse: true,
                  priorLimbHits: hits[h.goreLimb],
                });
                hits[h.goreLimb] = evalRes.nextLimbHits;
                if (evalRes.severed) {
                  r.severedLimbs[h.goreLimb] = true;
                  this.spawnGoreGib(h.hx, h.hy, h.hz, fwd.x, 0.42, fwd.z, h.goreLimb);
                }
              }
            }
            hitCount++;
            break;
          }
        }
        if (hitCount === 0) {
          for (const npc of this.npcs) {
            if (npc.alive) continue;
            const dx = npc.x - eye.x;
            const dz = npc.z - eye.z;
            if (dx * dx + dz * dz > (corpseReach + 2.2) * (corpseReach + 2.2)) continue;
            const h = this.npcRenderer.raycastEntityRig(npc.id, eye.x, eye.y, eye.z, fwd.x, fwd.y, fwd.z, corpseReach);
            if (!h) continue;
            this.applyStealthNpcAttack(npc, dmg, h.zone === 'head', h.goreLimb, true, true, h.hx, h.hy, h.hz, fwd.x, fwd.y, fwd.z);
            hitCount++;
            break;
          }
        }
        if (hitCount === 0) {
          for (const a of this.wildlife) {
            if (a.alive || a.harvested) continue;
            const dx = a.x - eye.x;
            const dz = a.z - eye.z;
            if (dx * dx + dz * dz > (corpseReach + 2.5) * (corpseReach + 2.5)) continue;
            const h = this.wildlifeRenderer.raycastAnimalRig(a.id, eye.x, eye.y, eye.z, fwd.x, fwd.y, fwd.z, corpseReach);
            if (!h) continue;
            this.spawnBloodSplatterBurst(h.hx, h.hy, h.hz, -fwd.x, 0.25, -fwd.z, 9);
            this.playFleshImpact(h.hx, h.hy, h.hz, 0.94);
            this.wildlifeRenderer.applyRagdollImpulse(a.id, fwd.x * 2.0, 0.48, fwd.z * 2.0);
            if (h.goreLimb) {
              a.severedLimbs ??= {};
              if (!a.severedLimbs[h.goreLimb]) {
                const aSpec = ANIMAL_SPECS[a.species];
                const hits = (a.goreLimbHits ??= {});
                const evalRes = evaluateLimbDismemberment({
                  targetKind: 'wildlife',
                  meleeId: toolId,
                  heavyCleave,
                  damage: dmg,
                  isCorpse: true,
                  priorLimbHits: hits[h.goreLimb],
                  toughnessScale: Math.max(0.55, Math.min(1.75, 0.55 + aSpec.bodyRadius * 1.4)),
                });
                hits[h.goreLimb] = evalRes.nextLimbHits;
                if (evalRes.severed) {
                  a.severedLimbs[h.goreLimb] = true;
                  this.spawnGoreGib(h.hx, h.hy, h.hz, fwd.x, 0.38, fwd.z, h.goreLimb);
                }
              }
            }
            hitCount++;
            break;
          }
        }
      }
    }

    // 4. Vehicle hit (melee strikes dent metal cars with decals, spark/metal burst & SFX!)
    if (hitCount === 0 && this.checkShotHitVehicle(eye, fwd, reach + 0.55, Math.max(12, dmg * (heavyCleave ? 26 : 18)), 'melee')) {
      this.hitstopTimer = Math.max(this.hitstopTimer, heavyCleave ? 0.044 : 0.024);
      this.trauma = Math.min(1, this.trauma + (heavyCleave ? 0.2 : 0.12));
      hitCount++;
    }

    // 5. Voxel hit (explosive barrel, instant fragile break, OR HL2-style melee impact decal/sparks/SFX on any solid block!)
    const vox = this.world.raycast(eye.x, eye.y, eye.z, fwd.x, fwd.y, fwd.z, reach + 0.4, true, false);
    if (vox && hitCount === 0) {
      if (vox.blockId === BLOCK_IDS.EXPLOSIVE_FUEL_BARREL) {
        this.triggerBarrelExplosion(vox.vx, vox.vy, vox.vz);
      } else {
        const tr = getBlockTrait(vox.blockId);
        if (tr && (tr.isFoliage || tr.isGlass || tr.isCrop || tr.isPickupNode)) {
          this.breakVoxelAndCollect(vox.vx, vox.vy, vox.vz, vox.blockId, toolId);
        } else {
          const matKind = classifyBlockMaterial(vox.blockId);
          this.decalManager.spawnImpactDecal(vox.hitX, vox.hitY, vox.hitZ, vox.nx, vox.ny, vox.nz, matKind, true);
          if (matKind === 'wood') {
            this.spawnWoodChipBurstAt(vox.hitX, vox.hitY, vox.hitZ, vox.nx, vox.ny, vox.nz, vox.blockId, 'melee');
          } else {
            this.spawnMaterialBurst(vox.hitX, vox.hitY, vox.hitZ, matKind, 'melee');
          }
          this.audio.playMaterialImpact(matKind, 'melee');
        }
      }
    }
  }

  private getAvailableBlockCount(blockId: number): number {
    if (this.playMode === 'creative') return MAX_BUILD_DRAG_BLOCKS;
    const blkCode = `block_${blockId}`;
    return this.inventory.slots.reduce((acc, s) => acc + (s?.code === blkCode ? s.quantity : 0), 0);
  }

  private beginBuildDrag(mode: BuildDragMode, blockId: number): void {
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.getLeanedEyePos(_eye);
    const hit = this.world.raycast(_eye.x, _eye.y, _eye.z, _fwd.x, _fwd.y, _fwd.z, 6.8, false, false);
    if (!hit || (hit.nx === 0 && hit.ny === 0 && hit.nz === 0)) return;
    const px = hit.vx + hit.nx;
    const py = hit.vy + hit.ny;
    const pz = hit.vz + hit.nz;
    if (!this.world.inBounds(px, py, pz)) return;
    if (this.getAvailableBlockCount(blockId) <= 0) {
      this.pushFeed('No remaining blocks of that type in backpack.');
      return;
    }
    this.buildDragMode = mode;
    this.buildDragStart = [px, py, pz];
    this.buildDragNormal = [hit.nx, hit.ny, hit.nz];
    this.buildDragBlockId = blockId;
    this.buildDragPreviewCoords = [[px, py, pz]];
    this.buildLastDragBanner = '';
    const modeLabel = mode === 'line' ? 'LINE DRAW' : mode === 'floor' ? 'FLOOR DRAG' : 'WALL DRAG';
    this.pushBanner(`${modeLabel} · Release RMB to place · Esc/LMB cancel`);
  }

  private cancelBuildDrag(): void {
    this.buildDragMode = 'none';
    this.buildDragStart = null;
    this.buildDragPreviewCoords = [];
    this.buildLastDragBanner = '';
    this.buildGhostInstanced.count = 0;
    this.buildGhostInstanced.visible = false;
    this.buildWireframe.visible = false;
    this.buildGhostGroup.visible = false;
  }

  private computeBuildDragEnd(): VoxelCoord {
    const start = this.buildDragStart!;
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.getLeanedEyePos(_eye);

    // Strictly horizontal plane projection for floor_drag so slopes/walls NEVER warp a floor into a wall!
    if (this.buildDragMode === 'floor') {
      const planeY = (start[1] + 0.5) * VOXEL_SIZE;
      if (Math.abs(_fwd.y) > 1e-4) {
        const t = (planeY - _eye.y) / _fwd.y;
        if (t > 0.2 && t <= 22.0) {
          const ex = Math.floor((_eye.x + _fwd.x * t) / VOXEL_SIZE);
          const ez = Math.floor((_eye.z + _fwd.z * t) / VOXEL_SIZE);
          return [
            start[0] + Math.max(-18, Math.min(18, ex - start[0])),
            start[1],
            start[2] + Math.max(-18, Math.min(18, ez - start[2])),
          ];
        }
      }
      return start;
    }

    const hit = this.world.raycast(_eye.x, _eye.y, _eye.z, _fwd.x, _fwd.y, _fwd.z, 18.0, false, false);
    if (hit && (hit.nx !== 0 || hit.ny !== 0 || hit.nz !== 0)) {
      const tx = hit.vx + hit.nx;
      const ty = hit.vy + hit.ny;
      const tz = hit.vz + hit.nz;
      const dx = Math.max(-18, Math.min(18, tx - start[0]));
      const dy = Math.max(-18, Math.min(18, ty - start[1]));
      const dz = Math.max(-18, Math.min(18, tz - start[2]));
      return [start[0] + dx, start[1] + dy, start[2] + dz];
    }
    // Virtual plane projection when dragging out into open sky or across a gap
    const anchorX = (start[0] + 0.5) * VOXEL_SIZE;
    const anchorY = (start[1] + 0.5) * VOXEL_SIZE;
    const anchorZ = (start[2] + 0.5) * VOXEL_SIZE;
    let pnx = 0;
    let pny = 1;
    let pnz = 0;
    if (Math.abs(_fwd.y) < 0.35 || this.buildDragMode === 'wall') {
      const hLen = Math.hypot(_fwd.x, _fwd.z);
      if (hLen > 1e-4) {
        pnx = _fwd.x / hLen;
        pny = 0;
        pnz = _fwd.z / hLen;
      }
    }
    const denom = _fwd.x * pnx + _fwd.y * pny + _fwd.z * pnz;
    if (Math.abs(denom) > 1e-4) {
      const t = ((anchorX - _eye.x) * pnx + (anchorY - _eye.y) * pny + (anchorZ - _eye.z) * pnz) / denom;
      if (t > 0.25 && t <= 20.0) {
        const ex = Math.floor((_eye.x + _fwd.x * t) / VOXEL_SIZE);
        const ey = Math.floor((_eye.y + _fwd.y * t) / VOXEL_SIZE);
        const ez = Math.floor((_eye.z + _fwd.z * t) / VOXEL_SIZE);
        return [
          start[0] + Math.max(-18, Math.min(18, ex - start[0])),
          start[1] + Math.max(-18, Math.min(18, ey - start[1])),
          start[2] + Math.max(-18, Math.min(18, ez - start[2])),
        ];
      }
    }
    return start;
  }

  private canBuildReplaceBlock(blockId: number): boolean {
    if (blockId === BLOCK_IDS.AIR) return true;
    const tr = getBlockTrait(blockId);
    if (!tr) return false;
    return Boolean(
      tr.isFoliage ||
      tr.isPickupNode ||
      tr.isCrop ||
      tr.isBurntCrop ||
      tr.isLiquid ||
      blockId === BLOCK_IDS.GROUND_ROCK_NODE ||
      blockId === BLOCK_IDS.FALLEN_BRANCH_NODE
    );
  }

  private isVoxelBlockedByPlayer(px: number, py: number, pz: number): boolean {
    const wx = (px + 0.5) * VOXEL_SIZE;
    const wy = py * VOXEL_SIZE;
    const wz = (pz + 0.5) * VOXEL_SIZE;
    return Math.hypot(wx - this.player.x, wz - this.player.z) < 0.34 && wy >= this.player.y - 0.05 && wy < this.player.y + 1.5;
  }

  private commitBuildDrag(): void {
    const mode = this.buildDragMode;
    const coords = this.buildDragPreviewCoords;
    const blockId = this.buildDragBlockId;
    this.buildDragMode = 'none';
    this.buildDragStart = null;
    this.buildDragPreviewCoords = [];
    this.buildLastDragBanner = '';
    this.buildGhostInstanced.count = 0;
    this.buildGhostInstanced.visible = false;
    if (mode === 'none' || coords.length === 0) return;

    const blkCode = `block_${blockId}`;
    let remaining = this.getAvailableBlockCount(blockId);
    if (remaining <= 0) {
      this.pushFeed('No remaining blocks of that type in backpack.');
      return;
    }

    let placedCount = 0;
    let lastX = 0;
    let lastY = 0;
    let lastZ = 0;
    const batchEntries: BlockEditEntry[] = [];
    const netDragBatch: NetVoxelDelta[] = [];
    for (let i = 0; i < coords.length && remaining > 0; i++) {
      const [px, py, pz] = coords[i];
      if (!this.world.inBounds(px, py, pz)) continue;
      const existingId = this.world.getBlock(px, py, pz);
      if (!this.canBuildReplaceBlock(existingId)) continue;
      if (this.isVoxelBlockedByPlayer(px, py, pz)) continue;
      this.world.setBlock(px, py, pz, blockId, true);
      this.world.markPlayerPlaced(px, py, pz);
      netDragBatch.push({ vx: px, vy: py, vz: pz, blockId });
      batchEntries.push({ vx: px, vy: py, vz: pz, prevBlockId: existingId, nextBlockId: blockId });
      placedCount++;
      if (this.playMode !== 'creative') remaining--;
      lastX = (px + 0.5) * VOXEL_SIZE;
      lastY = (py + 0.5) * VOXEL_SIZE;
      lastZ = (pz + 0.5) * VOXEL_SIZE;
    }
    this.recordVoxelBatch(netDragBatch);

    if (placedCount === 0) return;
    recordBuildBatch(this.buildHistory, batchEntries, `${mode} (${placedCount})`, blockId);
    if (this.playMode !== 'creative') {
      removeItemCodeFromGrid(this.inventory.slots, blkCode, placedCount);
    }
    const placeMat = classifyBlockMaterial(blockId);
    this.spawnMaterialBurst(lastX, lastY, lastZ, placeMat, 'place');
    this.audio.playMaterialImpact(placeMat, 'place');
    if (placedCount > 1) {
      this.pushFeed(`Placed ${placedCount} blocks (${mode === 'line' ? 'line' : mode === 'floor' ? 'floor' : 'wall'}).`);
    }
    this.rebuildHotbarWheel();
    this.remeshAllDirtySubchunks(4.5);
    this.emitHud();
  }

  private updateBlockPreviewAndCracks(): void {
    const active = this.hotbarWheel[this.activeHotbarIndex];
    const isHoldingBlock = active?.kind === 'block' && active.blockId !== undefined;
    if (!isHoldingBlock || this.mountedBikeId !== null || this.mountedKayakId !== null || this.mode !== 'playing' || this.externalModalOpen || Boolean(this.openLootTarget)) {
      this.buildWireframe.visible = false;
      this.buildGhostGroup.visible = false;
      if (this.buildDragMode !== 'none') this.cancelBuildDrag();
      else this.buildGhostInstanced.visible = false;
      return;
    }

    // Active Shift-wall / Alt-line drag preview via single-draw-call InstancedMesh
    if (this.buildDragMode !== 'none' && this.buildDragStart) {
      if (this.buildDragBlockId !== active.blockId) {
        this.cancelBuildDrag();
        return;
      }
      const end = this.computeBuildDragEnd();
      const coords =
        this.buildDragMode === 'line'
          ? computeVoxelLine(this.buildDragStart, end, MAX_BUILD_DRAG_BLOCKS)
          : this.buildDragMode === 'floor'
            ? computeVoxelFloor(this.buildDragStart, end, MAX_BUILD_DRAG_BLOCKS)
            : computeVoxelWall(
                this.buildDragStart,
                end,
                this.buildDragNormal,
                MAX_BUILD_DRAG_BLOCKS,
                this.buildWandMode === 'wall_drag' ? Math.max(2, this.buildWallScale) : 0,
              );
      this.buildDragPreviewCoords = coords;
      const stock = this.getAvailableBlockCount(this.buildDragBlockId);
      let validCount = 0;
      const n = Math.min(coords.length, MAX_BUILD_DRAG_BLOCKS);
      for (let i = 0; i < n; i++) {
        const [cx, cy, cz] = coords[i];
        const canPlace =
          this.world.inBounds(cx, cy, cz) &&
          this.canBuildReplaceBlock(this.world.getBlock(cx, cy, cz)) &&
          !this.isVoxelBlockedByPlayer(cx, cy, cz) &&
          validCount < stock;
        if (canPlace) validCount++;
        _tmpMat4.makeTranslation((cx + 0.5) * VOXEL_SIZE, (cy + 0.5) * VOXEL_SIZE, (cz + 0.5) * VOXEL_SIZE);
        this.buildGhostInstanced.setMatrixAt(i, _tmpMat4);
        _tmpColor.setHex(canPlace ? 0x7bc96f : 0xd95b52);
        this.buildGhostInstanced.setColorAt(i, _tmpColor);
      }
      this.buildGhostInstanced.count = n;
      this.buildGhostInstanced.instanceMatrix.needsUpdate = true;
      if (this.buildGhostInstanced.instanceColor) {
        this.buildGhostInstanced.instanceColor.needsUpdate = true;
      }
      this.buildGhostInstanced.visible = n > 0;
      this.buildWireframe.visible = false;
      this.buildGhostGroup.visible = false;
      const label = `${this.buildDragMode === 'line' ? 'LINE' : this.buildDragMode === 'floor' ? 'FLOOR' : 'WALL'} · ${validCount}/${coords.length}`;
      if (label !== this.buildLastDragBanner) {
        this.buildLastDragBanner = label;
        this.pushBanner(label);
      }
      return;
    }

    this.buildGhostInstanced.visible = false;

    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.getLeanedEyePos(_eye);
    const lookHit = this.world.raycast(_eye.x, _eye.y, _eye.z, _fwd.x, _fwd.y, _fwd.z, 6.8, false, true);
    if (lookHit && getBlockTrait(lookHit.blockId)?.isLadder) {
      const ln = this.world.getLadderWallNormal(lookHit.vx, lookHit.vy, lookHit.vz) ?? { nx: 0, nz: 1 };
      const thick = 0.12;
      const sx = ln.nx !== 0 ? thick / VOXEL_SIZE : 1.02;
      const sz = ln.nz !== 0 ? thick / VOXEL_SIZE : 1.02;
      const cx = (lookHit.vx + 0.5) * VOXEL_SIZE - ln.nx * (VOXEL_SIZE - thick) * 0.5;
      const cy = (lookHit.vy + 0.5) * VOXEL_SIZE;
      const cz = (lookHit.vz + 0.5) * VOXEL_SIZE - ln.nz * (VOXEL_SIZE - thick) * 0.5;
      this.buildWireframe.scale.set(sx, 1.02, sz);
      this.buildWireframe.position.set(cx, cy, cz);
      this.buildWireframe.visible = true;
      this.buildGhostGroup.visible = false;
      return;
    }
    this.buildWireframe.scale.set(1, 1, 1);

    const hit = this.world.raycast(_eye.x, _eye.y, _eye.z, _fwd.x, _fwd.y, _fwd.z, 6.8, false, false);
    if (!hit || (hit.nx === 0 && hit.ny === 0 && hit.nz === 0)) {
      this.buildWireframe.visible = false;
      this.buildGhostGroup.visible = false;
      return;
    }

    const px = hit.vx + hit.nx;
    const py = hit.vy + hit.ny;
    const pz = hit.vz + hit.nz;
    const blockId = active.blockId!;

    // Highlight exact adjacent placement grid cell (or thin wall-hugging ladder outline!)
    this.buildWireframe.visible = true;
    if (getBlockTrait(blockId)?.isLadder) {
      if (hit.ny === 0 && hit.nx * hit.nx + hit.nz * hit.nz === 1) {
        const thick = 0.12;
        this.buildWireframe.scale.set(hit.nx !== 0 ? thick / VOXEL_SIZE : 1.02, 1.02, hit.nz !== 0 ? thick / VOXEL_SIZE : 1.02);
        this.buildWireframe.position.set(
          (px + 0.5) * VOXEL_SIZE - hit.nx * (VOXEL_SIZE - thick) * 0.5,
          (py + 0.5) * VOXEL_SIZE,
          (pz + 0.5) * VOXEL_SIZE - hit.nz * (VOXEL_SIZE - thick) * 0.5,
        );
      } else {
        this.buildWireframe.visible = false;
      }
    } else {
      this.buildWireframe.position.set((px + 0.5) * VOXEL_SIZE, (py + 0.5) * VOXEL_SIZE, (pz + 0.5) * VOXEL_SIZE);
    }

    if (blockId === BLOCK_IDS.VAULT_TRAPDOOR_CLOSED || blockId === BLOCK_IDS.WOOD_TRAPDOOR_CLOSED) {
      const cells = this.findTrapdoor2x2Placement(px, py, pz);
      const valid = cells !== null;
      const previewCells = cells ?? [
        [px, py, pz],
        [px + 1, py, pz],
        [px, py, pz + 1],
        [px + 1, py, pz + 1],
      ];
      this.buildGhostGroup.visible = true;
      for (let i = 0; i < this.buildGhostMeshes.length; i++) {
        const m = this.buildGhostMeshes[i];
        if (i < previewCells.length) {
          const [cx, cy, cz] = previewCells[i];
          m.visible = true;
          m.material = valid ? this.buildGhostMatValid : this.buildGhostMatBlocked;
          m.position.set((cx + 0.5) * VOXEL_SIZE, (cy + 0.5) * VOXEL_SIZE, (cz + 0.5) * VOXEL_SIZE);
        } else {
          m.visible = false;
        }
      }
      this.buildWireframe.visible = false;
    } else if (this.buildWandMode !== 'single' && !getDoorFamily(blockId) && !isWorkbenchBlock(blockId)) {
      const matchingFace =
        this.buildWandMode === 'wand_ext'
          ? this.findMatchingFaceVoxels(hit.vx, hit.vy, hit.vz, [hit.nx, hit.ny, hit.nz], MAX_BUILD_DRAG_BLOCKS)
          : undefined;
      const wandCoords = computeWandPreviewCoords(
        this.buildWandMode,
        [px, py, pz],
        [hit.nx, hit.ny, hit.nz],
        matchingFace,
        MAX_BUILD_DRAG_BLOCKS,
        this.buildWallScale,
        this.player.yaw,
      );
      this.buildWandPreviewCoords = wandCoords;
      const stock = this.getAvailableBlockCount(blockId);
      let validCount = 0;
      const n = Math.min(wandCoords.length, MAX_BUILD_DRAG_BLOCKS);
      for (let i = 0; i < n; i++) {
        const [cx, cy, cz] = wandCoords[i];
        const canPlace =
          this.world.inBounds(cx, cy, cz) &&
          this.canBuildReplaceBlock(this.world.getBlock(cx, cy, cz)) &&
          !this.isVoxelBlockedByPlayer(cx, cy, cz) &&
          validCount < stock;
        if (canPlace) validCount++;
        _tmpMat4.makeTranslation((cx + 0.5) * VOXEL_SIZE, (cy + 0.5) * VOXEL_SIZE, (cz + 0.5) * VOXEL_SIZE);
        this.buildGhostInstanced.setMatrixAt(i, _tmpMat4);
        _tmpColor.setHex(canPlace ? 0x4ee87a : 0xe84848);
        this.buildGhostInstanced.setColorAt(i, _tmpColor);
      }
      this.buildGhostInstanced.count = n;
      this.buildGhostInstanced.instanceMatrix.needsUpdate = true;
      if (this.buildGhostInstanced.instanceColor) {
        this.buildGhostInstanced.instanceColor.needsUpdate = true;
      }
      this.buildGhostInstanced.visible = n > 0;
      this.buildGhostGroup.visible = false;
      this.buildWireframe.visible = n === 0;
    } else {
      this.buildWandPreviewCoords = [];
      this.buildGhostGroup.visible = false;
    }
  }

  private findMatchingFaceVoxels(
    startVx: number,
    startVy: number,
    startVz: number,
    normal: [number, number, number],
    maxCount = 24,
  ): Array<[number, number, number]> {
    const targetId = this.world.getBlock(startVx, startVy, startVz);
    if (targetId === BLOCK_IDS.AIR) return [];
    const [nx, ny, nz] = normal;
    const dirs: Array<[number, number, number]> =
      ny !== 0
        ? [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]
        : nx !== 0
          ? [[0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
          : [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
    const out: Array<[number, number, number]> = [];
    const visited = new Set<string>();
    const queue: Array<[number, number, number]> = [[startVx, startVy, startVz]];
    visited.add(`${startVx},${startVy},${startVz}`);
    while (queue.length > 0 && out.length < maxCount) {
      const [vx, vy, vz] = queue.shift()!;
      const fx = vx + nx;
      const fy = vy + ny;
      const fz = vz + nz;
      if (!this.world.inBounds(fx, fy, fz)) continue;
      if (this.world.getBlock(fx, fy, fz) !== BLOCK_IDS.AIR) continue;
      out.push([vx, vy, vz]);
      for (const [dx, dy, dz] of dirs) {
        const ax = vx + dx;
        const ay = vy + dy;
        const az = vz + dz;
        const key = `${ax},${ay},${az}`;
        if (visited.has(key)) continue;
        visited.add(key);
        if (!this.world.inBounds(ax, ay, az)) continue;
        if (this.world.getBlock(ax, ay, az) !== targetId) continue;
        queue.push([ax, ay, az]);
      }
    }
    return out;
  }

  private findTrapdoor2x2Placement(px: number, py: number, pz: number): Array<[number, number, number]> | null {
    // Try all 4 corner alignments containing (px, py, pz) to seat cleanly inside an exact 2x2 floor/ceiling hole
    const offsets: Array<[number, number]> = [[0, 0], [-1, 0], [0, -1], [-1, -1]];
    for (const [ox, oz] of offsets) {
      const bx = px + ox;
      const bz = pz + oz;
      const cells: Array<[number, number, number]> = [
        [bx, py, bz],
        [bx + 1, py, bz],
        [bx, py, bz + 1],
        [bx + 1, py, bz + 1],
      ];
      let allAir = true;
      for (const [cx, cy, cz] of cells) {
        if (!this.world.inBounds(cx, cy, cz) || this.world.getBlock(cx, cy, cz) !== BLOCK_IDS.AIR) {
          allAir = false;
          break;
        }
      }
      if (!allAir) continue;
      // Require solid rim framing at least 2 opposite edges of the 2x2 opening so trapdoors only sit inside a 2x2 hole
      let solidEdges = 0;
      if (this.world.isSolid(bx - 1, py, bz) && this.world.isSolid(bx - 1, py, bz + 1)) solidEdges++;
      if (this.world.isSolid(bx + 2, py, bz) && this.world.isSolid(bx + 2, py, bz + 1)) solidEdges++;
      if (this.world.isSolid(bx, py, bz - 1) && this.world.isSolid(bx + 1, py, bz - 1)) solidEdges++;
      if (this.world.isSolid(bx, py, bz + 2) && this.world.isSolid(bx + 1, py, bz + 2)) solidEdges++;
      if (solidEdges >= 2) return cells;
    }
    return null;
  }

  private findAimedWorkbench(maxDist = 3.8): { wb: PlacedWorkbench; dist: number; hitX: number; hitY: number; hitZ: number } | null {
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.getLeanedEyePos(_eye);
    let best: { wb: PlacedWorkbench; dist: number; hitX: number; hitY: number; hitZ: number } | null = null;
    for (let i = 0; i < this.placedWorkbenches.length; i++) {
      const wb = this.placedWorkbenches[i];
      const colliders = WorkbenchSceneRenderer.buildColliders([wb]);
      for (const box of colliders) {
        let tMin = 0;
        let tMax = best ? Math.min(best.dist, maxDist) : maxDist;
        const slab = (ro: number, rd: number, mn: number, mx: number): boolean => {
          if (Math.abs(rd) < 1e-6) return ro >= mn && ro <= mx;
          let t1 = (mn - ro) / rd;
          let t2 = (mx - ro) / rd;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tMin = Math.max(tMin, t1);
          tMax = Math.min(tMax, t2);
          return tMin <= tMax;
        };
        if (
          slab(_eye.x, _fwd.x, box.minX, box.maxX) &&
          slab(_eye.y, _fwd.y, box.minY, box.maxY) &&
          slab(_eye.z, _fwd.z, box.minZ, box.maxZ) &&
          tMin >= 0 &&
          (!best || tMin < best.dist)
        ) {
          best = {
            wb,
            dist: tMin,
            hitX: _eye.x + _fwd.x * tMin,
            hitY: _eye.y + _fwd.y * tMin,
            hitZ: _eye.z + _fwd.z * tMin,
          };
        }
      }
    }
    return best;
  }

  private stepProgressiveBlockMining(dt: number): void {
    this.updateBlockPreviewAndCracks();

    const active = this.hotbarWheel[this.activeHotbarIndex];
    // Smooth Minecraft-style hold-right-click repeat for single-block placement
    if (
      this.mouseRightDown &&
      this.buildDragMode === 'none' &&
      active?.kind === 'block' &&
      active.blockId !== undefined &&
      this.mountedBikeId === null &&
      this.mountedKayakId === null
    ) {
      this.buildPlaceRepeatTimer -= dt;
      if (this.buildPlaceRepeatTimer <= 0) {
        const isSpecialMulti =
          active.blockId === BLOCK_IDS.VAULT_TRAPDOOR_CLOSED ||
          active.blockId === BLOCK_IDS.WOOD_TRAPDOOR_CLOSED ||
          Boolean(getDoorFamily(active.blockId)) ||
          isWorkbenchBlock(active.blockId);
        if (!isSpecialMulti) {
          this.tryPlaceSelectedBlock(true);
        }
        this.buildPlaceRepeatTimer = 0.14;
      }
    }

    const isMiningSlot =
      active &&
      ((this.playMode === 'creative' && (active.kind === 'empty_hand' || active.kind === 'block')) ||
        (this.playMode !== 'creative' && (active.kind === 'melee' || active.kind === 'empty_hand' || active.kind === 'block')));
    if (!this.mouseLeftDown || !isMiningSlot || this.isDrawingBow || this.player.isSwimming || this.mountedBikeId !== null || this.mountedKayakId !== null) {
      this.miningTargetKey = null;
      this.miningElapsed = 0;
      this.miningBlockName = null;
      this.crackOverlayMesh.visible = false;
      return;
    }

    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.getLeanedEyePos(_eye);
    const voxHit = this.world.raycast(_eye.x, _eye.y, _eye.z, _fwd.x, _fwd.y, _fwd.z, 3.8, true, true);
    const benchHit = this.findAimedWorkbench(3.8);
    const hit =
      benchHit && (!voxHit || benchHit.dist < voxHit.distanceM)
        ? {
            vx: benchHit.wb.vx,
            vy: benchHit.wb.vy,
            vz: benchHit.wb.vz,
            blockId: this.world.getBlock(benchHit.wb.vx, benchHit.wb.vy, benchHit.wb.vz),
            nx: 0,
            ny: 1,
            nz: 0,
            hitX: benchHit.hitX,
            hitY: benchHit.hitY,
            hitZ: benchHit.hitZ,
            distanceM: benchHit.dist,
          }
        : voxHit;

    if (!hit || hit.blockId === BLOCK_IDS.AIR) {
      this.miningTargetKey = null;
      this.miningElapsed = 0;
      this.miningBlockName = null;
      this.crackOverlayMesh.visible = false;
      return;
    }

    if (this.playMode !== 'creative' && this.world.isUnbreakableAt(hit.vx, hit.vy, hit.vz)) {
      this.miningTargetKey = null;
      this.miningElapsed = 0;
      this.miningBlockName = 'Unbreakable Bedrock';
      this.crackOverlayMesh.visible = false;
      return;
    }

    const toolId = this.getActiveMeleeId();
    // Creative mode: Minecraft-style hold throttle (0.25s) while rapid clicking breaks instantly per click
    if (this.playMode === 'creative') {
      this.crackOverlayMesh.visible = false;
      this.creativeBreakCooldown -= dt;
      if (this.creativeBreakCooldown <= 0) {
        this.breakVoxelAndCollect(hit.vx, hit.vy, hit.vz, hit.blockId, toolId);
        this.creativeBreakCooldown = 0.25;
      }
      this.miningTargetKey = null;
      this.miningElapsed = 0;
      this.miningBlockName = null;
      return;
    }

    const key = `${hit.vx},${hit.vy},${hit.vz}`;
    if (this.miningTargetKey !== key) {
      this.miningTargetKey = key;
      this.miningElapsed = 0;
      const gMining = computeGearStats(this.equippedGear, this.skills.endurance.level).miningSpeedMult;
      const treeLogs = getBlockTrait(hit.blockId)?.isTreeLog
        ? this.world.countConnectedTreeLogs(hit.vx, hit.vy, hit.vz, hit.blockId)
        : 1;
      const baseSec = getBlockBreakTimeSec(hit.blockId, toolId, this.skills.woodcutting.level, treeLogs);
      this.miningTotalSec = Math.max(0.08, baseSec / Math.max(0.25, gMining));
      const bName = getBlockCatalogItem(hit.blockId)?.name ?? 'Block';
      this.miningBlockName = treeLogs > 2 ? `${bName} (${treeLogs}-log tree)` : bName;
    }

    this.miningElapsed += dt;

    // Update 4-stage procedural crack overlay directly on the aimed face (offset slightly along normal)
    const progress = Math.max(0, Math.min(0.999, this.miningElapsed / Math.max(0.05, this.miningTotalSec)));
    const stageIdx = Math.min(3, Math.floor(progress * 4));
    if (stageIdx !== this.lastCrackStageIdx) {
      this.lastCrackStageIdx = stageIdx;
      this.crackOverlayMat.map = this.crackOverlayTextures[stageIdx];
    }
    const cx = (hit.vx + 0.5) * VOXEL_SIZE + hit.nx * (VOXEL_SIZE * 0.5 + 0.004);
    const cy = (hit.vy + 0.5) * VOXEL_SIZE + hit.ny * (VOXEL_SIZE * 0.5 + 0.004);
    const cz = (hit.vz + 0.5) * VOXEL_SIZE + hit.nz * (VOXEL_SIZE * 0.5 + 0.004);
    this.crackOverlayMesh.position.set(cx, cy, cz);
    if (hit.nx > 0) this.crackOverlayMesh.rotation.set(0, Math.PI * 0.5, 0);
    else if (hit.nx < 0) this.crackOverlayMesh.rotation.set(0, -Math.PI * 0.5, 0);
    else if (hit.ny > 0) this.crackOverlayMesh.rotation.set(-Math.PI * 0.5, 0, 0);
    else if (hit.ny < 0) this.crackOverlayMesh.rotation.set(Math.PI * 0.5, 0, 0);
    else if (hit.nz < 0) this.crackOverlayMesh.rotation.set(0, Math.PI, 0);
    else this.crackOverlayMesh.rotation.set(0, 0, 0);
    this.crackOverlayMesh.visible = true;

    // Handsaw push-pull audio OR pickaxe/axe mining chips
    if (toolId === 'handsaw') {
      this.sawingAudioAccum -= dt;
      if (this.sawingAudioAccum <= 0) {
        this.sawingAudioAccum = 0.34;
        this.audio.playHandsawStroke();
        this.soundStimuli.push({ x: hit.hitX, y: hit.hitY, z: hit.hitZ, db: 50, age: 0 });
      }
    } else {
      this.miningAudioAccum -= dt;
      if (this.miningAudioAccum <= 0) {
        this.miningAudioAccum = 0.28;
        const matKind = classifyBlockMaterial(hit.blockId);
        this.audio.playMaterialImpact(matKind, 'melee');
        if (matKind === 'wood') {
          this.spawnWoodChipBurstAt(hit.hitX, hit.hitY, hit.hitZ, hit.nx, hit.ny, hit.nz, hit.blockId, 'melee');
        } else {
          this.spawnMaterialBurst(hit.hitX, hit.hitY, hit.hitZ, matKind, 'melee');
        }
        this.soundStimuli.push({ x: hit.hitX, y: hit.hitY, z: hit.hitZ, db: 56, age: 0 });
      }
    }

    if (this.miningElapsed >= this.miningTotalSec) {
      this.breakVoxelAndCollect(hit.vx, hit.vy, hit.vz, hit.blockId, toolId);
      this.miningTargetKey = null;
      this.miningElapsed = 0;
      this.miningBlockName = null;
      this.crackOverlayMesh.visible = false;
    }
  }

  private tryBreakWorkbenchAt(hitVx: number, hitVy: number, hitVz: number): boolean {
    for (let i = 0; i < this.placedWorkbenches.length; i++) {
      const wb = this.placedWorkbenches[i];
      if (wb.vx === hitVx && wb.vy === hitVy && wb.vz === hitVz) {
        const benchBlockId =
          wb.kind === 'carpentry' ? BLOCK_IDS.CARPENTRY_BENCH
          : wb.kind === 'smithing' ? BLOCK_IDS.SMITHING_FORGE
          : wb.kind === 'reloading' ? BLOCK_IDS.RELOADING_BENCH
          : BLOCK_IDS.COOKING_HERBAL_BENCH;

        this.world.setBlock(wb.vx, wb.vy, wb.vz, BLOCK_IDS.AIR, true);
        this.world.clearPlayerPlaced(wb.vx, wb.vy, wb.vz);
        this.recordVoxelDelta(wb.vx, wb.vy, wb.vz, BLOCK_IDS.AIR);
        this.decalManager.removeDecalsAtVoxel(wb.vx, wb.vy, wb.vz);

        const ok = this.addItemOrDrop(makeBlockInventoryItem(benchBlockId, 1));
        const cat = getBlockCatalogItem(benchBlockId);
        this.pushFeed(ok ? `Picked up ${cat?.name ?? 'Workbench'} (+1).` : `Picked up ${cat?.name ?? 'Workbench'} (dropped at feet).`);
        this.audio.playGatherChime();
        this.interactedBench = null;
        this.workbenchScanAccum = 99;
        this.syncExtraColliders();
        this.remeshAllDirtySubchunks(4.0);
        this.emitHud();
        return true;
      }
    }
    return false;
  }

  private breakVoxelAndCollect(
    vx: number,
    vy: number,
    vz: number,
    blockId: number,
    toolId: MeleeWeaponId,
  ): void {
    if (this.playMode !== 'creative' && this.world.isUnbreakableAt(vx, vy, vz)) {
      this.pushFeed('Bedrock cannot be broken in survival.');
      return;
    }
    if (this.tryBreakWorkbenchAt(vx, vy, vz)) return;
    const tr = getBlockTrait(blockId);
    if (blockId === BLOCK_IDS.EXPLOSIVE_FUEL_BARREL) {
      this.triggerBarrelExplosion(vx, vy, vz);
      return;
    }

    const isTrapdoor =
      blockId === BLOCK_IDS.WOOD_TRAPDOOR_CLOSED ||
      blockId === BLOCK_IDS.WOOD_TRAPDOOR_OPEN ||
      blockId === BLOCK_IDS.VAULT_TRAPDOOR_CLOSED ||
      blockId === BLOCK_IDS.VAULT_TRAPDOOR_OPEN;
    const doorFamily = getDoorFamily(blockId);
    let handledDoorCollect = false;

    if (doorFamily) {
      // Break entire connected multi-voxel door assembly together and collect 1 complete door item!
      const doorVoxels = collectConnectedDoorVoxels(this.world, vx, vy, vz);
      const breakDoorBatch: NetVoxelDelta[] = [];
      for (const dv of doorVoxels) {
        this.world.setBlock(dv.vx, dv.vy, dv.vz, BLOCK_IDS.AIR, true);
        breakDoorBatch.push({ vx: dv.vx, vy: dv.vy, vz: dv.vz, blockId: BLOCK_IDS.AIR });
      }
      this.recordVoxelBatch(breakDoorBatch);
      const dropDoorId = getDoorClosedItemId(doorFamily);
      if (this.playMode !== 'creative') {
        const ok = this.addItemOrDrop(makeBlockInventoryItem(dropDoorId, 1));
        const cat = getBlockCatalogItem(dropDoorId);
        this.pushFeed(ok ? `Removed full ${cat?.name ?? 'Door'} → +1 Door.` : `Removed ${cat?.name ?? 'Door'} (dropped at feet).`);
      }
      handledDoorCollect = true;
    } else if (isTrapdoor) {
      // Break entire connected 2x2 trapdoor assembly together so no 1/4th floats!
      const pairId =
        blockId === BLOCK_IDS.WOOD_TRAPDOOR_CLOSED ? BLOCK_IDS.WOOD_TRAPDOOR_OPEN
        : blockId === BLOCK_IDS.WOOD_TRAPDOOR_OPEN ? BLOCK_IDS.WOOD_TRAPDOOR_CLOSED
        : blockId === BLOCK_IDS.VAULT_TRAPDOOR_CLOSED ? BLOCK_IDS.VAULT_TRAPDOOR_OPEN
        : BLOCK_IDS.VAULT_TRAPDOOR_CLOSED;
      const dropTrapId =
        blockId === BLOCK_IDS.VAULT_TRAPDOOR_CLOSED || blockId === BLOCK_IDS.VAULT_TRAPDOOR_OPEN
          ? BLOCK_IDS.VAULT_TRAPDOOR_CLOSED
          : BLOCK_IDS.WOOD_TRAPDOOR_CLOSED;
      const queue: Array<[number, number, number]> = [[vx, vy, vz]];
      const seen = new Set<string>([`${vx},${vy},${vz}`]);
      const breakTrapBatch: NetVoxelDelta[] = [];
      while (queue.length > 0 && seen.size < 16) {
        const [cx, cy, cz] = queue.shift()!;
        this.world.setBlock(cx, cy, cz, BLOCK_IDS.AIR, true);
        breakTrapBatch.push({ vx: cx, vy: cy, vz: cz, blockId: BLOCK_IDS.AIR });
        const adj: Array<[number, number, number]> = [
          [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
        ];
        for (const [dx, dy, dz] of adj) {
          const nx = cx + dx;
          const ny = cy + dy;
          const nz = cz + dz;
          const key = `${nx},${ny},${nz}`;
          if (seen.has(key)) continue;
          const nid = this.world.getBlock(nx, ny, nz);
          if (nid === blockId || nid === pairId) {
            seen.add(key);
            queue.push([nx, ny, nz]);
          }
        }
      }
      this.recordVoxelBatch(breakTrapBatch);
      if (this.playMode !== 'creative') {
        const ok = this.addItemOrDrop(makeBlockInventoryItem(dropTrapId, 1));
        this.pushFeed(ok ? `Removed ${getBlockCatalogItem(dropTrapId)?.name ?? 'Trapdoor'} (+1).` : `Removed Trapdoor (dropped at feet).`);
      }
      handledDoorCollect = true;
    } else {
      this.world.setBlock(vx, vy, vz, BLOCK_IDS.AIR, true);
      this.world.clearPlayerPlaced(vx, vy, vz);
      this.recordVoxelDelta(vx, vy, vz, BLOCK_IDS.AIR);
      this.decalManager.removeDecalsAtVoxel(vx, vy, vz);
      this.collapseBedsSupportedByBlock(vx, vy, vz, true);
      if (isWorkbenchBlock(blockId) || blockId === BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK) {
        this.workbenchScanAccum = 99;
      }
    }

    // Pop any grass/flowers directly above
    this.world.breakUnsupportedFoliageAbove(vx, vy, vz);

    // Minecraft-style realistic drops — every breakable solid block yields its real block (zero double-granting!)
    const bx = (vx + 0.5) * VOXEL_SIZE;
    const by = (vy + 0.5) * VOXEL_SIZE;
    const bz = (vz + 0.5) * VOXEL_SIZE;
    let gatheredMaterial = false;
    // Creative mode disables ALL block/item/resource/bonus drops from broken blocks!
    if (this.playMode === 'creative') {
      if (tr?.isTreeLog) {
        const felledLogs: Array<{ vx: number; vy: number; vz: number; blockId: number }> = [];
        const removed = this.world.collapseUnsupportedTreeLeaves(vx, vy, vz, felledLogs, blockId);
        if (removed > 0) this.spawnLeafBurstAt(bx, (vy + 4) * VOXEL_SIZE, bz, blockId, 12);
      } else if (blockId === BLOCK_IDS.SAGUARO_CACTUS) {
        const felledCacti: Array<{ vx: number; vy: number; vz: number; blockId: number }> = [];
        this.world.collapseDynamicCactus(vx, vy, vz, felledCacti);
      }
      this.spawnParticles(bx, by, bz, 6, 0xbab2a6, 2.2, 0.04);
      return;
    }
    if (handledDoorCollect) {
      // Complete door / trapdoor item already collected above
    } else if (tr?.isTreeLog) {
      const felledLogs: Array<{ vx: number; vy: number; vz: number; blockId: number }> = [];
      const removed = this.world.collapseUnsupportedTreeLeaves(vx, vy, vz, felledLogs, blockId);
      if (removed > 0) {
        this.spawnLeafBurstAt(bx, (vy + 4) * VOXEL_SIZE, bz, blockId, 14);
      }

      if (toolId === 'handsaw') {
        const totalLogs = 1 + felledLogs.length;
        const plankCount = totalLogs * (2 + (this.skills.woodcutting.level >= 2 ? 1 : 0));
        this.dropBlockOnGround(bx, by, bz, BLOCK_IDS.PINE_FLOOR_PLANK, plankCount);
        this.pushFeed(`Handsawed ${totalLogs} log${totalLogs === 1 ? '' : 's'} into ${plankCount} Pine Planks (dropped on ground).`);
      } else {
        const counts = new Map<number, number>();
        counts.set(blockId, 1);
        for (const fl of felledLogs) {
          counts.set(fl.blockId, (counts.get(fl.blockId) ?? 0) + 1);
        }
        let total = 0;
        for (const [lid, qty] of counts.entries()) {
          // Drop log bundles onto the ground so the player collects them physically!
          this.dropBlockOnGround(bx, by, bz, lid, qty);
          total += qty;
        }
        this.pushFeed(`Felled ${total} Timber Log${total === 1 ? '' : 's'} (fell to ground).`);
      }
      const wc = addSkillXp(this.skills, 'woodcutting', 22);
      if (wc.leveledUp) this.pushFeed(`${wc.skillLabel} Lv.${wc.newLevel}!`);
      gatheredMaterial = true;
    } else if (blockId === BLOCK_IDS.SAGUARO_CACTUS) {
      const felledCacti: Array<{ vx: number; vy: number; vz: number; blockId: number }> = [];
      const removed = this.world.collapseDynamicCactus(vx, vy, vz, felledCacti);
      const totalCacti = 1 + felledCacti.length;
      this.dropBlockOnGround(bx, by, bz, BLOCK_IDS.SAGUARO_CACTUS, totalCacti);
      this.spawnParticles(bx, by + (removed > 0 ? 0.5 : 0.1), bz, Math.min(22, 10 + removed * 2), 0x4d7a42, 2.8, 0.08);
      this.pushFeed(totalCacti > 1 ? `Chopped Saguaro Cactus (${totalCacti} segments fell).` : 'Chopped Saguaro Cactus.');
      gatheredMaterial = true;
    } else if (blockId === BLOCK_IDS.TREE_SIDE_BRANCH || blockId === BLOCK_IDS.FALLEN_BRANCH_NODE) {
      this.pouch.sticks += 2;
      this.pushFeed('Gathered +2 Green Sticks.');
      gatheredMaterial = true;
    } else if (blockId === BLOCK_IDS.BERRY_BUSH_RIPE || blockId === BLOCK_IDS.HUCKLEBERRY_BUSH_RIPE) {
      this.addItemOrDrop(makeMedicalInventoryItem('huckleberries', 2));
      this.pushFeed('Harvested +2 Wild Berries.');
      gatheredMaterial = true;
    } else if (blockId === BLOCK_IDS.CANNABIS_CROP) {
      this.pouch.hemp += 2;
      this.checkQuestInventoryProgress();
      this.pushFeed('Harvested +2 Wild Hemp.');
      gatheredMaterial = true;
    } else if (blockId === BLOCK_IDS.PSILOCYBIN_MUSHROOM) {
      this.addItemOrDrop(makeMedicalInventoryItem('psilocybin_mushroom', 1));
      this.pushFeed('Collected Meadow Cap Mushroom.');
      gatheredMaterial = true;
    } else if (blockId === BLOCK_IDS.LIONS_MANE_MUSHROOM) {
      this.addItemOrDrop(makeMedicalInventoryItem('lions_mane_mushroom', 1));
      this.pushFeed("Harvested Lion's Mane Mushroom.");
      gatheredMaterial = true;
    } else if (blockId === BLOCK_IDS.REISHI_MUSHROOM) {
      this.addItemOrDrop(makeMedicalInventoryItem('reishi_mushroom', 1));
      this.pushFeed('Harvested Reishi Shelf Fungus.');
      gatheredMaterial = true;
    } else if (blockId === BLOCK_IDS.AMANITA_MUSHROOM) {
      this.addItemOrDrop(makeMedicalInventoryItem('amanita_mushroom', 1));
      this.pushFeed('Collected Amanita Fly Agaric (Toxic raw!).');
      gatheredMaterial = true;
    } else if (blockId === BLOCK_IDS.YARROW) {
      this.pouch.yarrowHerbs += 2;
      this.checkQuestInventoryProgress();
      this.pushFeed('Gathered +2 Mountain Yarrow.');
      gatheredMaterial = true;
    } else if (blockId === BLOCK_IDS.GROUND_ROCK_NODE) {
      this.dropBlockOnGround(bx, by, bz, BLOCK_IDS.COBBLESTONE_WALL, 1);
      this.pouch.flint = (this.pouch.flint ?? 0) + 1;
      this.ammoReserves.rocks = (this.ammoReserves.rocks ?? 0) + 3;
      this.pushFeed('Gathered Stone, +1 Flint & +3 Sling Rocks!');
      gatheredMaterial = true;
    } else if (
      blockId === BLOCK_IDS.BIG_SAGEBRUSH ||
      blockId === BLOCK_IDS.SILVER_SAGEBRUSH ||
      blockId === BLOCK_IDS.RUBBER_RABBITBRUSH ||
      blockId === BLOCK_IDS.BUFFALO_GRASS ||
      blockId === BLOCK_IDS.BLUEBUNCH_WHEATGRASS
    ) {
      this.pouch.thatch = (this.pouch.thatch ?? 0) + 2;
      this.pushFeed('Cut +2 Thatch / Plant Fiber.');
      gatheredMaterial = true;
    } else if (!tr?.isTreeLeaf && !tr?.isFoliage) {
      // Physical falling block drop onto the ground!
      this.dropBlockOnGround(bx, by, bz, blockId, 1);
      const cat = getBlockCatalogItem(blockId);
      this.pushFeed(`Broke ${cat?.name ?? 'Block'} — fell to ground.`);
      gatheredMaterial = true;
    }

    // Skill-gated Material Discovery bonus rare drops!
    if (gatheredMaterial) {
      const bonus = rollBonusMaterialDiscovery(this.skills);
      if (bonus) {
        (this.pouch as unknown as Record<string, number>)[bonus.resourceKey] =
          ((this.pouch as unknown as Record<string, number>)[bonus.resourceKey] ?? 0) + bonus.qty;
        this.pushFeed(`[Discovery] Found +${bonus.qty} ${bonus.label}!`);
      }
    }

    this.soundStimuli.push({
      x: bx,
      y: by,
      z: bz,
      db: 60,
      age: 0,
    });

    const breakMat = classifyBlockMaterial(blockId);
    this.spawnMaterialBurst(bx, by, bz, breakMat, 'break');
    if (tr?.isGlass) {
      this.audio.playGlassShatter();
      this.audio.playBlockBreakConfirm('glass');
    } else {
      this.audio.playMaterialImpact(breakMat, 'break');
      const sfxMat: 'wood' | 'stone' | 'metal' | 'dirt' | 'glass' | 'foliage' | 'cactus' =
        blockId === BLOCK_IDS.SAGUARO_CACTUS
          ? 'cactus'
          : breakMat === 'wood' || breakMat === 'metal'
            ? breakMat
            : breakMat === 'mud' || breakMat === 'sand' || breakMat === 'snow'
              ? 'dirt'
              : breakMat === 'grass'
                ? 'foliage'
                : 'stone';
      this.audio.playBlockBreakConfirm(sfxMat);
    }
    this.recheckWorldLootSupport(bx, bz, 6.5);
    this.lootRenderer?.sync(this.worldLoot, this.player.x, this.player.z, this.simTime, this.settings.showGroundItemRings !== false);
    this.recheckAirdropsSupport();
    this.rebuildHotbarWheel();
    this.remeshAllDirtySubchunks(4.0);
    this.emitHud();
  }

  private triggerBarrelExplosion(vx: number, vy: number, vz: number, depth = 0): void {
    if (depth > 3) return;
    // Preserve ground voxels beneath the barrel while blasting nearby walls, doors, crates & props
    const res = this.world.detonateExplosion(vx, vy, vz, 5, vy);
    const wx = (vx + 0.5) * VOXEL_SIZE;
    const wy = (vy + 0.5) * VOXEL_SIZE;
    const wz = (vz + 0.5) * VOXEL_SIZE;

    if (depth === 0) {
      this.audio.playExplosionBoom(1.2);
      this.trauma = Math.min(1, this.trauma + 0.85);
      this.pushBanner('FUEL BARREL DETONATION!');
      this.soundStimuli.push({ x: wx, y: wy, z: wz, db: 134, age: 0 });
      notifyRaidersOfGunshot(this.raiders, wx, wz, false, this.world, wy);
      if (this.mpClient?.getStatus() === 'connected') {
        this.mpClient.send({ type: 'explosion', x: wx, y: wy, z: wz, radiusM: 7.0 });
      }
    }
    this.spawnParticles(wx, wy, wz, 36, 0xffa642, 9.2, 0.2);
    this.spawnParticles(wx, wy + 0.4, wz, 22, 0xfff1a8, 10.6, 0.13);
    this.spawnParticles(wx, wy + 0.6, wz, 24, 0x3b3530, 6.2, 0.24);

    // Blast damage to zombies, raiders, town NPCs & player (3D distance + voxel LOS occluded!)
    const blastR = 7.2;
    for (const inf of this.infected) {
      if (!inf.alive) continue;
      const d = Math.hypot(inf.x - wx, inf.y + 0.8 - wy, inf.z - wz);
      if (d < blastR && this.hasClearLineOfSight(wx, wy + 0.3, wz, inf.x, inf.y + 0.8, inf.z)) {
        const hit = applyInfectedBallisticHit(inf, 'torso', (1 - d / (blastR + 0.4)) * 5000, 4, (inf.x - wx) || 1, (inf.z - wz) || 1);
        if (hit.killed) this.handleInfectedKilled(inf);
      }
    }
    for (const r of this.raiders) {
      if (!r.alive) continue;
      const d = Math.hypot(r.x - wx, r.y + 1.0 - wy, r.z - wz);
      if (d < blastR && this.hasClearLineOfSight(wx, wy + 0.3, wz, r.x, r.y + 1.0, r.z)) {
        const hit = applyRaiderHit(r, 'torso', (1 - d / (blastR + 0.4)) * 5000, (r.x - wx) || 1, (r.z - wz) || 1, this.world);
        if (hit.killed) this.handleRaiderKilled(r);
      }
    }
    for (const npc of this.npcs) {
      if (!npc.alive) continue;
      const d = Math.hypot(npc.x - wx, npc.y + 1.0 - wy, npc.z - wz);
      if (d < blastR && this.hasClearLineOfSight(wx, wy + 0.3, wz, npc.x, npc.y + 1.0, npc.z)) {
        const nDmg = Math.round((1 - d / (blastR + 0.4)) * 125);
        this.applyStealthNpcAttack(npc, nDmg, false, undefined, true, true, npc.x, npc.y + 1.0, npc.z, (npc.x - wx) || 1, 0.25, (npc.z - wz) || 1);
      }
    }
    const playerD = Math.hypot(this.player.x - wx, this.player.y + 0.9 - wy, this.player.z - wz);
    if (
      playerD < blastR &&
      this.playMode !== 'creative' &&
      !this.adminGodMode &&
      this.hasClearLineOfSight(wx, wy + 0.3, wz, this.player.x, this.player.y + 0.9, this.player.z)
    ) {
      const totalArmor = computeGearStats(this.equippedGear, this.skills.endurance.level).totalArmor;
      const dmg = Math.round((1 - playerD / (blastR + 0.4)) * 68 * (1 - totalArmor * 0.7));
      applyPlayerTrauma(this.player, 'thorax', dmg, 0.35, 0);
      this.damageFlashTimer = 0.48;
    }

    if (res.burntCrops > 0) {
      this.pushFeed(`Explosion scorched ${res.burntCrops} hemp plants into smoldering ash.`);
    }
    this.fireSim.igniteRadius(this.world, vx, vy, vz, 3, 28);
    this.recheckAirdropsSupport();

    for (const next of res.chainCenters) {
      this.triggerBarrelExplosion(next.vx, next.vy, next.vz, depth + 1);
    }
    this.remeshAllDirtySubchunks(4.0);
  }

  private tryPlaceSelectedBlock(fromRepeat = false): void {
    const active = this.hotbarWheel[this.activeHotbarIndex];
    const blockId = active?.kind === 'block' && active.blockId ? active.blockId : this.selectedBuildBlockId;
    const blkCode = `block_${blockId}`;
    const hasCount =
      this.playMode === 'creative'
        ? 99
        : this.inventory.slots.reduce((acc, s) => acc + (s?.code === blkCode ? s.quantity : 0), 0);
    if (hasCount <= 0) {
      if (!fromRepeat) this.pushFeed('No remaining blocks of that type in backpack.');
      return;
    }

    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.getLeanedEyePos(_eye);
    const hit = this.world.raycast(_eye.x, _eye.y, _eye.z, _fwd.x, _fwd.y, _fwd.z, 6.8, false, false);
    if (!hit || (hit.nx === 0 && hit.ny === 0 && hit.nz === 0)) return;

    const px = hit.vx + hit.nx;
    const py = hit.vy + hit.ny;
    const pz = hit.vz + hit.nz;
    if (!this.world.inBounds(px, py, pz)) return;
    const placeKey = `${px},${py},${pz}`;
    if (fromRepeat && placeKey === this.buildLastPlacedKey) return;
    this.buildLastPlacedKey = placeKey;

    // Prevent repeat-hold from placing a second block on top of a floor/multi-block mode
    if (fromRepeat && this.buildWandMode !== 'single') return;

    // Multi-block placement for Alt Radial Build Wand modes (ladders excluded — wall-attached single item like Minecraft!)
    if (
      !fromRepeat &&
      this.buildWandMode !== 'single' &&
      this.buildWandMode !== 'line' &&
      this.buildWandMode !== 'wall_drag' &&
      this.buildWandMode !== 'floor_drag' &&
      blockId !== BLOCK_IDS.VAULT_TRAPDOOR_CLOSED &&
      blockId !== BLOCK_IDS.WOOD_TRAPDOOR_CLOSED &&
      !getBlockTrait(blockId)?.isLadder &&
      !getDoorFamily(blockId) &&
      !isWorkbenchBlock(blockId)
    ) {
      const matchingFace =
        this.buildWandMode === 'wand_ext'
          ? this.findMatchingFaceVoxels(hit.vx, hit.vy, hit.vz, [hit.nx, hit.ny, hit.nz], MAX_BUILD_DRAG_BLOCKS)
          : undefined;
      const coords = computeWandPreviewCoords(
        this.buildWandMode,
        [px, py, pz],
        [hit.nx, hit.ny, hit.nz],
        matchingFace,
        MAX_BUILD_DRAG_BLOCKS,
        this.buildWallScale,
        this.player.yaw,
      );
      let remaining = this.getAvailableBlockCount(blockId);
      let placedCount = 0;
      let lastX = (px + 0.5) * VOXEL_SIZE;
      let lastY = (py + 0.5) * VOXEL_SIZE;
      let lastZ = (pz + 0.5) * VOXEL_SIZE;
      const wandEntries: BlockEditEntry[] = [];
      const netWandBatch: NetVoxelDelta[] = [];
      for (let i = 0; i < coords.length && remaining > 0; i++) {
        const [wx, wy, wz] = coords[i];
        if (!this.world.inBounds(wx, wy, wz)) continue;
        const existingId = this.world.getBlock(wx, wy, wz);
        if (!this.canBuildReplaceBlock(existingId)) continue;
        if (this.isVoxelBlockedByPlayer(wx, wy, wz)) continue;
        this.world.setBlock(wx, wy, wz, blockId, true);
        this.world.markPlayerPlaced(wx, wy, wz);
        netWandBatch.push({ vx: wx, vy: wy, vz: wz, blockId });
        wandEntries.push({ vx: wx, vy: wy, vz: wz, prevBlockId: existingId, nextBlockId: blockId });
        placedCount++;
        if (this.playMode !== 'creative') remaining--;
        lastX = (wx + 0.5) * VOXEL_SIZE;
        lastY = (wy + 0.5) * VOXEL_SIZE;
        lastZ = (wz + 0.5) * VOXEL_SIZE;
      }
      this.recordVoxelBatch(netWandBatch);
      if (placedCount > 0) {
        recordBuildBatch(this.buildHistory, wandEntries, `${this.buildWandMode} (${placedCount})`, blockId);
        if (this.playMode !== 'creative') {
          removeItemCodeFromGrid(this.inventory.slots, blkCode, placedCount);
        }
        const wandMat = classifyBlockMaterial(blockId);
        this.spawnMaterialBurst(lastX, lastY, lastZ, wandMat, 'place');
        this.audio.playMaterialImpact(wandMat, 'place');
        this.rebuildHotbarWheel();
        this.remeshAllDirtySubchunks(4.5);
        this.emitHud();
      }
      return;
    }

    // Enforce 2×2 hole placement for Vault & Wood Trapdoors (never place as a 1×1 tile!)
    if (blockId === BLOCK_IDS.VAULT_TRAPDOOR_CLOSED || blockId === BLOCK_IDS.WOOD_TRAPDOOR_CLOSED) {
      const cells = this.findTrapdoor2x2Placement(px, py, pz);
      if (!cells) {
        this.pushFeed('Trapdoor requires a clear 2×2 framed opening.');
        return;
      }
      const tdEntries: BlockEditEntry[] = [];
      const netTdBatch: NetVoxelDelta[] = [];
      for (const [cx, cy, cz] of cells) {
        const prev = this.world.getBlock(cx, cy, cz);
        this.world.setBlock(cx, cy, cz, blockId, true);
        this.world.markPlayerPlaced(cx, cy, cz);
        netTdBatch.push({ vx: cx, vy: cy, vz: cz, blockId });
        tdEntries.push({ vx: cx, vy: cy, vz: cz, prevBlockId: prev, nextBlockId: blockId });
      }
      this.recordVoxelBatch(netTdBatch);
      recordBuildBatch(this.buildHistory, tdEntries, 'Trapdoor', blockId);
      if (this.playMode !== 'creative') {
        removeItemCodeFromGrid(this.inventory.slots, blkCode, 1);
      }
      const tdMat = classifyBlockMaterial(blockId);
      this.spawnMaterialBurst((px + 0.5) * VOXEL_SIZE, (py + 0.5) * VOXEL_SIZE, (pz + 0.5) * VOXEL_SIZE, tdMat, 'place');
      this.audio.playMaterialImpact(tdMat, 'place');
      this.pushFeed(`Installed 2×2 ${getBlockCatalogItem(blockId)?.name ?? 'Trapdoor'}.`);
      this.rebuildHotbarWheel();
      this.remeshAllDirtySubchunks(4.0);
      this.emitHud();
      return;
    }

    // Multi-voxel full door assembly spawning (2×4 pine/iron door or 3×4 vault blast door perpendicular to player yaw!)
    const doorFamily = getDoorFamily(blockId);
    if (doorFamily) {
      const placement = computeDoorPlacementVoxels(this.world, px, py, pz, blockId, this.player.yaw);
      if (!placement) {
        this.pushFeed('Not enough clear space to place full door frame.');
        return;
      }
      // Verify none of the door panels overlap the player collider
      for (const dv of placement.voxels) {
        const wx = (dv.vx + 0.5) * VOXEL_SIZE;
        const wy = dv.vy * VOXEL_SIZE;
        const wz = (dv.vz + 0.5) * VOXEL_SIZE;
        if (
          Math.hypot(wx - this.player.x, wz - this.player.z) < 0.4 &&
          wy >= this.player.y - 0.1 &&
          wy <= this.player.y + this.player.eyeHeight + 0.15
        ) {
          return;
        }
      }
      const doorEntries: BlockEditEntry[] = [];
      const netDoorBatch: NetVoxelDelta[] = [];
      for (const dv of placement.voxels) {
        const prev = this.world.getBlock(dv.vx, dv.vy, dv.vz);
        this.world.setBlock(dv.vx, dv.vy, dv.vz, placement.placedId, true);
        this.world.markPlayerPlaced(dv.vx, dv.vy, dv.vz);
        netDoorBatch.push({ vx: dv.vx, vy: dv.vy, vz: dv.vz, blockId: placement.placedId });
        doorEntries.push({ vx: dv.vx, vy: dv.vy, vz: dv.vz, prevBlockId: prev, nextBlockId: placement.placedId });
      }
      this.recordVoxelBatch(netDoorBatch);
      recordBuildBatch(this.buildHistory, doorEntries, 'Door', blockId);
      if (this.playMode !== 'creative') {
        removeItemCodeFromGrid(this.inventory.slots, blkCode, 1);
      }
      const doorMat = classifyBlockMaterial(placement.placedId);
      this.spawnMaterialBurst((px + 0.5) * VOXEL_SIZE, (py + 0.5) * VOXEL_SIZE, (pz + 0.5) * VOXEL_SIZE, doorMat, 'place');
      this.audio.playMaterialImpact(doorMat, 'place');
      const cat = getBlockCatalogItem(placement.placedId);
      this.pushFeed(`Installed full ${cat?.name ?? 'Door'} (${placement.voxels.length} panels).`);
      this.rebuildHotbarWheel();
      this.remeshAllDirtySubchunks(4.0);
      this.emitHud();
      return;
    }

    // Validate 3×2×2 clearance for bespoke workbench stations (not 1-voxel campfires!)
    if (isWorkbenchBlock(blockId)) {
      for (let dy = 0; dy <= 1; dy++) {
        for (let dz = -1; dz <= 0; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const bx = px + dx;
            const by = py + dy;
            const bz = pz + dz;
            if (!this.world.inBounds(bx, by, bz) || this.world.getBlock(bx, by, bz) !== BLOCK_IDS.AIR) {
              this.pushFeed('Workbench requires a clear 3×2×2 space.');
              return;
            }
          }
        }
      }
    }

    // Don't trap player inside placed solid voxel (1×1×3 half-voxel collision)
    const wx = (px + 0.5) * VOXEL_SIZE;
    const wy = py * VOXEL_SIZE;
    const wz = (pz + 0.5) * VOXEL_SIZE;
    if (Math.hypot(wx - this.player.x, wz - this.player.z) < 0.34 && wy >= this.player.y - 0.05 && wy < this.player.y + 1.5) {
      return;
    }

    const prevSingleBlockId = this.world.getBlock(px, py, pz);
    const placeTrait = getBlockTrait(blockId);
    // Minecraft-style ladder & plank barricade placement: ONLY attaches to horizontal side face of a solid block!
    if (placeTrait?.isLadder || placeTrait?.isBarricade) {
      if (hit.ny !== 0 || hit.nx * hit.nx + hit.nz * hit.nz !== 1 || !getBlockTrait(hit.blockId)?.isSolid) {
        if (!fromRepeat) {
          this.pushFeed(
            placeTrait.isBarricade
              ? 'Barricades must be placed on the side of a solid wall.'
              : 'Ladders must be placed on the side of a solid wall.',
          );
        }
        return;
      }
      if (!this.canBuildReplaceBlock(prevSingleBlockId)) return;
      const ladderFacing: 0 | 1 | 2 | 3 =
        hit.nz > 0 ? 0 : hit.nz < 0 ? 1 : hit.nx < 0 ? 2 : 3;
      this.world.setBlock(px, py, pz, blockId, true);
      this.world.markPlayerPlaced(px, py, pz);
      this.world.setBlockFacing(px, py, pz, ladderFacing);
      if (this.mpClient?.getStatus() === 'connected' && !this.mpSuppressNetEmit) {
        this.mpClient.send({ type: 'block_facing', vx: px, vy: py, vz: pz, yaw: ladderFacing });
      }
      this.recordVoxelDelta(px, py, pz, blockId);
      recordBuildBatch(
        this.buildHistory,
        [{ vx: px, vy: py, vz: pz, prevBlockId: prevSingleBlockId, nextBlockId: blockId }],
        getBlockCatalogItem(blockId)?.name ?? 'Ladder',
        blockId,
      );
      if (this.playMode !== 'creative') {
        removeItemCodeFromGrid(this.inventory.slots, blkCode, 1);
      }
      const lMat = classifyBlockMaterial(blockId);
      this.spawnMaterialBurst(wx, wy + VOXEL_SIZE * 0.5, wz, lMat, 'place');
      this.audio.playMaterialImpact(lMat, 'place');
      this.rebuildHotbarWheel();
      this.remeshAllDirtySubchunks(4.0);
      this.emitHud();
      return;
    }

    this.world.setBlock(px, py, pz, blockId, true);
    this.world.markPlayerPlaced(px, py, pz);
    if (isWorkbenchBlock(blockId) || placeTrait?.isStair) {
      const fYaw = placeTrait?.isStair
        ? computeFacingAwayFromPlayer(this.player.yaw)
        : computeFacingTowardPlayer(this.player.yaw);
      this.world.setBlockFacing(px, py, pz, fYaw);
      if (this.mpClient?.getStatus() === 'connected' && !this.mpSuppressNetEmit) {
        this.mpClient.send({ type: 'block_facing', vx: px, vy: py, vz: pz, yaw: fYaw });
      }
    }
    this.recordVoxelDelta(px, py, pz, blockId);
    recordBuildBatch(
      this.buildHistory,
      [{ vx: px, vy: py, vz: pz, prevBlockId: prevSingleBlockId, nextBlockId: blockId }],
      getBlockCatalogItem(blockId)?.name ?? 'Block',
      blockId,
    );
    if (isWorkbenchBlock(blockId) || blockId === BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK) {
      this.workbenchScanAccum = 99;
      this.scanNearbyWorkbenchesAndLights();
    }
    if (this.playMode !== 'creative') {
      removeItemCodeFromGrid(this.inventory.slots, blkCode, 1);
    }
    const placeMat = classifyBlockMaterial(blockId);
    this.spawnMaterialBurst(wx, wy + VOXEL_SIZE * 0.5, wz, placeMat, 'place');
    this.audio.playMaterialImpact(placeMat, 'place');
    this.rebuildHotbarWheel();
    this.remeshAllDirtySubchunks(4.0);
    this.emitHud();
  }

  private tryTerraformWithShovel(): void {
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.getLeanedEyePos(_eye);
    const hit = this.world.raycast(_eye.x, _eye.y, _eye.z, _fwd.x, _fwd.y, _fwd.z, 5.2, true, false);
    if (!hit) return;

    const lowering = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const isNatural = (id: number) =>
      (id >= BLOCK_IDS.HIGH_PLAINS_LOAM && id <= BLOCK_IDS.SHALE_TALUS) ||
      id === BLOCK_IDS.SNOW_DRIFT ||
      id === BLOCK_IDS.PACKED_SNOW ||
      id === BLOCK_IDS.WET_BENTONITE_CLAY ||
      id === BLOCK_IDS.DRY_BENTONITE_CLAY ||
      id === BLOCK_IDS.RIVER_SILT;

    if (!isNatural(hit.blockId)) {
      this.pushFeed('Shovel terraforms natural soil, clay, gravel, silt, or snow.');
      return;
    }

    if (lowering) {
      if (this.playMode !== 'creative' && this.world.isUnbreakableAt(hit.vx, hit.vy, hit.vz)) {
        this.pushFeed('Bedrock cannot be excavated.');
        return;
      }
      this.world.setBlock(hit.vx, hit.vy, hit.vz, BLOCK_IDS.AIR, true);
      this.recordVoxelDelta(hit.vx, hit.vy, hit.vz, BLOCK_IDS.AIR);
      this.decalManager.removeDecalsAtVoxel(hit.vx, hit.vy, hit.vz);
      this.addItemOrDrop(makeBlockInventoryItem(hit.blockId, 1));
      this.spawnParticles(hit.hitX, hit.hitY, hit.hitZ, 6, 0x6f5a42, 2.2, 0.055);
      this.audio.playFootstep('Dirt');
    } else {
      const px = hit.vx + hit.nx;
      const py = hit.vy + hit.ny;
      const pz = hit.vz + hit.nz;
      if (!this.world.inBounds(px, py, pz)) return;
      if (this.world.getBlock(px, py, pz) !== BLOCK_IDS.AIR) return;
      this.world.setBlock(px, py, pz, hit.blockId, true);
      this.recordVoxelDelta(px, py, pz, hit.blockId);
      this.spawnParticles((px + 0.5) * VOXEL_SIZE, (py + 0.5) * VOXEL_SIZE, (pz + 0.5) * VOXEL_SIZE, 6, 0x7e664b, 2.0, 0.055);
      this.audio.playFootstep('Dirt');
    }
    this.remeshAllDirtySubchunks(4.0);
    this.emitHud();
  }

  private tryStartLedgeMantle(): boolean {
    if (this.mantleTimer > 0 || this.player.onLadder || this.player.isSwimming) return false;
    const fwdX = -Math.sin(this.player.yaw);
    const fwdZ = -Math.cos(this.player.yaw);
    const probeX = this.player.x + fwdX * 0.62;
    const probeZ = this.player.z + fwdZ * 0.62;
    const feetVy = Math.floor(this.player.y / VOXEL_SIZE);
    const pvx = Math.floor(probeX / VOXEL_SIZE);
    const pvz = Math.floor(probeZ / VOXEL_SIZE);

    const chestBlocked = this.world.isSolid(pvx, feetVy + 1, pvz) || this.world.isSolid(pvx, feetVy + 2, pvz);
    if (!chestBlocked) return false;

    for (let dy = 2; dy <= 3; dy++) {
      const topSolid = this.world.isSolid(pvx, feetVy + dy - 1, pvz);
      const targetY = (feetVy + dy) * VOXEL_SIZE + 0.02;
      const targetClear = !this.world.collidesBox(probeX, targetY, probeZ, 0.22, 1.48);
      const startHeadClear = !this.world.collidesBox(this.player.x, targetY, this.player.z, 0.22, 1.48);
      if (topSolid && targetClear && startHeadClear) {
        this.mantleTimer = this.mantleDuration;
        this.mantleStartX = this.player.x;
        this.mantleStartY = this.player.y;
        this.mantleStartZ = this.player.z;
        this.mantleTargetX = probeX;
        this.mantleTargetY = targetY;
        this.mantleTargetZ = probeZ;
        this.player.vx = 0;
        this.player.vy = 0;
        this.player.vz = 0;
        this.audio.playFoliageRustle();
        return true;
      }
    }
    return false;
  }

  private toggleCreativeFlight(): void {
    if (this.playMode !== 'creative') return;
    const next = !this.player.creativeFlying;
    this.player.creativeFlying = next;
    this.player.creativeNoclip = next;
    this.player.vy = 0;
    this.crouchToggled = false;
    this.proneToggled = false;
    if (next) this.activeSearch = null;
    this.pushBanner(
      next
        ? 'NOCLIP FLIGHT · [Space] Up · [C] Down · [Shift] Boost'
        : 'CREATIVE FLIGHT OFF',
    );
    this.emitHud();
  }

  private startTimedSearch(
    key: string,
    label: string,
    x: number,
    z: number,
    durationSec: number,
    onComplete: () => void,
  ): void {
    if (this.openedSearchKeys.has(key) || this.playMode === 'creative') {
      this.openedSearchKeys.add(key);
      onComplete();
      return;
    }
    this.activeSearch = {
      key,
      label,
      durationSec: Math.max(0.4, durationSec),
      elapsedSec: 0,
      x,
      z,
      nextAudioAt: 0.38,
      onComplete,
    };
    this.audio.playSearchRummage();
    this.emitHud();
  }

  private dismountBicycle(): void {
    if (this.mountedBikeId === null) return;
    const bike = this.bicycles.find((b) => b.id === this.mountedBikeId);
    if (bike) {
      if (this.mountedVehicleSeat === 1) {
        bike.passengerMounted = false;
      } else {
        bike.mounted = false;
      }
      const exits: ReadonlyArray<[number, number]> = [
        [Math.cos(bike.yaw) * 0.72, -Math.sin(bike.yaw) * 0.72],
        [-Math.cos(bike.yaw) * 0.72, Math.sin(bike.yaw) * 0.72],
        [Math.sin(bike.yaw) * -0.8, -Math.cos(bike.yaw) * 0.8],
        [0, 0],
      ];
      for (const [ox, oz] of exits) {
        const cx = bike.x + ox;
        const cz = bike.z + oz;
        const cy = Math.max(bike.y + 0.05, this.world.getSupportFloorY(cx, bike.y + 0.4, cz, 0.22, 0.5));
        if (!this.world.collidesBox(cx, cy, cz, 0.22, 1.44)) {
          this.player.x = cx;
          this.player.y = cy;
          this.player.z = cz;
          break;
        }
      }
      this.player.yaw = bike.yaw - Math.PI;
      this.sendBikeSync(bike);
    }
    const label = bike?.kind === 'moped' ? 'moped' : 'trail bicycle';
    this.mountedBikeId = null;
    this.mountedVehicleSeat = 0;
    this.bikeHeadYawOffset = 0;
    this.bikeSteerInput = 0;
    this.applyActiveHotbarToViewmodel();
    this.pushFeed(`Got off the ${label}.`);
    this.emitHud();
  }

  private dismountKayak(): void {
    if (this.mountedKayakId === null) return;
    const kayak = this.kayaks.find((k) => k.id === this.mountedKayakId);
    if (kayak) {
      if (this.mountedVehicleSeat === 1) {
        kayak.passengerMounted = false;
      } else {
        kayak.mounted = false;
      }
      const sideX = Math.cos(kayak.yaw) * 0.92;
      const sideZ = -Math.sin(kayak.yaw) * 0.92;
      const candX = kayak.x + sideX;
      const candZ = kayak.z + sideZ;
      const candY = Math.max(kayak.y + 0.22, this.world.getGroundHeightAt(candX, candZ) + 0.05);
      if (!this.world.collidesBox(candX, candY, candZ, 0.22, 1.44)) {
        this.player.x = candX;
        this.player.y = candY;
        this.player.z = candZ;
      } else {
        this.player.y = kayak.y + 0.45;
      }
      this.player.yaw = kayak.yaw - Math.PI;
    }
    this.mountedKayakId = null;
    this.mountedVehicleSeat = 0;
    this.kayakSteerInput = 0;
    this.bikeHeadYawOffset = 0;
    this.applyActiveHotbarToViewmodel();
    this.pushFeed('Exited 2-person river kayak.');
    this.emitHud();
  }

  private startBedSleep(bed: { id: string; label: string; x: number; y: number; z: number }): void {
    if (this.sleepTimer > 0) return;
    this.respawnBed = {
      bedId: bed.id,
      label: bed.label,
      x: bed.x,
      y: bed.y,
      z: bed.z,
      yaw: this.player.yaw,
    };
    this.respawnBedDestroyed = false;
    if (this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'set_respawn_bed', ...this.respawnBed });
      this.mpSleepRequested = !this.mpSleepRequested;
      this.mpClient.send({ type: 'sleep_set', sleeping: this.mpSleepRequested });
      this.mouseLeftDown = false;
      this.mouseRightDown = false;
      this.keys.clear();
      if (this.mountedBikeId !== null) this.dismountBicycle();
      if (this.mountedKayakId !== null) this.dismountKayak();
      const status = this.mpClient.getSleepStatus();
      this.pushFeed(`Respawn point set at ${bed.label}.`);
      this.pushBanner(
        this.mpSleepRequested
          ? `Waiting for other survivors to rest (${status ? `${status.sleeping + 1}/${status.total}` : '...'})`
          : 'Left bed — respawn point kept.',
      );
      this.emitHud();
      return;
    }
    this.sleepTimer = this.sleepDuration;
    this.sleepAdvanced = false;
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.keys.clear();
    if (this.mountedBikeId !== null) this.dismountBicycle();
    if (this.mountedKayakId !== null) this.dismountKayak();
    this.pushFeed(`Respawn point set at ${bed.label}.`);
    this.pushBanner(`Resting in ${bed.label}...`);
    this.emitHud();
  }

  private updateDistantLodRings(force = false, overrideX?: number, overrideZ?: number, allowStationaryRefresh = false): void {
    const cx = overrideX ?? this.player.x;
    const cz = overrideZ ?? this.player.z;
    const cvx = Math.floor(cx / VOXEL_SIZE);
    const cvz = Math.floor(cz / VOXEL_SIZE);
    const loadR = Math.max(4, Math.min(24, Math.round(this.settings.renderDistanceChunks ?? 6)));
    const baseInnerVox = Math.max(48, (loadR - 1) * SUBCHUNK_SIZE);
    const tierScale = this.isSoftwareGl ? 0.65 : 1.0;
    const maxTierCount = this.isSoftwareGl ? 3 : LOD_TIER_SPECS.length;
    const shadowsEnabled = !this.isSoftwareGl && this.settings.shadowsEnabled;
    const seed = this.genWorld.seed;

    const moveThreshold = Math.max(72, Math.round(loadR * 8));
    const movedEnough = !Number.isFinite(this.lastLodVx) || Math.hypot(cvx - this.lastLodVx, cvz - this.lastLodVz) >= moveThreshold;
    const shouldStart = force || allowStationaryRefresh || movedEnough;
    if (shouldStart) {
      this.lastLodVx = cvx;
      this.lastLodVz = cvz;
      let maxOuterVox = baseInnerVox;
      for (let i = 0; i < maxTierCount; i++) {
        maxOuterVox += Math.round(LOD_TIER_SPECS[i].ringSpanVox * tierScale);
      }
      const queryR = maxOuterVox + 40;
      const lmCache = this.lodLandmarkCache;
      let landmarks: ReturnType<typeof sampleLandmarksForLod>;
      if (
        !force &&
        lmCache &&
        lmCache.seed === seed &&
        lmCache.radius >= queryR &&
        Math.hypot(cvx - lmCache.vx, cvz - lmCache.vz) < 192
      ) {
        landmarks = lmCache.items;
      } else {
        landmarks = sampleLandmarksForLod(cvx, cvz, queryR + 192, seed);
        this.lodLandmarkCache = { vx: cvx, vz: cvz, radius: queryR + 192, seed, items: landmarks };
      }
      this.lodPendingCtx = {
        cvx,
        cvz,
        innerR: baseInnerVox,
        nextTier: 0,
        maxTierCount,
        tierScale,
        shadowsEnabled,
        landmarks,
      };
      // If forced, dispose surplus tiers above maxTierCount immediately
      while (this.lodTierMeshes.length > maxTierCount) {
        const old = this.lodTierMeshes.pop();
        if (old?.ring) {
          this.lodGroup.remove(old.ring);
          old.ring.geometry.dispose();
        }
        if (old?.props) {
          this.lodGroup.remove(old.props);
          old.props.geometry.dispose();
        }
      }
      if (!force) {
        // Non-forced rebuilds advance 1 tier below so we never hitch
      }
    }

    const pending = this.lodPendingCtx;
    if (!pending) return;

    const sample = (vx: number, vz: number) => {
      const vy = sampleInfiniteTerrainHeightVy(vx, vz, seed);
      const biome = getBiomeAt(vx, vz, seed);
      let tileId: number = WYTEX_TILES.LOAM;
      let tintR = 1.0;
      let tintG = 1.0;
      let tintB = 1.0;
      const macro = Math.sin(vx * 0.011 + vz * 0.008) * Math.cos(vx * 0.007 - vz * 0.012);
      const macroTint = 0.94 + macro * 0.06;

      if (vy >= WATER_LEVEL_VY + 26) {
        tileId = WYTEX_TILES.SNOW;
        tintR = 0.84;
        tintG = 0.86;
        tintB = 0.90;
      } else if (biome === 'alpine_ridge') {
        if (vy >= WATER_LEVEL_VY + 19) {
          tileId = WYTEX_TILES.SNOW;
          tintR = 0.82 * macroTint;
          tintG = 0.84 * macroTint;
          tintB = 0.88 * macroTint;
        } else if (vy >= WATER_LEVEL_VY + 12) {
          tileId = WYTEX_TILES.ALPINE_SCREE;
          tintR = 0.72 * macroTint;
          tintG = 0.74 * macroTint;
          tintB = 0.76 * macroTint;
        } else {
          tileId = WYTEX_TILES.GRANITE;
          tintR = 0.68 * macroTint;
          tintG = 0.70 * macroTint;
          tintB = 0.72 * macroTint;
        }
      } else if (biome === 'alpine_talus_ridge') {
        if (vy >= WATER_LEVEL_VY + 20) {
          tileId = WYTEX_TILES.SNOW;
          tintR = 0.80 * macroTint;
          tintG = 0.83 * macroTint;
          tintB = 0.88 * macroTint;
        } else if (vy >= WATER_LEVEL_VY + 13) {
          tileId = WYTEX_TILES.ALPINE_SCREE;
          tintR = 0.68 * macroTint;
          tintG = 0.70 * macroTint;
          tintB = 0.74 * macroTint;
        } else {
          tileId = WYTEX_TILES.BASALT;
          tintR = 0.66 * macroTint;
          tintG = 0.66 * macroTint;
          tintB = 0.70 * macroTint;
        }
      } else if (biome === 'red_badlands') {
        const band = ((Math.floor(vy) % 7) + 7) % 7;
        if (band === 2 || band === 5) {
          tileId = WYTEX_TILES.SCORIA;
          tintR = 0.90 * macroTint;
          tintG = 0.66 * macroTint;
          tintB = 0.54 * macroTint;
        } else if (band === 4 && vy > WATER_LEVEL_VY + 8) {
          tileId = WYTEX_TILES.SANDSTONE;
          tintR = 0.86 * macroTint;
          tintG = 0.70 * macroTint;
          tintB = 0.58 * macroTint;
        } else {
          tileId = WYTEX_TILES.SANDSTONE;
          tintR = 0.82 * macroTint;
          tintG = 0.64 * macroTint;
          tintB = 0.50 * macroTint;
        }
      } else if (biome === 'scorched_timber_burn') {
        tileId = WYTEX_TILES.BASALT;
        tintR = 0.54 * macroTint;
        tintG = 0.48 * macroTint;
        tintB = 0.44 * macroTint;
      } else if (biome === 'alkali_salt_flats') {
        tileId = WYTEX_TILES.ALKALINE_CRUST;
        tintR = 0.84 * macroTint;
        tintG = 0.84 * macroTint;
        tintB = 0.79 * macroTint;
      } else if (biome === 'peat_bog_mire') {
        tileId = WYTEX_TILES.WET_BENTONITE;
        tintR = 0.58 * macroTint;
        tintG = 0.64 * macroTint;
        tintB = 0.48 * macroTint;
      } else if (biome === 'ashfall_exclusion_zone') {
        tileId = WYTEX_TILES.SCORIA;
        tintR = 0.54 * macroTint;
        tintG = 0.56 * macroTint;
        tintB = 0.46 * macroTint;
      } else if (biome === 'flooded_quarry_flats') {
        tileId = WYTEX_TILES.LIMESTONE;
        tintR = 0.68 * macroTint;
        tintG = 0.68 * macroTint;
        tintB = 0.66 * macroTint;
      } else if (biome === 'sage_plains') {
        tileId = WYTEX_TILES.SAGE_SOIL;
        tintR = 0.74 * macroTint;
        tintG = 0.78 * macroTint;
        tintB = 0.66 * macroTint;
      } else if (biome === 'river_meadow') {
        tileId = WYTEX_TILES.SAGE_SOIL;
        tintR = 0.64 * macroTint;
        tintG = 0.74 * macroTint;
        tintB = 0.54 * macroTint;
      } else if (biome === 'conifer_forest') {
        tileId = WYTEX_TILES.LOAM;
        tintR = 0.62 * macroTint;
        tintG = 0.68 * macroTint;
        tintB = 0.52 * macroTint;
      } else {
        tileId = WYTEX_TILES.LOAM;
        tintR = 0.76 * macroTint;
        tintG = 0.76 * macroTint;
        tintB = 0.70 * macroTint;
      }

      if (vy >= WATER_LEVEL_VY && vy <= WATER_LEVEL_VY + 1.6 && biome !== 'alkali_salt_flats') {
        tileId = WYTEX_TILES.CREEK_GRAVEL;
        tintR = 0.78;
        tintG = 0.74;
        tintB = 0.68;
      }

      return { vy, tileId, tintR, tintG, tintB };
    };

    const hasColMesh = (colX: number, colZ: number) => {
      if (!this.world.isColumnGenerated(colX, colZ)) return false;
      const surfVy = sampleInfiniteTerrainHeightVy(colX * SUBCHUNK_SIZE + SUBCHUNK_SIZE * 0.5, colZ * SUBCHUNK_SIZE + SUBCHUNK_SIZE * 0.5, seed);
      const surfCy = Math.max(0, Math.min(CHUNKS_Y - 1, Math.floor(surfVy / SUBCHUNK_SIZE)));
      const belowCy = Math.max(0, surfCy - 1);
      if (this.subchunkMeshes.has(chunkId(colX, surfCy, colZ))) return true;
      if (this.subchunkMeshes.has(chunkId(colX, belowCy, colZ))) return true;
      return surfCy + 1 < CHUNKS_Y && this.subchunkMeshes.has(chunkId(colX, surfCy + 1, colZ));
    };
    // Require 1-chunk overlap skirt underneath newly loaded high-LOD chunks so voids never flash
    const isColLoaded = (colX: number, colZ: number) =>
      hasColMesh(colX, colZ) &&
      hasColMesh(colX - 1, colZ) &&
      hasColMesh(colX + 1, colZ) &&
      hasColMesh(colX, colZ - 1) &&
      hasColMesh(colX, colZ + 1);

    const loadRVox = loadR * SUBCHUNK_SIZE;
    const pCvx = pending.cvx;
    const pCvz = pending.cvz;
    const isLandmarkLoaded = (lm: { kind: Parameters<typeof getStructureFootprintBounds>[0]; vx: number; vy: number; vz: number }) => {
      const distSq = (lm.vx - pCvx) * (lm.vx - pCvx) + (lm.vz - pCvz) * (lm.vz - pCvz);
      const closeHideR = Math.max(44, loadRVox - SUBCHUNK_SIZE * 1.25);
      if (distSq <= closeHideR * closeHideR) return true;

      const bounds = getStructureFootprintBounds(lm.kind);
      const structCy = Math.max(1, Math.min(CHUNKS_Y - 1, Math.floor((lm.vy + 4) / SUBCHUNK_SIZE)));
      const groundCy = Math.max(0, structCy - 1);
      const upperCy = Math.min(CHUNKS_Y - 1, structCy + 1);
      const hasAnyMesh = (colX: number, colZ: number) =>
        this.world.isColumnGenerated(colX, colZ) &&
        (this.subchunkMeshes.has(chunkId(colX, groundCy, colZ)) ||
          this.subchunkMeshes.has(chunkId(colX, structCy, colZ)) ||
          this.subchunkMeshes.has(chunkId(colX, upperCy, colZ)));

      const widthVox = bounds.maxX - bounds.minX;
      const isWideLandmark = widthVox >= 60;
      if (!isWideLandmark && hasAnyMesh(Math.floor(lm.vx / SUBCHUNK_SIZE), Math.floor(lm.vz / SUBCHUNK_SIZE))) return true;

      const pts: Array<[number, number]> = [
        [lm.vx + bounds.minX * 0.75, lm.vz + bounds.minZ * 0.75],
        [lm.vx + bounds.maxX * 0.75, lm.vz + bounds.minZ * 0.75],
        [lm.vx + bounds.minX * 0.75, lm.vz + bounds.maxZ * 0.75],
        [lm.vx + bounds.maxX * 0.75, lm.vz + bounds.maxZ * 0.75],
      ];
      let readyCount = 0;
      for (const [px, pz] of pts) {
        if (hasAnyMesh(Math.floor(px / SUBCHUNK_SIZE), Math.floor(pz / SUBCHUNK_SIZE))) readyCount++;
      }
      return isWideLandmark ? readyCount >= 3 : readyCount >= 2;
    };

    const heightSampler = (vx: number, vz: number) => sampleInfiniteTerrainHeightVy(vx, vz, seed);
    const treeSampler = (vx: number, vz: number) => sampleLodTreeHint(vx, vz, seed);
    const roadLodSampler = (vx: number, vz: number): { isBridge: boolean; tileId: number } | null => {
      const r = sampleRoadAt(vx, vz, seed);
      if (!r) return null;
      const isBridge = isBridgeAllowedAt(vx, vz, r.kind, seed);
      const tileId = r.kind === 'highway' || r.kind === 'highway_line' || r.kind === 'highway_shoulder'
        ? WYTEX_TILES.ASPHALT
        : r.kind === 'gravel'
          ? WYTEX_TILES.CREEK_GRAVEL
          : WYTEX_TILES.LOAM;
      return { isBridge, tileId };
    };

    // Rebuild all tiers immediately ONLY when explicitly forced (world boot/teleport); otherwise max 1 tier per frame!
    const tiersBudget = force ? pending.maxTierCount - pending.nextTier : 1;
    let built = 0;
    while (pending.nextTier < pending.maxTierCount && built < tiersBudget) {
      const i = pending.nextTier++;
      built++;
      const spec = LOD_TIER_SPECS[i];
      const innerR = pending.innerR;
      const outerR = innerR + Math.round(spec.ringSpanVox * pending.tierScale);
      const stride = this.isSoftwareGl ? Math.max(6, spec.strideVox * 2) : spec.strideVox;
      const isHorizon = spec.detailFraction <= 0.125;
      const mat = isHorizon ? this.wytexGpu.lodNoShadowMaterial : this.wytexGpu.lodMaterial;

      let slot = this.lodTierMeshes[i];
      if (!slot) {
        slot = { ring: null, props: null };
        this.lodTierMeshes[i] = slot;
      }
      const oldRing = slot.ring;
      const oldProps = slot.props;

      // Replace-then-vanish: build and add replacement LOD meshes BEFORE disposing old ones
      const ringGeo = buildLodTerrainRing(sample, pCvx, pCvz, innerR, outerR, stride, isColLoaded, spec.ySinkM, WATER_LEVEL_VY, roadLodSampler);
      let nextRing: THREE.Mesh | null = null;
      if (ringGeo) {
        const mesh = new THREE.Mesh(ringGeo, mat);
        mesh.receiveShadow = pending.shadowsEnabled && spec.receiveShadow && !isHorizon;
        mesh.castShadow = false;
        this.lodGroup.add(mesh);
        nextRing = mesh;
      }

      const propsGeo = buildLodFoliageAndStructures(
        heightSampler,
        treeSampler,
        pending.landmarks,
        pCvx,
        pCvz,
        innerR,
        outerR,
        this.isSoftwareGl ? Math.max(16, spec.treeStepVox * 2) : spec.treeStepVox,
        spec.detailFraction,
        isColLoaded,
        isLandmarkLoaded,
        i === 0,
      );
      let nextProps: THREE.Mesh | null = null;
      if (propsGeo) {
        const pMesh = new THREE.Mesh(propsGeo, mat);
        pMesh.castShadow = false;
        pMesh.receiveShadow = pending.shadowsEnabled && spec.receiveShadow && !isHorizon;
        this.lodGroup.add(pMesh);
        nextProps = pMesh;
      }

      slot.ring = nextRing;
      slot.props = nextProps;
      if (oldRing) {
        this.lodGroup.remove(oldRing);
        oldRing.geometry.dispose();
      }
      if (oldProps) {
        this.lodGroup.remove(oldProps);
        oldProps.geometry.dispose();
      }

      pending.innerR = outerR;
    }

    if (pending.nextTier >= pending.maxTierCount) {
      this.lodPendingCtx = null;
    }
  }

  private tryPickupAimedBedroll(): boolean {
    if (this.mode !== 'playing' || this.hasAnyModalOpen()) return false;
    const leaned = this.getLeanedEyePos(_eye);
    const eyeX = leaned.x;
    const eyeY = leaned.y;
    const eyeZ = leaned.z;
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const fwd = _fwd;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < this.containers.length; i++) {
      const c = this.containers[i];
      if (c.kind !== 'bedroll') continue;
      const dx = c.x - eyeX;
      const dy = c.y + 0.16 - eyeY;
      const dz = c.z - eyeZ;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > 3.5 * 3.5 || distSq < 0.04) continue;
      const dist = Math.sqrt(distSq);
      const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist;
      if (dot > 0.91 && dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) return false;
    const picked = this.containers[bestIdx];
    const leftover = addItemToGrid(this.inventory.slots, makeBedrollInventoryItem());
    if (leftover > 0) {
      this.pushBanner('Backpack full — make room to pack up the Bedroll!');
      return true;
    }
    this.containers.splice(bestIdx, 1);
    this.furnitureRenderer.sync(this.containers, this.isSubchunkReadyForProps);
    this.syncExtraColliders();
    this.validateRespawnBed(true);
    this.audio.playGatherChime();
    this.pushFeed(`Packed up ${picked.label} into backpack (use from Inventory to deploy).`);
    this.emitHud();
    return true;
  }

  private tryPickupAimedCampfireKit(): boolean {
    if (this.mode !== 'playing' || this.hasAnyModalOpen()) return false;
    const leaned = this.getLeanedEyePos(_eye);
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const voxHit = this.world.raycast(leaned.x, leaned.y, leaned.z, _fwd.x, _fwd.y, _fwd.z, 4.2, true, true);
    if (!voxHit || voxHit.blockId !== BLOCK_IDS.CAMPFIRE_HEARTH) return false;
    const isMyKit =
      this.activeCampfireKitPos !== null &&
      this.activeCampfireKitPos.vx === voxHit.vx &&
      this.activeCampfireKitPos.vy === voxHit.vy &&
      this.activeCampfireKitPos.vz === voxHit.vz;
    if (!isMyKit && this.activeCampfireKitPos !== null) {
      this.pushBanner('You already have another Campfire Kit deployed — take that one down first.');
      return true;
    }
    const kitItem = makeExpansionInventoryItem('item_flint_and_steel', 1);
    if (!kitItem) return false;
    const leftover = addItemToGrid(this.inventory.slots, kitItem);
    if (leftover > 0) {
      this.pushBanner('Backpack full — make room to pack up the Campfire Kit!');
      return true;
    }
    this.world.setBlock(voxHit.vx, voxHit.vy, voxHit.vz, BLOCK_IDS.AIR, true);
    this.recordVoxelDelta(voxHit.vx, voxHit.vy, voxHit.vz, BLOCK_IDS.AIR);
    this.remeshAllDirtySubchunks(4.0);
    this.activeCampfireKitPos = null;
    this.syncCampfireMeshes(true);
    this.syncExtraColliders();
    this.audio.playGatherChime();
    this.pushFeed('Packed up Campfire Kit into backpack — ready to redeploy.');
    this.emitHud();
    return true;
  }

  // =========================================================================
  // STRICT Crosshair-Only [F] Interact Prompt & Execution
  // =========================================================================

  private computeCrosshairTarget(): {
    prompt: string | null;
    action: (() => void) | null;
  } {
    if (this.hasAnyModalOpen() || this.cameraMode === 'free') {
      return { prompt: null, action: null };
    }
    const leaned = this.getLeanedEyePos(_eye);
    const eyeX = leaned.x;
    const eyeY = leaned.y;
    const eyeZ = leaned.z;
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const fwd = _fwd;

    const voxHit = this.world.raycast(eyeX, eyeY, eyeZ, fwd.x, fwd.y, fwd.z, 4.6, true, true);
    const maxOcclusionDist = voxHit ? voxHit.distanceM + 0.22 : 4.6;

    // Helper for strict center-crosshair alignment (must aim cleanly at target + occluded by walls!)
    const checkAimRay = (tx: number, ty: number, tz: number, maxRange: number, minDot = 0.945): number | null => {
      const dx = tx - eyeX;
      const dy = ty - eyeY;
      const dz = tz - eyeZ;
      const distSq = dx * dx + dy * dy + dz * dz;
      const maxD = Math.min(maxRange, maxOcclusionDist);
      if (distSq > maxD * maxD || distSq < 0.04) return null;
      const dist = Math.sqrt(distSq);
      const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist;
      if (dot < minDot) return null;
      return dist;
    };

    let bestDist = Infinity;
    let bestPrompt: string | null = null;
    let bestAction: (() => void) | null = null;

    // If riding a bicycle or moped, allow quick [F] dismount with accurate vehicle label
    if (this.mountedBikeId !== null) {
      const riddenBike = this.bicycles.find((b) => b.id === this.mountedBikeId);
      const isMoped = riddenBike?.kind === 'moped';
      bestDist = 0.1;
      bestPrompt = isMoped
        ? this.mountedVehicleSeat === 1
          ? '[F] / [Shift+RMB] Get off Moped Back Seat'
          : '[F] / [Shift+RMB] Get off Moped'
        : '[F] Dismount Trail Bike';
      bestAction = () => this.dismountBicycle();
    }
    // If paddling a 2-person kayak, allow quick [F] exit
    if (this.mountedKayakId !== null) {
      bestDist = 0.1;
      bestPrompt = '[F] Exit River Kayak';
      bestAction = () => this.dismountKayak();
    }

    // If seated on a couch, allow quick [F] stand-up
    if (this.seatedOnCouch) {
      bestDist = 0.08;
      bestPrompt = '[F] Stand Up';
      bestAction = () => {
        this.seatedOnCouch = null;
        this.emitHud();
      };
    }

    // 1. Searchable World Containers, Sleepable Beds, Couches & Pickupable Bedrolls
    for (const c of this.containers) {
      const cdx = c.x - eyeX;
      const cdz = c.z - eyeZ;
      if (cdx * cdx + cdz * cdz > 16.0) continue;
      if (c.kind === 'bed' || c.kind === 'bedroll') {
        const aimY = c.kind === 'bedroll' ? c.y + 0.16 : c.y + 0.45;
        const d = checkAimRay(c.x, aimY, c.z, 3.4, 0.92);
        if (d !== null && d < bestDist) {
          bestDist = d;
          bestPrompt =
            c.kind === 'bedroll'
              ? `[F] Sleep | [G] Pick Up Bedroll`
              : `[F] Sleep Until Morning (${c.label})`;
          bestAction = () => this.startBedSleep(c);
        }
        continue;
      }
      if (c.kind === 'couch') {
        const d = checkAimRay(c.x, c.y + 0.48, c.z, 3.6, 0.88);
        if (d !== null && d < bestDist) {
          bestDist = d;
          bestPrompt = `[F] Sit on Couch`;
          bestAction = () => {
            this.seatedOnCouch = { x: c.x, y: c.y, z: c.z, yaw: c.yaw };
            this.player.x = c.x;
            this.player.y = c.y;
            this.player.z = c.z;
            this.player.yaw = c.yaw;
            this.activeSearch = null;
            this.pushFeed('Resting on couch — press [F], WASD, or Space to stand.');
            this.emitHud();
          };
        }
        continue;
      }
      if (!c.searchable) continue;
      const d = checkAimRay(c.x, c.y + 0.45, c.z, 3.6, 0.91);
      if (d !== null && d < bestDist) {
        bestDist = d;
        const alreadySearched = this.openedSearchKeys.has(c.id);
        bestPrompt = alreadySearched ? `[F] Open ${c.label}` : `[F] Search ${c.label}`;
        bestAction = () =>
          this.startTimedSearch(
            c.id,
            c.label,
            c.x,
            c.z,
            c.kind === 'vault_locker' || c.kind === 'ambulance_med' ? 1.9 : 1.35,
            () => this.openContainerModal(c),
          );
      }
    }

    // 1b. Parked Frontier Trail Bicycles
    if (this.mountedBikeId === null) {
      for (const bike of this.bicycles) {
        const isMoped = bike.kind === 'moped';
        const d = checkAimRay(bike.x, bike.y + 0.65, bike.z, 3.6, 0.91);
        if (d !== null && d < bestDist) {
          const seat = isMoped
            ? resolveMopedMountSeat(bike, this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'))
            : bike.mounted ? null : 0;
          if (seat === null) continue;
          const hasMopedCrate = Boolean(isMoped && bike.hasCrate);
          const carryingCrate = isMoped && this.inventory.slots.some((s) => s && s.code === 'moped_crate');
          bestDist = d;
          bestPrompt = isMoped
            ? seat === 1
              ? '[F] Ride Moped Back Seat (Aim & Shoot)'
              : hasMopedCrate
                ? '[F] Ride Moped · [Shift+RMB] Open Cargo Crate'
                : carryingCrate
                  ? '[F] Ride Moped · [Shift+RMB] Strap Cargo Crate'
                  : '[F] Ride 2-Seater Moped (Shift for Passenger)'
            : '[F] Ride Trail Bike';
          bestAction = () => {
            if (seat === 1) {
              bike.passengerMounted = true;
            } else {
              bike.mounted = true;
            }
            this.mountedBikeId = bike.id;
            this.mountedVehicleSeat = seat;
            this.mouseRightDown = false;
            this.binocularsActive = false;
            this.bikeHeadYawOffset = 0;
            this.bikeSteerInput = 0;
            this.player.pitch = -0.05;
            this.player.yaw = bike.yaw - Math.PI;
            this.activeSearch = null;
            if (seat === 1) {
              this.applyActiveHotbarToViewmodel();
              this.pushFeed('On moped back seat — aim & shoot 360°, [F] or [Shift+RMB] get off.');
            } else {
              this.viewmodel.setMode(isMoped ? 'moped' : 'bicycle');
              this.audio.playBikeTick();
              this.pushFeed(
                isMoped
                  ? 'Mounted moped — W/S throttle, A/D steer, no stamina cost, [F] get off.'
                  : 'Mounted trail bike — W/S pedal, A/D steer & lean, [F] dismount.',
              );
            }
            this.sendBikeSync(bike);
            this.emitHud();
          };
        }
      }
    }

    // 1b-1. Landed Supply Airdrop Crates (high-tier military/survival supplies — persists as airdrop_pallet!)
    for (const drop of this.airdrops) {
      if (!drop.landed || drop.looted) continue;
      const d = checkAimRay(drop.x, drop.y + 0.5, drop.z, 3.8, 0.92);
      if (d !== null && d < bestDist) {
        bestDist = d;
        bestPrompt = '[F] Search Supply Airdrop Crate';
        bestAction = () => {
          drop.looted = true;
          const entry = this.airdropMeshes.get(drop.id);
          if (entry) {
            this.scene.remove(entry.grp);
            this.disposeWorldEventVisual(entry.grp, entry.beaconMat);
            this.airdropMeshes.delete(drop.id);
          }
          const grid = generateContainerLootGrid('airdrop_supply', drop.id * 977 + Math.round(drop.x * 13), 12, 0.3, this.lootDifficulty);
          const expBiome = sampleExpansionBiomeAt(drop.x, drop.z, this.genWorld.seed);
          for (const ed of rollExpansionLootForContainer(expBiome, drop.id * 419 + 77, 2)) {
            addItemToGrid(grid, ed);
          }
          const tempContainer: WorldContainer = {
            id: `airdrop_${drop.id}`,
            kind: 'airdrop_pallet',
            label: 'Supply Airdrop Pallet',
            x: drop.x,
            y: drop.y,
            z: drop.z,
            yaw: 0,
            searchable: true,
            opened: true,
            lootTier: 'airdrop',
            slots: grid,
          };
          this.containers.push(tempContainer);
          this.furnitureRenderer.sync(this.containers, this.isSubchunkReadyForProps);
          this.pushFeed('Opened Supply Airdrop Pallet!');
          this.openContainerModal(tempContainer);
        };
      }
    }

    // 1b-1b. Distress Beacon Trail Caches
    for (const cache of this.distressCaches) {
      if (cache.looted) continue;
      const d = checkAimRay(cache.x, cache.y + 0.35, cache.z, 3.8, 0.85);
      if (d !== null && d < bestDist) {
        bestDist = d;
        bestPrompt = '[F] Search Distress Beacon Cache';
        bestAction = () => {
          cache.looted = true;
          const entry = this.distressCacheMeshes.get(cache.id);
          if (entry) {
            this.scene.remove(entry.grp);
            this.disposeWorldEventVisual(entry.grp, entry.beaconMat);
            this.distressCacheMeshes.delete(cache.id);
          }
          const grid = generateContainerLootGrid('distress_beacon', cache.id * 613 + Math.round(cache.z * 17), 12, 0.2, this.lootDifficulty);
          const tempContainer: WorldContainer = {
            id: `distress_${cache.id}`,
            kind: 'distress_cache',
            label: 'Distress Beacon Cache',
            x: cache.x,
            y: cache.y,
            z: cache.z,
            yaw: 0,
            searchable: true,
            opened: true,
            lootTier: 'distress',
            slots: grid,
          };
          this.containers.push(tempContainer);
          this.furnitureRenderer.sync(this.containers, this.isSubchunkReadyForProps);
          this.pushFeed('Opened Distress Beacon Cache!');
          this.openContainerModal(tempContainer);
        };
      }
    }

    // 1b-2. Moored 2-Person Tandem River Kayaks
    if (this.mountedBikeId === null && this.mountedKayakId === null) {
      for (const kayak of this.kayaks) {
        const d = checkAimRay(kayak.x, kayak.y + 0.35, kayak.z, 3.9, 0.88);
        if (d !== null && d < bestDist) {
          const seat = canBoardVehicleSeat(kayak.mounted, kayak.passengerMounted, this.keys.has('ShiftLeft'));
          if (seat === null) continue;
          bestDist = d;
          bestPrompt =
            seat === 1
              ? '[F] Board Kayak (Passenger Seat — Aim & Shoot)'
              : '[F] Paddle 2-Person Kayak (Hold Shift for Passenger)';
          bestAction = () => {
            if (seat === 1) {
              kayak.passengerMounted = true;
            } else {
              kayak.mounted = true;
            }
            this.mountedKayakId = kayak.id;
            this.mountedVehicleSeat = seat;
            this.mouseRightDown = false;
            this.binocularsActive = false;
            this.bikeHeadYawOffset = 0;
            this.kayakSteerInput = 0;
            this.player.pitch = -0.06;
            this.player.yaw = kayak.yaw - Math.PI;
            this.activeSearch = null;
            if (seat === 1) {
              this.applyActiveHotbarToViewmodel();
              this.pushFeed('Boarded kayak rear seat — look around & shoot freely, [F] exit.');
            } else {
              this.viewmodel.setMode('kayak');
              this.audio.playFoliageRustle();
              this.pushFeed('Boarded 2-person kayak — W/S paddle (uses stamina), A/D steer, [F] exit.');
            }
            this.emitHud();
          };
        }
      }
    }

    // 1c. Lootable Abandoned Cars & Wrecked Ambulances (expanded detection cone for long vehicle meshes)
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      if (!isVehiclePropKind(p.kind)) continue;
      const d = checkAimRay(p.x, p.y + 0.95, p.z, p.kind === 'moving_truck' ? 5.6 : 4.9, 0.78);
      if (d !== null && d < bestDist) {
        bestDist = d;
        const vehKey = `veh_${p.kind}_${Math.round(p.x * 2)}_${Math.round(p.z * 2)}`;
        const isCharred = p.meta === 'charred';
        const baseVehLabel =
          p.kind === 'moving_truck'
            ? 'Moving Truck Cargo'
            : p.kind === 'broken_ambulance'
              ? 'Wrecked Ambulance'
              : p.kind === 'broken_pickup'
                ? 'Abandoned Pickup'
                : 'Rusted Sedan';
        const vehLabel = isCharred ? `Charred ${baseVehLabel}` : baseVehLabel;
        const alreadySearched = this.openedSearchKeys.has(vehKey);
        bestPrompt = alreadySearched ? `[F] Open ${vehLabel}` : `[F] Search ${vehLabel}`;
        bestAction = () => {
          let vehCnt = this.vehicleContainers.get(vehKey);
          if (!vehCnt) {
            vehCnt = {
              id: vehKey,
              kind: p.kind === 'broken_ambulance' ? 'ambulance_med' : 'crate',
              label: vehLabel,
              x: p.x,
              y: p.y,
              z: p.z,
              yaw: p.yaw,
              searchable: true,
              lootTier:
                p.kind === 'broken_ambulance'
                  ? 'car_ambulance'
                  : p.kind === 'broken_pickup' || p.kind === 'moving_truck'
                    ? 'car_pickup'
                    : 'car_sedan',
              opened: false,
              slots: null,
            };
            this.vehicleContainers.set(vehKey, vehCnt);
          }
          const resolvedCnt = vehCnt;
          this.startTimedSearch(vehKey, vehLabel, p.x, p.z, 2.0, () => this.openContainerModal(resolvedCnt));
        };
      }
    }

    // 1d. Lootable Roadside Skeletons & Dead Bodies (corpse_survivor / corpse_worker / skeleton)
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      if (p.kind !== 'skeleton' && p.kind !== 'corpse_survivor' && p.kind !== 'corpse_worker') continue;
      const d = checkAimRay(p.x, p.y + 0.35, p.z, 3.6, 0.86);
      if (d !== null && d < bestDist) {
        bestDist = d;
        const bodyKey = `body_${p.kind}_${Math.round(p.x * 2)}_${Math.round(p.z * 2)}`;
        const alreadySearched = this.openedSearchKeys.has(bodyKey);
        const bodyLabel =
          p.kind === 'corpse_survivor'
            ? 'Fallen Survivor'
            : p.kind === 'corpse_worker'
              ? 'Fallen Worker'
              : 'Roadside Remains';
        bestPrompt = alreadySearched ? `[F] Open ${bodyLabel}` : `[F] Search ${bodyLabel}`;
        bestAction = () => {
          let bodyCnt = this.vehicleContainers.get(bodyKey);
          if (!bodyCnt) {
            bodyCnt = {
              id: bodyKey,
              kind: 'crate',
              label: bodyLabel,
              x: p.x,
              y: p.y,
              z: p.z,
              yaw: p.yaw,
              searchable: true,
              lootTier: p.kind === 'skeleton' ? 'road_skeleton' : 'civilian',
              opened: false,
              slots: null,
            };
            this.vehicleContainers.set(bodyKey, bodyCnt);
          }
          const resolvedCnt = bodyCnt;
          this.startTimedSearch(bodyKey, bodyLabel, p.x, p.z, 1.25, () => this.openContainerModal(resolvedCnt));
        };
      }
    }

    // Helper for exact rendered-corpse bounding box raycast (so loot target matches visible fallen model!)
    _corpseRay.origin.set(eyeX, eyeY, eyeZ);
    _corpseRay.direction.set(fwd.x, fwd.y, fwd.z);
    const checkCorpseBox = (boxOk: boolean, fx: number, fy: number, fz: number, maxRange: number, fallbackMinDot = 0.91): number | null => {
      if (boxOk) {
        _corpseBox.expandByScalar(0.14);
        const hitPt = _corpseRay.intersectBox(_corpseBox, _corpseHitPt);
        if (hitPt) {
          const d = hitPt.distanceTo(_corpseRay.origin);
          if (d <= Math.min(maxRange, maxOcclusionDist)) return d;
        }
        return null;
      }
      return checkAimRay(fx, fy, fz, maxRange, fallbackMinDot);
    };

    // 2. Frontier Townsfolk & Wandering Survivors (talk if alive, loot if dead)
    for (const npc of this.npcs) {
      if (!npc.alive) {
        const boxOk = this.npcRenderer.getWorldBounds(npc.id, _corpseBox);
        const d = checkCorpseBox(boxOk, npc.x, npc.y + 0.25, npc.z, 3.6, 0.91);
        if (d !== null && d < bestDist) {
          bestDist = d;
          const nKey = `npc_${npc.id}`;
          bestPrompt = this.openedSearchKeys.has(nKey) ? `[F] Open ${npc.name}` : `[F] Search ${npc.name}`;
          bestAction = () => {
            const refNpc = npc as FrontierNpc & { lootGrid?: Array<InventorySlotItem | null> };
            if (!refNpc.lootGrid) {
              refNpc.lootGrid = generateCorpseLootGrid('zombie', npc.id.length * 31, undefined, undefined, this.lootDifficulty);
            }
            this.startTimedSearch(nKey, npc.name, npc.x, npc.z, 1.15, () =>
              this.openCorpseLootModal(nKey, npc.name, 'Fallen Survivor Corpse', refNpc.lootGrid!),
            );
          };
        }
        continue;
      }
      const d = checkAimRay(npc.x, npc.y + 1.25, npc.z, 3.6, 0.945);
      if (d !== null && d < bestDist) {
        bestDist = d;
        bestPrompt = `[F] Talk to ${npc.name} (${npc.role})`;
        bestAction = () => this.openNpcDialogue(npc);
      }
    }

    // 3. Fallen Corpses (Infected, Raiders, Animals, Grounded Birds) — raycast exact 3D body bounds!
    for (const r of this.raiders) {
      if (r.alive) continue;
      const boxOk = this.raiderRenderer.getWorldBounds(r.id, _corpseBox);
      const d = checkCorpseBox(boxOk, r.x, r.y + 0.25, r.z, 3.6, 0.91);
      if (d !== null && d < bestDist) {
        bestDist = d;
        const rKey = `raider_${r.id}`;
        bestPrompt = this.openedSearchKeys.has(rKey) ? `[F] Open ${r.name}` : `[F] Search ${r.name}`;
        bestAction = () =>
          this.startTimedSearch(rKey, r.name, r.x, r.z, 1.15, () =>
            this.openCorpseLootModal(r.id, r.name, 'Outlaw Raider Corpse', r.lootGrid),
          );
      }
    }
    for (const inf of this.infected) {
      if (inf.alive) continue;
      const boxOk = this.infectedRenderer.getWorldBounds(inf.id, _corpseBox);
      const d = checkCorpseBox(boxOk, inf.x, inf.y + 0.25, inf.z, 3.6, 0.91);
      if (d !== null && d < bestDist) {
        bestDist = d;
        const iKey = `inf_${inf.id}`;
        bestPrompt = this.openedSearchKeys.has(iKey)
          ? `[F] Open ${inf.archetype.replace(/_/g, ' ')}`
          : `[F] Search ${inf.archetype.replace(/_/g, ' ')}`;
        bestAction = () => {
          const refInf = inf as InfectedEntity & { lootGrid?: Array<InventorySlotItem | null> };
          if (!refInf.lootGrid) {
            const kind: CorpseLootKind = inf.archetype === 'uranium_ghoul' ? 'ghoul' : 'zombie';
            refInf.lootGrid = generateCorpseLootGrid(kind, inf.id, inf.archetype, inf.outfitId, this.lootDifficulty);
          }
          this.startTimedSearch(iKey, 'Infected Corpse', inf.x, inf.z, 1.05, () =>
            this.openCorpseLootModal(iKey, 'Infected Corpse', 'Search pockets & take worn clothing', refInf.lootGrid!),
          );
        };
      }
    }
    for (const a of this.wildlife) {
      if (a.alive) continue;
      const boxOk = this.wildlifeRenderer.getAnimalWorldBounds(a.id, _corpseBox);
      const d = checkCorpseBox(boxOk, a.x, a.y + 0.3, a.z, 3.8, 0.9);
      if (d !== null && d < bestDist) {
        bestDist = d;
        const spec = ANIMAL_SPECS[a.species];
        const hasKnife = this.playerHasBlade();
        bestPrompt = hasKnife
          ? `[F] Skin & Dress ${spec.label}`
          : `[F] Requires a knife — craft a Stone Knife from Stone + Stick + Thatch`;
        bestAction = () => {
          if (!this.playerHasBlade()) {
            this.pushBanner('Requires a knife — craft a Stone Knife from Flint + Stick + Thatch');
            return;
          }
          const skinKey = `skin_${a.id}`;
          this.startTimedSearch(skinKey, `Skinning ${spec.label}`, a.x, a.z, 1.85, () => {
            a.skinned = true;
            const bloodY = this.world.getGroundHeightAt(a.x, a.z);
            this.decalManager.spawnBloodDecal(a.x, bloodY, a.z, 0, 1, 0, 0.85 + spec.bodyRadius * 0.65);
            this.spawnParticles(a.x, a.y + 0.32, a.z, 16, 0x8a1c18, 2.2, 0.08);
            this.player.bio.stamina = Math.max(0, this.player.bio.stamina - 8);
            const refA = a as WildlifeEntity & { lootGrid?: Array<InventorySlotItem | null> };
            if (!refA.lootGrid) {
              const lootKind: CorpseLootKind =
                a.species === 'elk'
                  ? 'elk'
                  : a.species === 'cow'
                    ? 'cow'
                    : a.species === 'black_bear'
                      ? 'black_bear'
                      : a.species === 'coyote'
                        ? 'coyote'
                        : a.species === 'timber_wolf'
                          ? 'wolf'
                          : a.species === 'giant_spider' || a.species === 'bark_scorpion'
                            ? 'spider'
                            : 'deer';
              refA.lootGrid = generateCorpseLootGrid(lootKind, a.id, undefined, undefined, this.lootDifficulty);
              addSkillXp(this.skills, 'hunting', 26);
              this.pushFeed(`Field dressed ${spec.label} — take meat, hide & bone from carcass.`);
            }
            this.openCorpseLootModal(`ani_${a.id}`, spec.label, 'Field dress carcass', refA.lootGrid);
          });
        };
      }
    }
    for (const b of this.birds) {
      if (b.alive || !b.grounded || b.harvested) continue;
      const d = checkAimRay(b.x, b.y + 0.15, b.z, 3.4, 0.93);
      if (d !== null && d < bestDist) {
        bestDist = d;
        bestPrompt = `[F] Gather ${BIRD_SPECS[b.species].label}`;
        bestAction = () => {
          b.harvested = true;
          this.pouch.rawPoultry += 1;
          this.pouch.feathers += BIRD_SPECS[b.species].yieldFeathers;
          addSkillXp(this.skills, 'hunting', 20);
          this.audio.playGatherChime();
          this.pushFeed(`Plucked ${BIRD_SPECS[b.species].label} (+1 Raw Fowl, +${BIRD_SPECS[b.species].yieldFeathers} Feathers).`);
          this.wildlifeRenderer.sync(this.wildlife, this.birds, undefined, this.player.x, this.player.z);
          this.emitHud();
        };
      }
    }

    // 4. Ground Pickup Loot Items
    for (const l of this.worldLoot) {
      if (l.pickedUp) continue;
      const d = checkAimRay(l.x, l.y + 0.25, l.z, 3.4, 0.935);
      if (d !== null && d < bestDist) {
        bestDist = d;
        bestPrompt = `[F] Pick Up ${l.label}`;
        bestAction = () => this.collectWorldLootItem(l);
      }
    }

    // 5. Readable Wall Decals
    for (const dec of this.genWorld.wallDecals) {
      const d = checkAimRay(dec.x, dec.y, dec.z, 3.2, 0.95);
      if (d !== null && d < bestDist) {
        bestDist = d;
        bestPrompt = `[F] Read "${dec.title}"`;
        bestAction = () => {
          this.inspectedNote = dec;
          this.setExternalModalOpen(false);
          if (document.pointerLockElement === this.renderer.domElement) {
            document.exitPointerLock?.();
          }
          this.emitHud();
        };
      }
    }

    // 5b. Bespoke 3×2×2 Workbenches (compound model ray-AABB interaction detection across entire 3D bench model)
    for (let i = 0; i < this.placedWorkbenches.length; i++) {
      const wb = this.placedWorkbenches[i];
      const colliders = WorkbenchSceneRenderer.buildColliders([wb]);
      for (let c = 0; c < colliders.length; c++) {
        const box = colliders[c];
        let tMin = 0;
        let tMax = Math.min(bestDist, 3.8);
        const slabCheck = (ro: number, rd: number, mn: number, mx: number): boolean => {
          if (Math.abs(rd) < 1e-6) return ro >= mn && ro <= mx;
          let t1 = (mn - ro) / rd;
          let t2 = (mx - ro) / rd;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tMin = Math.max(tMin, t1);
          tMax = Math.min(tMax, t2);
          return tMin <= tMax;
        };
        if (
          slabCheck(_eye.x, _fwd.x, box.minX, box.maxX) &&
          slabCheck(_eye.y, _fwd.y, box.minY, box.maxY) &&
          slabCheck(_eye.z, _fwd.z, box.minZ, box.maxZ) &&
          tMin >= 0 &&
          tMin < bestDist
        ) {
          bestDist = tMin;
          const wk = wb.kind;
          bestPrompt = `[F] Craft at ${wk.toUpperCase()} Bench`;
          bestAction = () => {
            this.nearBench = wk;
            this.interactedBench = {
              kind: wk,
              x: (wb.vx + 0.5) * VOXEL_SIZE,
              y: (wb.vy + 0.5) * VOXEL_SIZE,
              z: (wb.vz + 0.5) * VOXEL_SIZE,
            };
            this.preferredDrawerTab = 'crafting';
            this.onModalAction?.('toggle_drawer');
          };
        }
      }
    }

    // 6. Interactive Voxel Blocks Directly Under Center Crosshair!
    if (voxHit && voxHit.distanceM < bestDist) {
      const tr = getBlockTrait(voxHit.blockId);
      if (tr?.isDoor || tr?.isTrapdoor) {
        bestPrompt = `[F] ${tr.doorOpen || tr.trapdoorOpen ? 'Close' : 'Open'} ${getBlockCatalogItem(voxHit.blockId)?.name ?? 'Door'}`;
        bestAction = () => this.toggleDoorOrTrapdoorAt(voxHit.vx, voxHit.vy, voxHit.vz);
      } else if (tr?.workstationKind) {
        const wk = tr.workstationKind;
        const isCookStation = wk === 'campfire' || wk === 'cooking' || (wk as string) === 'stove';
        const isMyCampfireKit =
          voxHit.blockId === BLOCK_IDS.CAMPFIRE_HEARTH &&
          this.activeCampfireKitPos !== null &&
          this.activeCampfireKitPos.vx === voxHit.vx &&
          this.activeCampfireKitPos.vy === voxHit.vy &&
          this.activeCampfireKitPos.vz === voxHit.vz;
        bestPrompt = isMyCampfireKit
          ? `[F] Cook | [G] Take Down Campfire Kit`
          : voxHit.blockId === BLOCK_IDS.CAMPFIRE_HEARTH && this.activeCampfireKitPos === null
            ? `[F] Cook | [G] Pack Up Campfire Kit`
            : isCookStation
              ? `[F] Cook at ${wk.toUpperCase()}`
              : `[F] Craft at ${wk.toUpperCase()} Bench`;
        bestAction = () => {
          this.nearBench = wk;
          this.interactedBench = {
            kind: wk,
            x: (voxHit.vx + 0.5) * VOXEL_SIZE,
            y: (voxHit.vy + 0.5) * VOXEL_SIZE,
            z: (voxHit.vz + 0.5) * VOXEL_SIZE,
          };
          if (isCookStation) {
            this.openCookingStationAt(voxHit.vx, voxHit.vy, voxHit.vz, wk as CookStationKind);
          } else {
            this.preferredDrawerTab = 'crafting';
            this.onModalAction?.('toggle_drawer');
          }
        };
      } else if (
        voxHit.blockId === BLOCK_IDS.BERRY_BUSH_RIPE ||
        voxHit.blockId === BLOCK_IDS.HUCKLEBERRY_BUSH_RIPE
      ) {
        bestPrompt = `[F] Harvest Berries`;
        bestAction = () => {
          this.world.setBlock(voxHit.vx, voxHit.vy, voxHit.vz, BLOCK_IDS.BERRY_BUSH_BARE, true);
          this.world.berryRegrowQueue.push({ vx: voxHit.vx, vy: voxHit.vy, vz: voxHit.vz, timer: 45 });
          this.addItemOrDrop(makeMedicalInventoryItem('huckleberries', 2));
          this.audio.playGatherChime();
          this.pushFeed('Gathered +2 Wild Berries.');
          this.remeshAllDirtySubchunks(4.0);
        };
      } else if (voxHit.blockId === BLOCK_IDS.CANNABIS_CROP) {
        bestPrompt = `[F] Harvest Wild Hemp`;
        bestAction = () => this.breakVoxelAndCollect(voxHit.vx, voxHit.vy, voxHit.vz, voxHit.blockId, 'empty_hand');
      } else if (voxHit.blockId === BLOCK_IDS.PSILOCYBIN_MUSHROOM) {
        bestPrompt = `[F] Pick Psilocybin Cap`;
        bestAction = () => this.breakVoxelAndCollect(voxHit.vx, voxHit.vy, voxHit.vz, voxHit.blockId, 'empty_hand');
      } else if (voxHit.blockId === BLOCK_IDS.LIONS_MANE_MUSHROOM) {
        bestPrompt = `[F] Pick Lion's Mane`;
        bestAction = () => this.breakVoxelAndCollect(voxHit.vx, voxHit.vy, voxHit.vz, voxHit.blockId, 'empty_hand');
      } else if (voxHit.blockId === BLOCK_IDS.REISHI_MUSHROOM) {
        bestPrompt = `[F] Pick Reishi Fungus`;
        bestAction = () => this.breakVoxelAndCollect(voxHit.vx, voxHit.vy, voxHit.vz, voxHit.blockId, 'empty_hand');
      } else if (voxHit.blockId === BLOCK_IDS.AMANITA_MUSHROOM) {
        bestPrompt = `[F] Pick Amanita (Toxic)`;
        bestAction = () => this.breakVoxelAndCollect(voxHit.vx, voxHit.vy, voxHit.vz, voxHit.blockId, 'empty_hand');
      } else if (voxHit.blockId === BLOCK_IDS.YARROW) {
        bestPrompt = `[F] Gather Yarrow Herb`;
        bestAction = () => this.breakVoxelAndCollect(voxHit.vx, voxHit.vy, voxHit.vz, voxHit.blockId, 'empty_hand');
      } else if (voxHit.blockId === BLOCK_IDS.GROUND_ROCK_NODE) {
        bestPrompt = `[F] Pick Up Rock`;
        bestAction = () => this.breakVoxelAndCollect(voxHit.vx, voxHit.vy, voxHit.vz, voxHit.blockId, 'empty_hand');
      } else if (voxHit.blockId === BLOCK_IDS.FALLEN_BRANCH_NODE) {
        bestPrompt = `[F] Pick Up Fallen Branch`;
        bestAction = () => this.breakVoxelAndCollect(voxHit.vx, voxHit.vy, voxHit.vz, voxHit.blockId, 'empty_hand');
      } else if (voxHit.blockId === BLOCK_IDS.TREE_SIDE_BRANCH) {
        bestPrompt = `[F] Snap Branch (+2 Sticks)`;
        bestAction = () => this.breakVoxelAndCollect(voxHit.vx, voxHit.vy, voxHit.vz, voxHit.blockId, 'empty_hand');
      }
    }

    // 7. Overhead Trapdoor Assist (standing underneath or climbing a watchtower ladder!)
    if (!bestAction) {
      const pvx = Math.floor(this.player.x / VOXEL_SIZE);
      const pvz = Math.floor(this.player.z / VOXEL_SIZE);
      const baseVy = Math.floor((this.player.y + 0.6) / VOXEL_SIZE);
      const maxOff = this.player.onLadder ? 5 : 4;
      outerTrap:
      for (let dy = 1; dy <= maxOff; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            const bid = this.world.getBlock(pvx + dx, baseVy + dy, pvz + dz);
            const tr = getBlockTrait(bid);
            if (tr?.isTrapdoor) {
              const tx = pvx + dx;
              const ty = baseVy + dy;
              const tz = pvz + dz;
              bestPrompt = `[F] ${tr.trapdoorOpen ? 'Close' : 'Open'} ${getBlockCatalogItem(bid)?.name ?? 'Trapdoor'}`;
              bestAction = () => this.toggleDoorOrTrapdoorAt(tx, ty, tz);
              break outerTrap;
            }
          }
        }
      }
    }

    return { prompt: bestPrompt, action: bestAction };
  }

  private performCrosshairInteract(): void {
    const res = this.computeCrosshairTarget();
    if (res.action) res.action();
  }

  private openContainerModal(cnt: WorldContainer): void {
    if (this.mpClient?.getStatus() === 'connected') {
      if (this.mpClient.isContainerLockedByOther(cnt.id)) {
        this.pushBanner('Another survivor is currently looting that container.');
        this.emitHud();
        return;
      }
      this.mpContainerId = cnt.id;
      this.mpClient.send({ type: 'container_open', containerId: cnt.id });
    }
    if (!cnt.slots) {
      const tier = mapContainerToLootTier(cnt);
      const seed = Math.abs(Math.round(cnt.x * 131 + cnt.z * 977 + this.genWorld.seed));
      const gLuck = computeGearStats(this.equippedGear, this.skills.endurance.level).lootLuckBonus;
      const slotCount = cnt.id.startsWith('veh_moving_truck_') ? MOVING_TRUCK_CARGO_SLOTS : 12;
      cnt.slots = generateContainerLootGrid(tier, seed, slotCount, gLuck, this.lootDifficulty);
      if (cnt.label === 'Pilot Flight Duffel Bag') {
        addItemToGrid(cnt.slots, makeWeaponInventoryItem('wpn_slingshot', FIREARM_DISPLAY_LABELS.wpn_slingshot));
        addItemToGrid(cnt.slots, makeAmmoInventoryItem('rocks', 8));
      } else if ((tier === 'campsite_pack' || tier === 'gun_shop' || tier === 'raider_cache' || tier === 'vault_locker') && ((seed >>> 5) % 100) < 12) {
        addItemToGrid(cnt.slots, makeWeaponInventoryItem('wpn_slingshot_pro', 'Wrist-Brace Metal Slingshot'));
        addItemToGrid(cnt.slots, makeAmmoInventoryItem('rocks', 10));
      }
      // Optional findable Moped Cargo Crate (can be strapped onto any moped's 2nd seat!)
      if ((tier === 'car_pickup' || tier === 'campsite_pack' || tier === 'silo_crate' || tier === 'raider_cache') && ((seed >>> 3) % 100) < 28) {
        addItemToGrid(cnt.slots, createMopedCrateItem(`${seed}`));
      }
      // Scarce expansion supplement: 30% (+ luck) chance for 1 bonus item instead of guaranteed 3
      const expRoll = ((seed * 2654435761) >>> 0) / 4294967296;
      if (expRoll < Math.min(0.65, 0.30 + gLuck * 0.5)) {
        const expBiome = sampleExpansionBiomeAt(cnt.x, cnt.z, this.genWorld.seed);
        const expDrops = rollExpansionLootForContainer(expBiome, seed ^ 0x41a3, 1);
        for (const drop of expDrops) {
          addItemToGrid(cnt.slots, drop);
        }
      }
    }
    this.openLootRef = { grid: cnt.slots, container: cnt };
    this.openLootTarget = {
      targetId: cnt.id,
      kind: 'container',
      title: cnt.label,
      subtitle: 'Drag & drop or double-click items to move to your backpack',
      slots: [...cnt.slots],
    };
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.audio.playContainerOpen(cnt.kind);
    this.emitHud();
  }

  private openCorpseLootModal(
    id: string | number,
    title: string,
    subtitle: string,
    grid: Array<InventorySlotItem | null>,
  ): void {
    this.openLootRef = { grid };
    this.openLootTarget = {
      targetId: String(id),
      kind: 'corpse',
      title,
      subtitle,
      slots: [...grid],
    };
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.audio.playGatherChime();
    this.emitHud();
  }

  private openNpcDialogue(npc: FrontierNpc): void {
    this.checkQuestInventoryProgress();
    const npcQuests = this.quests.filter((q) => npc.questIds.includes(q.id));
    const idleText = npc.isWanderer
      ? buildDynamicSurvivorLine(
          {
            biomeName: getBiomeAt(
              Math.floor(npc.x / VOXEL_SIZE),
              Math.floor(npc.z / VOXEL_SIZE),
              this.genWorld.seed,
            ).replace(/_/g, ' '),
            isNight: this.climate.timeOfDayHours < 6 || this.climate.timeOfDayHours >= 20,
            isRaining: this.climate.rainIntensity > 0.2,
            nearbyRaiders: this.raiders.some(
              (r) => r.alive && Math.hypot(r.x - npc.x, r.z - npc.z) < 65,
            ),
            nearbyZombies: this.infected.some(
              (z) => z.alive && Math.hypot(z.x - npc.x, z.z - npc.z) < 42,
            ),
            playerLowHp: this.player.bio.bloodMl < 3600,
            playerArmed: Boolean(this.getActiveWeaponState()),
            teamName: this.playerTeam ?? null,
            role: npc.role,
            isLeader: Boolean(npc.isLeader),
          },
          Math.floor(this.simTime * 3) + npc.id.length * 17,
        )
      : npc.idleLines[Math.floor(Math.random() * npc.idleLines.length)] ?? npc.greeting;
    const repInfo = getReputationTier(this.townReputation);
    const shopOffers = getShopOffersForNpc(
      npc.id,
      this.townReputation,
      this.pouch as unknown as Record<string, number | undefined>,
      this.skills.charisma.level,
      this.skills.persuasion.level,
    );
    const scarMention =
      !npc.isWanderer && Math.random() < 0.35
        ? SCAR_DIALOGUE_LINES[Math.floor(Math.random() * SCAR_DIALOGUE_LINES.length)]
        : null;
    this.activeNpcDialogue = {
      npcId: npc.id,
      npcName: npc.name,
      npcRole: npc.role,
      text: npc.isWanderer
        ? `${npc.greeting} ${idleText}`
        : npcQuests.some((q) => q.status === 'available' || (q.status === 'active' && q.currentCount >= q.targetCount))
          ? scarMention ? `${npc.greeting} ${scarMention}` : npc.greeting
          : `${npc.greeting} ${scarMention ?? idleText}`,
      quests: npcQuests,
      townReputation: this.townReputation,
      repTierLabel: repInfo.label,
      repDiscountPct: repInfo.discountPct,
      repTierColor: repInfo.color,
      shopOffers: shopOffers.length > 0 ? shopOffers : undefined,
      isDoctor: Boolean(npc.isDoctor),
      scripWallet: this.scripWallet,
      doctorTreatments: npc.isDoctor ? DOCTOR_TREATMENTS : undefined,
    };
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.emitHud();
  }

  private collectWorldLootItem(l: WorldLootItem): void {
    const rejectFull = (): void => {
      this.audio.playInventoryFull();
      this.pushFeed('Backpack full — make room to pick up.');
    };
    const tryAdd = (item: InventorySlotItem): boolean => {
      if (!this.canFitInventoryItem(item)) {
        rejectFull();
        return false;
      }
      addItemToGrid(this.inventory.slots, item);
      this.syncEquippedPassivesFromInventory();
      this.rebuildHotbarWheel();
      return true;
    };

    if (l.kind === 'block' && l.blockId !== undefined) {
      const qty = Math.max(1, l.quantity ?? 1);
      const bItem = makeBlockInventoryItem(l.blockId, qty);
      if (!tryAdd(bItem)) return;
      this.pushFeed(`Picked up ${bItem.name}${qty > 1 ? ` (×${qty})` : ''}.`);
    } else if (l.expansionItemId) {
      const expItem = makeExpansionInventoryItem(l.expansionItemId, l.expansionQty ?? 1);
      if (expItem) {
        if (!tryAdd(expItem)) return;
        this.pushFeed(`Picked up ${expItem.name}${expItem.quantity > 1 ? ` (×${expItem.quantity})` : ''}.`);
      }
    } else if (l.kind === 'attachment' && l.attachmentId) {
      const attItem = makeAttachmentInventoryItem(l.attachmentId);
      if (attItem) {
        if (!tryAdd(attItem)) return;
        this.pushFeed(`Picked up ${attItem.name} — press [V] on a gun to mount.`);
      }
    } else if (l.kind === 'cookware' && l.cookwareId) {
      const cwItem = makeCookwareInventoryItem(l.cookwareId);
      if (!tryAdd(cwItem)) return;
      this.pushFeed(`Picked up ${cwItem.name}.`);
    } else if (l.kind === 'melee' && l.meleeId) {
      if (!tryAdd(makeMeleeInventoryItem(l.meleeId))) return;
      this.pushFeed(`Picked up ${MELEE_WEAPONS[l.meleeId]?.name ?? l.label}.`);
    } else if (l.kind === 'gear' && l.gearId) {
      if (!tryAdd(makeGearInventoryItem(l.gearId))) return;
      this.pushFeed(`Picked up ${l.label}.`);
    } else if (l.kind === 'meat') {
      const isRaw = l.foodDoneness === 'raw' || l.subKind === 'raw_venison' || l.subKind === 'raw_poultry';
      const fk = l.foodItemKey ?? (l.subKind === 'raw_poultry' ? 'raw_poultry' : isRaw ? 'raw_venison' : 'cooked_meat');
      if (!tryAdd(makeFoodInventoryItem(fk, 1, { doneness: l.foodDoneness ?? (isRaw ? 'raw' : 'cooked') }))) return;
      this.pushFeed(`Picked up ${l.label}.`);
    } else if (l.kind === 'drink') {
      const ek = l.subKind === 'murky_water' ? 'murky_water' : 'water_bottle';
      if (!tryAdd(makeMedicalInventoryItem(ek, 1))) return;
      this.pushFeed(`Picked up ${l.label}.`);
    } else if (l.kind === 'gun' && l.weaponCode) {
      const wItem = makeWeaponInventoryItem(l.weaponCode, l.label);
      if (!tryAdd(wItem)) return;
      if (!this.ownedWeaponCodes.includes(l.weaponCode)) {
        this.ownedWeaponCodes.push(l.weaponCode);
      }
      if (l.attachments) {
        this.weaponAttachments[l.weaponCode] = { ...createDefaultWeaponAttachments(l.weaponCode), ...l.attachments };
        this.syncWeaponStatsFromAttachments(l.weaponCode);
      }
      const w = this.weaponsByCode[l.weaponCode];
      if (w && l.ammoInMag !== undefined) {
        w.ammoInMag = Math.min(w.magCapacity, w.ammoInMag + l.ammoInMag);
      }
      const aKey = getWeaponAmmoKey(l.weaponCode);
      this.ammoReserves[aKey] = (this.ammoReserves[aKey] ?? 0) + (l.reserveAmmo ?? 10);
      this.rebuildHotbarWheel();
      const idx = this.hotbarWheel.findIndex((h) => h.weaponCode === l.weaponCode);
      if (idx >= 0) this.selectHotbarIndex(idx);
      this.pushBanner(`Picked Up ${l.label}!`);
    } else if (l.kind === 'ammo') {
      const amt = l.ammoAmount ?? 6;
      if (l.ammoKey && l.ammoKey in this.ammoReserves) {
        this.ammoReserves[l.ammoKey] = (this.ammoReserves[l.ammoKey] ?? 0) + amt;
        this.pushFeed(`Picked up +${amt} ${l.label}.`);
      } else {
        this.ammoReserves.rifle3006 += amt;
        this.ammoReserves.pistol9mm += amt;
        this.pushFeed(`Picked up +${amt} mixed ammunition.`);
      }
    } else if (l.kind === 'bandage') {
      if (!tryAdd(makeMedicalInventoryItem('bandage', 1))) return;
      this.pushFeed('Picked up Hemostatic Bandage.');
    } else if (l.kind === 'medkit') {
      const ek = l.subKind && ['charcoal', 'antibiotics', 'antiseptic', 'electrolytes', 'suture_kit', 'stim_injector', 'painkillers', 'splint', 'ki_tablet'].includes(l.subKind)
        ? (l.subKind as NonNullable<InventorySlotItem['effectKind']>)
        : 'painkillers';
      if (!tryAdd(makeMedicalInventoryItem(ek, 1))) return;
      if (!l.subKind && this.canFitInventoryItem(makeMedicalInventoryItem('bandage', 1))) {
        addItemToGrid(this.inventory.slots, makeMedicalInventoryItem('bandage', 1));
      }
      this.pushFeed(`Picked up ${l.label}.`);
    } else if (l.kind === 'ration') {
      if (!tryAdd(makeMedicalInventoryItem('ration', 1))) return;
      this.pushFeed('Picked up Canned Ranch Stew.');
    } else if (l.kind === 'material' && l.subKind && l.subKind in this.pouch) {
      (this.pouch as unknown as Record<string, number>)[l.subKind] += l.expansionQty ?? 2;
      this.pushFeed(`Picked up ${l.label}.`);
    } else {
      this.pouch.iron += 1;
      this.pouch.brass += 2;
      this.pushFeed('Salvaged scrap iron & brass.');
    }
    l.pickedUp = true;
    if (this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'loot_pickup', lootId: String(l.id) });
    }
    this.audio.playGatherChime();
    this.lootRenderer.sync(this.worldLoot, this.player.x, this.player.z, this.simTime, this.settings.showGroundItemRings !== false);
    this.emitHud();
  }

  private toggleDoorOrTrapdoorAt(vx: number, vy: number, vz: number): void {
    const id = this.world.getBlock(vx, vy, vz);
    const swapMap: Record<number, number> = {
      [BLOCK_IDS.PINE_DOOR_PANEL]: BLOCK_IDS.PINE_DOOR_OPEN,
      [BLOCK_IDS.PINE_DOOR_OPEN]: BLOCK_IDS.PINE_DOOR_PANEL,
      [BLOCK_IDS.IRON_DOOR_CLOSED]: BLOCK_IDS.IRON_DOOR_OPEN,
      [BLOCK_IDS.IRON_DOOR_OPEN]: BLOCK_IDS.IRON_DOOR_CLOSED,
      [BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED]: BLOCK_IDS.VAULT_BLAST_DOOR_OPEN,
      [BLOCK_IDS.VAULT_BLAST_DOOR_OPEN]: BLOCK_IDS.VAULT_BLAST_DOOR_CLOSED,
      [BLOCK_IDS.WOOD_TRAPDOOR_CLOSED]: BLOCK_IDS.WOOD_TRAPDOOR_OPEN,
      [BLOCK_IDS.WOOD_TRAPDOOR_OPEN]: BLOCK_IDS.WOOD_TRAPDOOR_CLOSED,
      [BLOCK_IDS.VAULT_TRAPDOOR_CLOSED]: BLOCK_IDS.VAULT_TRAPDOOR_OPEN,
      [BLOCK_IDS.VAULT_TRAPDOOR_OPEN]: BLOCK_IDS.VAULT_TRAPDOOR_CLOSED,
    };

    const nextId = swapMap[id];
    if (nextId === undefined) return;

    const queue: Array<[number, number, number]> = [[vx, vy, vz]];
    const seen = new Set<string>([`${vx},${vy},${vz}`]);
    const toggleDoorBatch: NetVoxelDelta[] = [];
    while (queue.length > 0 && seen.size < 18) {
      const [cx, cy, cz] = queue.shift()!;
      this.world.setBlock(cx, cy, cz, nextId, false);
      toggleDoorBatch.push({ vx: cx, vy: cy, vz: cz, blockId: nextId });
      const dirs: Array<[number, number, number]> = [
        [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
      ];
      for (const [dx, dy, dz] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        const nz = cz + dz;
        const k = `${nx},${ny},${nz}`;
        if (!seen.has(k) && this.world.getBlock(nx, ny, nz) === id) {
          seen.add(k);
          queue.push([nx, ny, nz]);
        }
      }
    }

    this.recordVoxelBatch(toggleDoorBatch);
    const opening =
      nextId === BLOCK_IDS.PINE_DOOR_OPEN ||
      nextId === BLOCK_IDS.IRON_DOOR_OPEN ||
      nextId === BLOCK_IDS.VAULT_BLAST_DOOR_OPEN ||
      nextId === BLOCK_IDS.WOOD_TRAPDOOR_OPEN ||
      nextId === BLOCK_IDS.VAULT_TRAPDOOR_OPEN;
    const isIron = id === BLOCK_IDS.IRON_DOOR_CLOSED || id === BLOCK_IDS.IRON_DOOR_OPEN;
    this.audio.playDoorToggle(isIron, opening);
    this.soundStimuli.push({
      x: (vx + 0.5) * VOXEL_SIZE,
      y: (vy + 0.5) * VOXEL_SIZE,
      z: (vz + 0.5) * VOXEL_SIZE,
      db: isIron ? 58 : 44,
      age: 0,
    });
    if (!this.mpSuppressNetEmit && this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'door_toggle', vx, vy, vz, open: opening });
    }
    this.doorScanAccum = 1.0;
    this.doorRenderer.setDoorOpenImmediate(vx, vy, vz, opening);
    this.doorRenderer.forceScan();
    this.remeshAllDirtySubchunks(4.0);
  }

  private setNpcDoorOpen(vx: number, vy: number, vz: number, open: boolean): void {
    const srcId = open ? BLOCK_IDS.PINE_DOOR_PANEL : BLOCK_IDS.PINE_DOOR_OPEN;
    const dstId = open ? BLOCK_IDS.PINE_DOOR_OPEN : BLOCK_IDS.PINE_DOOR_PANEL;
    const cur = this.world.getBlock(vx, vy, vz);
    if (cur !== srcId) return;

    const queue: Array<[number, number, number]> = [[vx, vy, vz]];
    const seen = new Set<string>([`${vx},${vy},${vz}`]);
    const npcDoorBatch: NetVoxelDelta[] = [];
    while (queue.length > 0 && seen.size < 18) {
      const [cx, cy, cz] = queue.shift()!;
      this.world.setBlock(cx, cy, cz, dstId, true);
      npcDoorBatch.push({ vx: cx, vy: cy, vz: cz, blockId: dstId });
      const dirs: Array<[number, number, number]> = [
        [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
      ];
      for (const [dx, dy, dz] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        const nz = cz + dz;
        const k = `${nx},${ny},${nz}`;
        if (!seen.has(k) && this.world.getBlock(nx, ny, nz) === srcId) {
          seen.add(k);
          queue.push([nx, ny, nz]);
        }
      }
    }

    this.recordVoxelBatch(npcDoorBatch);
    this.doorRenderer.setDoorOpenImmediate(vx, vy, vz, open);
    const wx = (vx + 0.5) * VOXEL_SIZE;
    const wz = (vz + 0.5) * VOXEL_SIZE;
    if (Math.hypot(wx - this.player.x, wz - this.player.z) < 22) {
      this.audio.playDoorToggle(false, open);
    }
    if (!this.mpSuppressNetEmit && this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'door_toggle', vx, vy, vz, open });
    }
  }

  // =========================================================================
  // Main Loop & System Steps
  // =========================================================================

  private scheduleNextFrame(): void {
    if (this.disposed || this.pageHidden || this.contextLost) return;
    if (!this.isSoftwareGl) {
      if (this.mode === 'paused' || this.mode === 'dead') {
        this.idlePacingTimer = window.setTimeout(() => {
          this.idlePacingTimer = 0;
          if (!this.disposed && !this.pageHidden && !this.contextLost) {
            this.frameId = requestAnimationFrame(this.loop);
          }
        }, 120);
        return;
      }
      if (this.mode === 'title') {
        // Gentle ~30 FPS orbital menu pacing frees GPU/CPU headroom inside AI Studio iframe
        this.idlePacingTimer = window.setTimeout(() => {
          this.idlePacingTimer = 0;
          if (!this.disposed && !this.pageHidden && !this.contextLost) {
            this.frameId = requestAnimationFrame(this.loop);
          }
        }, 30);
        return;
      }
      this.frameId = requestAnimationFrame(this.loop);
      return;
    }
    // Software WebGL (SwiftShader) fence-sync pacing: yield so compositor & UI never starve
    const gl = this.renderer.getContext();
    const waitReady = (sync: WebGLSync | null) => {
      if (this.disposed || this.pageHidden || this.contextLost) {
        if (sync && gl instanceof WebGL2RenderingContext) gl.deleteSync(sync);
        return;
      }
      if (sync && gl instanceof WebGL2RenderingContext) {
        if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) {
          this.softwareGlPacingTimer = window.setTimeout(() => waitReady(sync), 8);
          return;
        }
        gl.deleteSync(sync);
      }
      this.softwareGlPacingTimer = window.setTimeout(() => {
        if (!this.disposed && !this.pageHidden && !this.contextLost) {
          this.frameId = requestAnimationFrame(this.loop);
        }
      }, this.mode === 'paused' || this.mode === 'dead' ? 140 : 40);
    };
    if (gl instanceof WebGL2RenderingContext) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      waitReady(sync);
    } else {
      waitReady(null);
    }
  }

  private loop = (nowMs: number): void => {
    if (this.disposed || this.pageHidden || this.contextLost) return;

    if (!this.isSoftwareGl) {
      const targetInterval = resolveTargetFrameIntervalMs(
        this.settings.frameLimitFps,
        this.settings.vsyncEnabled,
      );
      if (targetInterval > 0 && nowMs < this.nextFrameTargetMs - 0.5) {
        this.frameId = requestAnimationFrame(this.loop);
        return;
      }
      if (targetInterval > 0) {
        if (this.nextFrameTargetMs === 0 || nowMs - this.nextFrameTargetMs > targetInterval * 2) {
          this.nextFrameTargetMs = nowMs + targetInterval;
        } else {
          this.nextFrameTargetMs += targetInterval;
        }
      }
    }

    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    const frameMs = Math.max(0.1, Math.min(250, rawDt * 1000));
    this.simTime += dt;
    this.fpsAvg = this.fpsAvg * 0.92 + (1 / Math.max(0.005, rawDt)) * 0.08;
    this.frameMsAvg = this.frameMsAvg * 0.90 + frameMs * 0.10;
    this.chunkRebuildsThisFrame = 0;

    if (!this.worldReady) {
      this.scheduleNextFrame();
      return;
    }

    // Only skip GPU renders while paused; keep the world LIVE & animating while dead (lying on ground in 1P)!
    const modeChanged = this.lastRenderedMode !== this.mode;
    if (this.mode === 'paused' && !modeChanged && !this.forceRenderOnce) {
      this.scheduleNextFrame();
      return;
    }
    this.lastRenderedMode = this.mode;
    this.forceRenderOnce = false;

    const _perfT0 = performance.now();
    let _perfStepEnd = _perfT0;

    if (this.mode === 'title') {
      this.stepTitleOrbit(dt);
      _perfStepEnd = performance.now();
      // Background-stream remaining outer subchunks gently during title orbit without hitching
      if (this.world.dirtyKeys.size > 0) {
        this.remeshDirtySubchunksBudgeted(2, 2.5);
      }
    } else if (this.mode === 'playing') {
      // Fixed-timestep simulation accumulator (60 Hz step, up to 2 catch-up substeps; heavy visuals run strictly once per rendered frame!)
      const FIXED_DT = 1 / 60;
      this.simAccum = Math.min(this.simAccum + dt, FIXED_DT * 2.5);
      const totalSteps = Math.min(2, Math.floor(this.simAccum / FIXED_DT));
      if (totalSteps > 0) {
        for (let s = 0; s < totalSteps; s++) {
          this.stepPlaying(FIXED_DT, s === totalSteps - 1, dt);
          this.simAccum -= FIXED_DT;
        }
      } else {
        this.stepPlaying(dt, true, dt);
        this.simAccum = 0;
      }
      // View-only crosshair raycast once per rendered frame (never per physics substep!)
      const crossTarget = this.computeCrosshairTarget();
      this.collidesWithLootPrompt = crossTarget.prompt;
      if (this.hudDirty) {
        this.hudDirty = false;
        this.emitHud();
      }
      _perfStepEnd = performance.now();
      // Remesh once per rendered frame with strict nearest-first 2.2 ms budget
      if (this.world.dirtyKeys.size > 0) {
        this.remeshDirtySubchunksBudgeted(2, 2.2);
      }
      if (this.propsVisDirty) {
        this.propsVisAccum += dt;
        if (this.propsVisAccum >= 0.25) {
          this.propsVisAccum = 0;
          this.propsVisDirty = false;
          this.furnitureRenderer.updateVisibility(this.isSubchunkReadyForProps);
          this.propsRenderer.updateVisibility(this.isSubchunkReadyForProps);
        }
      }
    } else if (this.mode === 'dead') {
      // Keep the world alive while dead: lay camera gently down on the ground with slight roll
      this.deathCamDrop = Math.min(1, this.deathCamDrop + dt * 1.9);
      const ease = 1 - Math.pow(1 - this.deathCamDrop, 3);
      this.camera.position.set(
        this.player.x,
        this.player.y + Math.max(0.24, 1.48 * (1 - ease) + 0.24 * ease),
        this.player.z,
      );
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.z = 0.62 * ease;
      this.localPlayerRig?.applyAnimation({
        anim: 'dead',
        stance: 'prone',
        alive: false,
        stridePhase: 0,
        timeSec: this.simTime,
        dt,
      });
      this.remotePlayerRenderer.update(
        dt,
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z,
        this.world,
        this.simTime,
      );
      _perfStepEnd = performance.now();
    }

    // Distance-pool the 4 reusable world PointLights gently (~1.5 Hz) so fragment shaders stay lean
    this.worldLightAccum += dt;
    if (this.worldLightAccum >= 0.65) {
      this.worldLightAccum = 0;
      this.syncWorldPointLights(false);
    }

    // Real-time shadow map updates when First-Person Shadow is enabled (otherwise throttled for performance)
    if (this.renderer.shadowMap.enabled) {
      const realtimeFpShadow = this.settings.firstPersonShadow !== false && this.mode === 'playing';
      this.shadowUpdateAccum += dt;
      const sunSlot = Math.round(this.climate.timeOfDayHours * 24);
      const sunChanged = sunSlot !== this.lastShadowSunSlot;
      const moveThresh = realtimeFpShadow ? 0.18 : 9.0;
      const movedShadow =
        this.mode === 'playing' &&
        this.player &&
        (Number.isNaN(this.lastShadowPx) ||
          Math.abs(this.player.x - this.lastShadowPx) > moveThresh ||
          Math.abs(this.player.z - this.lastShadowPz) > moveThresh);
      const yawChanged =
        realtimeFpShadow &&
        this.player &&
        (Number.isNaN(this.lastShadowYaw) || Math.abs(this.player.yaw - this.lastShadowYaw) > 0.04);
      const minInterval = realtimeFpShadow ? 0.55 : 4.0;
      if (this.dirtyShadow || sunChanged || movedShadow || yawChanged || this.shadowUpdateAccum >= minInterval) {
        this.renderer.shadowMap.needsUpdate = true;
        this.dirtyShadow = false;
        this.shadowUpdateAccum = 0;
        this.lastShadowSunSlot = sunSlot;
        if (this.player) {
          this.lastShadowPx = this.player.x;
          this.lastShadowPz = this.player.z;
          this.lastShadowYaw = this.player.yaw;
        }
        this.shadowAnchorPos.copy(this.camera.position);
      }
    }

    const _perfRenderStart = performance.now();
    // Synchronize lastScopeVisual & viewport aspect BEFORE PiP/collimated pass (zero 1-frame flash!)
    const curAspect = this.camera.aspect || 16 / 9;
    if (Math.abs(curAspect - this.lastViewportAspect) > 1e-4) {
      this.lastViewportAspect = curAspect;
      this.viewmodel.setViewportAspect(curAspect);
    }
    if (this.mode === 'playing') {
      const slotNow = this.hotbarWheel[this.activeHotbarIndex];
      const mountedNow = this.mountedBikeId !== null || this.mountedKayakId !== null;
      const aimingNowSync =
        this.mouseRightDown &&
        slotNow?.kind === 'weapon' &&
        !this.hasAnyModalOpen() &&
        !this.mpPauseOpen &&
        !mountedNow &&
        !this.mpStagingActive;
      this.lastScopeVisual =
        aimingNowSync && slotNow?.weaponCode
          ? this.getEffectiveFirearmStats(slotNow.weaponCode)?.scopeVisual ?? 'none'
          : 'none';
    } else {
      this.lastScopeVisual = 'none';
    }
    // Render live magnified Picture-in-Picture scope lens BEFORE the main frame pass (only in 'pip' optic mode!)
    const opticMode = this.settings.scopeRenderMode ?? 'pip';
    if (
      opticMode === 'pip' &&
      this.pipScope &&
      this.mode === 'playing' &&
      this.cameraMode === 'first' &&
      !this.mpStagingActive &&
      isPipScopeVisual(this.lastScopeVisual)
    ) {
      const vmRec = this.viewmodel.getRecoilState();
      const vmSw = this.viewmodel.getSwayState();
      const adsA = this.viewmodel.getAdsAlpha();
      // Main camera already carries unified shoulder breathing sway -> 0 residual PiP angle = exact 1:1 alignment!
      this.pipScopeActive = this.pipScope.render({
        renderer: this.renderer,
        scene: this.scene,
        mainCamera: this.camera,
        viewmodelRoot: this.viewmodel.root,
        scopeVisual: this.lastScopeVisual,
        adsAlpha: adsA,
        swayYawRad: 0,
        swayPitchRad: 0,
        swayX: vmSw.x,
        swayY: vmSw.y,
        recoilPitch: vmRec.pitch,
        recoilRoll: vmRec.roll,
        timeSec: this.simTime,
        ambientLux: this.getAmbientLux(),
        hideObjects: [this.localPlayerRig.root],
      });
    } else {
      this.pipScopeActive = false;
    }
    const activeUpscaler = this.resolveActiveUpscalerPipeline();
    if (activeUpscaler.active) {
      const fgMode = activeUpscaler.fgMode;
      if (!this.fsrUpscaler) {
        this.fsrUpscaler = new FsrSpatialUpscaler({
          renderer: this.renderer,
          sharpness: activeUpscaler.sharpness,
          frameGenMode: fgMode,
        });
        this.fsrFgSubFrame = 0;
      } else {
        this.fsrUpscaler.setSharpness(activeUpscaler.sharpness);
        if (this.fsrUpscaler.getFrameGenMode() !== fgMode) {
          this.fsrUpscaler.setFrameGenMode(fgMode);
          this.fsrFgSubFrame = 0;
        }
      }

      const totalSlots = fgMode === '3x' ? 3 : fgMode === '2x' ? 2 : 1;
      const maskViewmodel = this.mode === 'playing' && this.viewmodel.root.visible;
      let presented = false;

      // Strictly monotonic forward-order FG timeline:
      //   2x: interp(prev->cur, 0.50) -> real cur (1.00)
      //   3x: interp(prev->cur, 0.33) -> interp(prev->cur, 0.67) -> real cur (1.00)
      if (totalSlots > 1 && this.fsrFgSubFrame > 0 && this.fsrUpscaler.canGenerateFrame()) {
        if (this.fsrFgSubFrame < totalSlots - 1) {
          const phase = (this.fsrFgSubFrame + 1) / totalSlots;
          presented = this.fsrUpscaler.presentInterpolatedFrame(phase);
          if (presented) this.fsrFgSubFrame += 1;
        } else {
          presented = this.fsrUpscaler.presentRealFrame();
          this.fsrFgSubFrame = 0;
        }
      }

      if (!presented) {
        this.renderer.getDrawingBufferSize(this.fsrBufSizeScratch);
        const res = this.fsrUpscaler.render(
          this.scene,
          this.camera,
          resolveUpscalerScale(this.settings.upscalerQuality),
          this.fsrBufSizeScratch.x,
          this.fsrBufSizeScratch.y,
          { deferPresent: totalSlots > 1, maskViewmodel },
        );
        this.lastUpscalerInW = res.inputWidth;
        this.lastUpscalerInH = res.inputHeight;
        if (res.deferredPresent && totalSlots > 1) {
          if (this.fsrUpscaler.presentInterpolatedFrame(1 / totalSlots)) {
            this.fsrFgSubFrame = 1;
          } else {
            this.fsrUpscaler.presentRealFrame();
            this.fsrFgSubFrame = 0;
          }
        } else {
          this.fsrFgSubFrame = 0;
        }
      }
    } else if (this.fxaaComposer && this.hasActivePostComposer()) {
      this.fxaaComposer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    // Render true Picture-in-Picture dual-lens magnified binoculars over the unmagnified outer world
    if (
      this.binocularsActive &&
      this.pipScope &&
      this.mode === 'playing' &&
      !this.hasAnyModalOpen() &&
      !this.mpPauseOpen &&
      !this.mpStagingActive
    ) {
      this.pipScope.renderBinocularsComposite({
        renderer: this.renderer,
        scene: this.scene,
        mainCamera: this.camera,
        viewmodelRoot: this.viewmodel.root,
        zoomMag: this.binocularsZoom,
        timeSec: this.simTime,
        swayX: Math.sin(this.simTime * 1.45) * 0.25,
        swayY: Math.cos(this.simTime * 1.1) * 0.18,
        hideObjects: [this.localPlayerRig.root],
      });
    }
    const _perfRenderEnd = performance.now();
    this.lastChunkRebuilds = this.chunkRebuildsThisFrame;

    if (this.mode === 'playing' && this.perfOverlayVisible) {
      this.perfLogAccum += rawDt;
      if (this.perfLogAccum >= 1.0) {
        this.perfLogAccum = 0;
        if ((window as unknown as { __SCARRED_PERF_LOG__?: boolean }).__SCARRED_PERF_LOG__) {
          console.log(
            `[PERF] step=${(_perfStepEnd - _perfT0).toFixed(1)}ms mid=${(_perfRenderStart - _perfStepEnd).toFixed(1)}ms render=${(_perfRenderEnd - _perfRenderStart).toFixed(1)}ms calls=${this.renderer.info.render.calls} tris=${this.renderer.info.render.triangles}`,
          );
        }
      }
    }

    if (this.perfOverlayVisible) {
      this.perfEmitAccum += dt;
      if (this.perfEmitAccum >= 0.2) {
        this.perfEmitAccum = 0;
        this.emitPerfStats();
      }
    }
    this.scheduleNextFrame();
  };

  private emitPerfStats(): void {
    this.onPerfStats?.({
      fps: Math.round(this.fpsAvg),
      frameMs: Number(this.frameMsAvg.toFixed(1)),
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      chunkRebuilds: this.lastChunkRebuilds,
      dirtyChunks: this.world ? this.world.dirtyKeys.size : 0,
      loadedChunks: this.subchunkMeshes.size,
      activeLights: this.activeWorldLightCount + 2,
      preset: this.settings.graphicsPreset,
      pingMs: this.mpClient?.getStatus() === 'connected' ? this.mpClient.getPingMs() : undefined,
    });
  }

  private stepTitleOrbit(dt: number): void {
    const cx = this.genWorld.crashBeacon.x;
    const cz = this.genWorld.crashBeacon.z;
    const angle = this.simTime * 0.095;
    const radius = 28;
    const camX = cx + Math.cos(angle) * radius;
    const camZ = cz + Math.sin(angle) * radius;

    // Cache local max ground/tree canopy height once per world load so title orbit stays zero-cost!
    if (this.cachedHighestCanopyY <= 0) {
      let maxH = this.genWorld.crashBeacon.y + 17;
      const cvx = Math.floor(cx / VOXEL_SIZE);
      const cvz = Math.floor(cz / VOXEL_SIZE);
      for (let dx = -24; dx <= 24; dx += 6) {
        for (let dz = -24; dz <= 24; dz += 6) {
          const g = this.world.getGroundHeightAt((cvx + dx) * VOXEL_SIZE, (cvz + dz) * VOXEL_SIZE);
          if (g + 4.5 > maxH) maxH = g + 4.5;
        }
      }
      this.cachedHighestCanopyY = maxH;
    }
    const highestCanopyY = this.cachedHighestCanopyY;

    this.camera.position.set(camX, highestCanopyY, camZ);
    this.camera.lookAt(cx, this.genWorld.crashBeacon.y + 1.5, cz);
    this.viewmodel.root.visible = false;
    this.firstPersonLegs.group.visible = false;

    const moon = getMoonPhase(this.climate.dayCount);
    this.skyAndClouds.update(dt, this.climate, this.camera.position, this.sunLight, this.hemiLight, this.fog, this.scene.background as THREE.Color, moon, this.camera.position);
    this.updateToneMappingExposure(dt);
    this.syncCampfireMeshes();
    this.propsRenderer.update(
      dt,
      this.simTime,
      cx,
      highestCanopyY,
      cz,
      false,
      true,
      (wx, wz) => this.world.getGroundHeightAt(wx, wz),
      this.climate.windX,
      this.climate.windZ,
    );
  }

  private stepPlaying(dt: number, isFinalSubstep = true, visualDt = dt): void {
    this.viewmodel.root.visible = true;

    // Complete XInput Controller Polling — all 16 buttons, triggers, & modal toggles
    const ctrl = sharedControllerInput.poll();
    if (ctrl && sharedControllerInput.getActiveMode() === 'controller') {
      const ctrlCfg = sharedControllerInput.getSettings();
      if (sharedControllerInput.justPressed(XBOX_BTN.START)) {
        if (this.uiToggleCallbacks?.togglePause) this.uiToggleCallbacks.togglePause();
        else this.pauseGame();
      } else if (sharedControllerInput.isDown(XBOX_BTN.Y)) {
        this.ctrlYHoldSec += visualDt;
        if (!this.ctrlYHoldTriggered && this.ctrlYHoldSec >= 0.42) {
          this.ctrlYHoldTriggered = true;
          this.toggleNvg();
        }
      } else if (this.ctrlYHoldSec > 0) {
        const wasHold = this.ctrlYHoldTriggered;
        this.ctrlYHoldSec = 0;
        this.ctrlYHoldTriggered = false;
        if (!wasHold) {
          this.preferredDrawerTab = 'equipment';
          this.uiToggleCallbacks?.toggleInventory?.();
        }
      } else if (sharedControllerInput.justPressed(XBOX_BTN.DPAD_LEFT)) {
        this.preferredDrawerTab = 'crafting';
        this.uiToggleCallbacks?.toggleCraft?.();
      } else if (sharedControllerInput.justPressed(XBOX_BTN.BACK)) {
        this.uiToggleCallbacks?.toggleMap?.();
      } else if (sharedControllerInput.justPressed(XBOX_BTN.DPAD_RIGHT)) {
        if (this.playMode === 'creative') this.onModalAction?.('toggle_blocks');
        else this.onModalAction?.('toggle_notepad');
      } else if (sharedControllerInput.justPressed(XBOX_BTN.RB)) {
        this.selectHotbarIndex(this.activeHotbarIndex + 1);
      } else if (sharedControllerInput.justPressed(XBOX_BTN.LB)) {
        this.selectHotbarIndex(this.activeHotbarIndex - 1);
      } else if (!this.hasAnyModalOpen()) {
        if (sharedControllerInput.justPressed(XBOX_BTN.DPAD_UP)) {
          this.toggleLight();
        }
        if (sharedControllerInput.justPressed(XBOX_BTN.DPAD_DOWN)) {
          this.spotStructureInSight();
        }
        if (sharedControllerInput.justPressed(XBOX_BTN.A)) {
          if (this.mountedBikeId !== null) {
            this.dismountBicycle();
          } else if (this.mountedKayakId !== null) {
            this.dismountKayak();
          } else if (this.playMode === 'creative') {
            const nowMs = performance.now();
            if (nowMs - this.ctrlLastAPressMs < 300) {
              this.toggleCreativeFlight();
              this.ctrlLastAPressMs = 0;
            } else {
              this.ctrlLastAPressMs = nowMs;
              if (!this.player.creativeFlying && !this.tryStartLedgeMantle()) {
                this.jumpJustPressed = true;
              }
            }
          } else if (!this.tryStartLedgeMantle()) {
            this.jumpJustPressed = true;
          }
        }
        if (sharedControllerInput.justPressed(XBOX_BTN.B)) {
          if (this.activeSearch) {
            this.activeSearch = null;
            this.pushFeed('Cancelled search.');
            this.emitHud();
          } else if (!this.player.creativeFlying) {
            this.crouchToggled = !this.crouchToggled;
            if (this.crouchToggled) this.proneToggled = false;
          }
        }
        if (sharedControllerInput.justPressed(XBOX_BTN.X)) {
          const active = this.hotbarWheel[this.activeHotbarIndex];
          const prevPrompt = this.collidesWithLootPrompt;
          if (prevPrompt) {
            this.performCrosshairInteract();
          } else if (active?.kind === 'weapon') {
            this.startReload();
          } else {
            this.performCrosshairInteract();
          }
        }
        if (sharedControllerInput.justPressed(XBOX_BTN.L3) && ctrl.lt < 0.35) {
          if (ctrlCfg.sprintMode === 'toggle') this.ctrlSprintToggled = !this.ctrlSprintToggled;
        }
        if (sharedControllerInput.justPressed(XBOX_BTN.R3) && ctrl.lt < 0.35 && !this.player.creativeFlying) {
          this.proneToggled = !this.proneToggled;
          if (this.proneToggled) this.crouchToggled = false;
        }

        // Triggers: LT (ADS / Block Place / Terraform), RT (Fire / Bow / Melee / Break)
        const ltDown = ctrl.lt > 0.45;
        const rtDown = ctrl.rt > 0.45;
        const active = this.hotbarWheel[this.activeHotbarIndex];
        if (ltDown !== this.ctrlPrevLtDown) {
          this.mouseRightDown = ltDown;
          if (ltDown && this.mountedBikeId === null && this.mountedKayakId === null) {
            if (active?.kind === 'block') {
              this.tryPlaceSelectedBlock();
            } else if (active?.kind === 'melee' && active.meleeId === 'shovel') {
              this.tryTerraformWithShovel();
            }
          }
          if (active?.kind === 'weapon') this.emitHud();
          this.ctrlPrevLtDown = ltDown;
        }
        if (rtDown !== this.ctrlPrevRtDown) {
          this.mouseLeftDown = rtDown;
          if (rtDown && !this.player.isSwimming && (this.mountedBikeId === null || this.mountedVehicleSeat === 1) && this.mountedKayakId === null) {
            if (active?.kind === 'food') {
              // Hold RT eats/drinks equipped food smoothly via mouseLeftDown
            } else if (active?.kind === 'weapon') {
              if (this.player.isSprinting) {
                // Sprint blocks firing and bow draw
              } else if (active.weaponCode === 'wpn_hunting_bow' || active.weaponCode === 'wpn_slingshot' || active.weaponCode === 'wpn_slingshot_pro') {
                const wState = this.weaponsByCode[active.weaponCode];
                if (wState && wState.ammoInMag <= 0) {
                  this.startReload();
                } else if (!wState || (wState.fireCooldown <= 0 && wState.reloadTimer <= 0)) {
                  this.isDrawingBow = true;
                  this.bowDrawTime = 0;
                }
              } else {
                const mode = resolveFireMode(active.weaponCode ?? '', this.fireModeByWeapon[active.weaponCode ?? '']);
                this.fireCurrentWeapon();
                if (mode === 'burst') {
                  const extra = getBurstRoundCount(active.weaponCode ?? '', mode) - 1;
                  if (extra > 0) {
                    const cat = active.weaponCode ? getCatalogItemByCode(active.weaponCode) : null;
                    this.burstRemaining = extra;
                    this.burstNextShotCooldown = 60 / Math.max(60, cat?.firearm?.rpm ?? 600);
                  }
                }
              }
            } else {
              if (this.playMode === 'creative' && active?.kind !== 'melee') {
                _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
                this.getLeanedEyePos(_eye);
                const hit = this.world.raycast(_eye.x, _eye.y, _eye.z, _fwd.x, _fwd.y, _fwd.z, 3.8, true, true);
                if (hit) {
                  this.crackOverlayMesh.visible = false;
                  this.breakVoxelAndCollect(hit.vx, hit.vy, hit.vz, hit.blockId, this.getActiveMeleeId());
                  this.creativeBreakCooldown = 0.25;
                }
              }
              this.isChargingMelee = true;
              this.meleeChargeTime = 0;
            }
          } else if (!rtDown) {
            this.creativeBreakCooldown = 0;
            if (this.isDrawingBow) {
              if (active?.kind === 'weapon' && (active.weaponCode === 'wpn_slingshot' || active.weaponCode === 'wpn_slingshot_pro')) {
                this.releaseSlingshot();
              } else if (active?.kind === 'weapon' && active.weaponCode === 'wpn_hunting_bow') {
                this.releaseHuntingBow();
              }
              this.isDrawingBow = false;
              this.bowDrawTime = 0;
            }
            if (this.isChargingMelee) {
              if (active && (active.kind === 'melee' || active.kind === 'empty_hand') && this.miningElapsed < 0.25) {
                this.performMeleeSwing(isHeavyMeleeCharge(this.meleeChargeTime));
              }
              this.isChargingMelee = false;
              this.meleeChargeTime = 0;
            }
            this.miningTargetKey = null;
            this.miningElapsed = 0;
          }
          this.ctrlPrevRtDown = rtDown;
        }
      }
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    // Distance-cull shadow casters only when player moves >2.5m or shadow setting toggles
    this.shadowCullAccum += dt;
    const shadowsOn = !this.isSoftwareGl && this.settings.shadowsEnabled;
    const shadowCullMoved =
      !Number.isFinite(this.lastShadowCullX) ||
      this.lastShadowCullOn !== shadowsOn ||
      (this.player.x - this.lastShadowCullX) ** 2 + (this.player.z - this.lastShadowCullZ) ** 2 > 6.25;
    if (this.shadowCullAccum >= 0.6 && shadowCullMoved) {
      this.shadowCullAccum = 0;
      this.lastShadowCullX = this.player.x;
      this.lastShadowCullZ = this.player.z;
      this.lastShadowCullOn = shadowsOn;
      const sCfg = resolveShadowConfig(this.settings.shadowQuality, this.settings.shadowDistance);
      const lCfg = resolveLeafConfig(this.settings.leafQuality);
      const maxSolidSq = sCfg.solidDistSq;
      const maxCutoutSq = Math.min(sCfg.cutoutDistSq, lCfg.cutoutShadowDistCapSq);
      for (const b of this.subchunkMeshes.values()) {
        const dx = b.centerX - this.player.x;
        const dz = b.centerZ - this.player.z;
        const dSq = dx * dx + dz * dz;
        const solidIn = shadowsOn && dSq <= maxSolidSq;
        const cutoutIn = shadowsOn && maxCutoutSq > 0 && dSq <= maxCutoutSq;
        if (b.solid && b.solid.castShadow !== solidIn) b.solid.castShadow = solidIn;
        if (b.cutout && b.cutout.castShadow !== cutoutIn) b.cutout.castShadow = cutoutIn;
      }
    }

    // Stream unlimited chunks gently around player (strictly once per rendered frame)
    if (isFinalSubstep) {
      this.streamAccum += visualDt;
    }
    if (isFinalSubstep && this.streamAccum >= 0.2) {
      this.streamAccum = 0;
      // Frustum-biased column streaming (1 column/tick while moving keeps frame times silky smooth)
      const lookDirX = -Math.sin(this.player.yaw);
      const lookDirZ = -Math.cos(this.player.yaw);
      const loadR = Math.max(4, Math.min(24, Math.round(this.settings.renderDistanceChunks ?? 6)));
      const moveSpeedSq = this.player.vx * this.player.vx + this.player.vz * this.player.vz;
      const streamCols = this.isSoftwareGl || moveSpeedSq > 4.0 ? 1 : 2;
      const streamRes = this.genWorld.streamAround(this.player.x, this.player.z, loadR, loadR + 3, streamCols, lookDirX, lookDirZ);
      for (const evicted of streamRes.evictedChunkKeys) {
        this.removeSubchunkMeshes(evicted);
        this.propsVisDirty = true;
      }
      if (streamRes.evictedChunkKeys.length > 0) {
        this.lodDirtyFromStream = true;
        this.streamedColsSinceLodRebuild += streamRes.evictedChunkKeys.length;
        const pruneDistSq = ((loadR + 6) * 8) ** 2;
        if (this.worldLoot.length > 160) {
          let w = 0;
          for (let i = 0; i < this.worldLoot.length; i++) {
            const it = this.worldLoot[i];
            if (it.pickedUp) continue;
            const dx = it.x - this.player.x;
            const dz = it.z - this.player.z;
            if (dx * dx + dz * dz <= pruneDistSq) this.worldLoot[w++] = it;
          }
          if (w !== this.worldLoot.length) {
            this.worldLoot.length = w;
            this.lootRenderer.sync(this.worldLoot, this.player.x, this.player.z, this.simTime, this.settings.showGroundItemRings !== false);
          }
        }
        let prunedAny = false;
        if (this.props.length > 400) {
          let w = 0;
          for (let i = 0; i < this.props.length; i++) {
            const p = this.props[i];
            const dx = p.x - this.player.x;
            const dz = p.z - this.player.z;
            if (dx * dx + dz * dz <= pruneDistSq) this.props[w++] = p;
          }
          if (w !== this.props.length) {
            this.props.length = w;
            this.propsRenderer.sync(this.props, this.isSubchunkReadyForProps);
            this.propsVisDirty = true;
            prunedAny = true;
          }
        }
        if (this.containers.length > 400) {
          let w = 0;
          for (let i = 0; i < this.containers.length; i++) {
            const c = this.containers[i];
            const dx = c.x - this.player.x;
            const dz = c.z - this.player.z;
            if (c.opened || dx * dx + dz * dz <= pruneDistSq) this.containers[w++] = c;
          }
          if (w !== this.containers.length) {
            this.containers.length = w;
            this.furnitureRenderer.sync(this.containers, this.isSubchunkReadyForProps);
            this.propsVisDirty = true;
            prunedAny = true;
          }
        }
        if (prunedAny || this.propsVisDirty) this.syncExtraColliders();
      }
      if (streamRes.generatedCols > 0 || streamRes.evictedChunkKeys.length > 0) {
        this.streamedColsSinceLodRebuild += streamRes.generatedCols + streamRes.evictedChunkKeys.length;
        this.lodDirtyFromStream = true;
      }
      if (streamRes.newWallDecals.length > 0) {
        this.decalManager.appendWallDecals(streamRes.newWallDecals);
      }
      if (streamRes.newLoot.length > 0) {
        this.worldLoot.push(...streamRes.newLoot);
        this.lootRenderer.sync(this.worldLoot, this.player.x, this.player.z, this.simTime, this.settings.showGroundItemRings !== false);
      }
      if (streamRes.newContainers.length > 0) {
        this.containers.push(...streamRes.newContainers);
        this.furnitureRenderer.addContainers(streamRes.newContainers, this.isSubchunkReadyForProps);
        this.propsVisDirty = true;
      }
      if (streamRes.newProps.length > 0) {
        this.props.push(...streamRes.newProps);
        this.propsRenderer.addProps(streamRes.newProps, this.isSubchunkReadyForProps);
        this.propsVisDirty = true;
      }
      if (streamRes.newContainers.length > 0 || streamRes.newProps.length > 0) {
        this.world.addExtraColliders(buildPropAndContainerColliders(streamRes.newProps, streamRes.newContainers));
        if (streamRes.newProps.length > 0) {
          this.world.addLadderZones(buildPropLadderZones(streamRes.newProps));
        }
      }
      if (streamRes.newTowns && streamRes.newTowns.length > 0) {
        const diffHpStream = this.difficulty === 'scavenger' ? 0.8 : this.difficulty === 'hardcore' ? 1.25 : 1.0;
        this.registerGeneratedTowns(streamRes.newTowns, diffHpStream, this.genWorld.crashBeacon.x, this.genWorld.crashBeacon.z);
      }
    }
    if (isFinalSubstep) {
      this.aiMaintainAccum += visualDt;
      if (this.aiMaintainAccum >= 1.2) {
        this.aiMaintainAccum = 0;
        const diffHpMaintain = this.difficulty === 'scavenger' ? 0.8 : this.difficulty === 'hardcore' ? 1.25 : 1.0;
        const moonHpMult = getMoonPhase(this.climate.dayCount).zombieHpMult;
        maintainInfiniteInfected(this.infected, this.world, this.player.x, this.player.z, 58, diffHpMaintain * moonHpMult);
        maintainInfiniteWildlife(this.wildlife, this.birds, this.world, this.player.x, this.player.z);
        // Throttled infinite frontier faction territory seeding & 3-faction lore simulation
        const regionKey = `${Math.floor(this.player.x / 460)},${Math.floor(this.player.z / 460)}`;
        if (regionKey !== this.lastFrontierRegionKey) {
          this.lastFrontierRegionKey = regionKey;
          ensureTerritoriesAroundPlayer(this.factionTerritoryState, this.player.x, this.player.z, 1);
          resolveSubfactionAtWorldPos(this.factionLoreState, this.player.x, this.player.z);
        }
        this.factionLoreTickAccum += 1.2;
        if (this.factionLoreTickAccum >= 12) {
          const loreDt = this.factionLoreTickAccum;
          this.factionLoreTickAccum = 0;
          const powerUps = stepScavengerGroups(this.factionLoreState, loreDt);
          for (const pu of powerUps) {
            this.pushFeed(`${CORE_FACTION_BY_ID[pu.factionId].name} reached Power Lv.${pu.newLevel}.`);
          }
          const escalations = stepFactionEscalation(this.factionLoreState, loreDt);
          for (const es of escalations) {
            const aName = CORE_FACTION_BY_ID[es.from].shortName;
            const bName = CORE_FACTION_BY_ID[es.to].shortName;
            this.pushFeed(
              es.status === 'escalation'
                ? `Tensions flared between ${aName} and ${bName}.`
                : `${aName} and ${bName} reached a temporary truce.`,
            );
          }
        }
        // Spawn more faction patrols & exploration squads inside/near faction hex territories
        this.factionSquadSpawnAccum += 1.2;
        const terrMult = getFactionSpawnMultiplier(this.factionTerritoryState, this.player.x, this.player.z);
        const spawnIntervalSec = 26 / terrMult;
        if (this.factionSquadSpawnAccum >= spawnIntervalSec) {
          this.factionSquadSpawnAccum = 0;
          let activeSquadCount = 0;
          for (let ni = 0; ni < this.npcs.length; ni++) {
            const n = this.npcs[ni];
            if (n.alive && n.id.startsWith('squad_')) activeSquadCount++;
          }
          const maxSquadNpcs = terrMult > 1.3 ? 9 : 4;
          if (activeSquadCount < maxSquadNpcs) {
            const cellHere = getTerritoryAtWorldPos(this.factionTerritoryState, this.player.x, this.player.z);
            const chosenFaction = cellHere
              ? getFactionDef(cellHere.factionId)
              : FACTIONS[Math.floor(Math.random() * FACTIONS.length)];
            const coreDef = CORE_FACTION_BY_ID[mapLegacyFactionToCore(chosenFaction.id)];
            const sqPt = pickOffFovSpawnPoint(this.player.x, this.player.z, this.player.yaw, 28, 36, 36, 56);
            const squad = spawnFactionExplorationSquad(
              this.world,
              sqPt.x,
              sqPt.z,
              chosenFaction.id,
              coreDef.name,
              coreDef.paletteHex,
              cellHere && cellHere.level >= 2 ? 3 : 2,
            );
            this.npcs.push(...squad);
          }
        }
      }
    }

    const prevDay = this.climate.dayCount;
    stepClimate(this.climate, dt);
    const moonPhase = getMoonPhase(this.climate.dayCount);
    if (this.climate.dayCount !== prevDay) {
      const diffHpRollover = this.difficulty === 'scavenger' ? 0.8 : this.difficulty === 'hardcore' ? 1.25 : 1.0;
      applyMoonPhaseHpScaling(this.infected, moonPhase.zombieHpMult * diffHpRollover);
      if (moonPhase.isFullMoon) {
        this.pushBanner('FULL MOON RISES — Infected & Wolves Empowered!');
      }
      const expansions = maybeExpandFactionTerritories(this.factionTerritoryState, this.climate.dayCount);
      for (const ev of expansions) {
        this.pushFeed(`${ev.factionName} expanded into ${ev.gainedCount} new sector${ev.gainedCount > 1 ? 's' : ''}!`);
      }
    }

    // Active Weapon & Reload Tick
    const activeWpn = this.getActiveWeaponState();
    if (activeWpn) {
      if (activeWpn.fireCooldown > 0) activeWpn.fireCooldown = Math.max(0, activeWpn.fireCooldown - dt);
      if (activeWpn.reloadTimer > 0) {
        activeWpn.reloadTimer -= dt;
        const rp = Math.min(1, Math.max(0, 1 - activeWpn.reloadTimer / Math.max(0.1, this.activeReloadTotal)));
        const rc = this.lastReloadCode || activeWpn.code;
        if ((this.reloadFoleyFiredMask & 1) === 0 && rp >= 0.14) {
          this.reloadFoleyFiredMask |= 1;
          if (rc.includes('bow')) this.audio.playReloadStep('bow_nock');
          else if (rc.includes('revolver') || rc.includes('wheelgun') || rc.includes('trailhawk') || rc.includes('pipe_revolver')) this.audio.playReloadStep('cyl_open');
          else if (rc.includes('pump') || rc.includes('trench') || rc.includes('ksg')) this.audio.playReloadStep('shell_in');
          else if (rc.includes('lever')) this.audio.playReloadStep('lever_down');
          else if (rc.includes('bolt') || rc.includes('m24') || rc.includes('barrett') || rc.includes('3006')) this.audio.playReloadStep('bolt_open');
          else this.audio.playReloadStep('mag_out');
        }
        if ((this.reloadFoleyFiredMask & 8) === 0 && rp >= 0.24) {
          this.reloadFoleyFiredMask |= 8;
          if (rc.includes('revolver') || rc.includes('wheelgun') || rc.includes('trailhawk') || rc.includes('pipe_revolver')) {
            this.audio.playRevolverBrassDump(6);
          }
        }
        if ((this.reloadFoleyFiredMask & 2) === 0 && rp >= 0.5) {
          this.reloadFoleyFiredMask |= 2;
          if (rc.includes('revolver') || rc.includes('wheelgun') || rc.includes('trailhawk') || rc.includes('pipe_revolver')) this.audio.playReloadStep('cyl_click');
          else if (rc.includes('pump') || rc.includes('trench') || rc.includes('ksg')) this.audio.playReloadStep('pump_back');
          else if (rc.includes('dbl')) this.audio.playReloadStep('shell_in');
          else if (rc.includes('lever')) this.audio.playReloadStep('shell_in');
          else if (rc.includes('bow')) this.audio.playReloadStep('bow_nock');
          else this.audio.playReloadStep('mag_in');
        }
        if ((this.reloadFoleyFiredMask & 4) === 0 && rp >= 0.8) {
          this.reloadFoleyFiredMask |= 4;
          if (rc.includes('revolver') || rc.includes('wheelgun') || rc.includes('trailhawk') || rc.includes('pipe_revolver')) this.audio.playReloadStep('cyl_close');
          else if (rc.includes('pump') || rc.includes('trench') || rc.includes('ksg')) this.audio.playReloadStep('pump_fwd');
          else if (rc.includes('lever')) this.audio.playReloadStep('lever_up');
          else if (rc.includes('bolt') || rc.includes('m24') || rc.includes('barrett') || rc.includes('3006')) this.audio.playReloadStep('bolt_close');
          else if (rc.includes('pistol') || rc.includes('1911') || rc.includes('deagle') || rc.includes('uzi') || rc.includes('mac10')) this.audio.playReloadStep('slide_rack');
          else if (!rc.includes('bow')) this.audio.playReloadStep('bolt_close');
        }
        if (activeWpn.reloadTimer <= 0) {
          activeWpn.reloadTimer = 0;
          this.reloadFoleyFiredMask = 0;
          const ammoKey = getWeaponAmmoKey(activeWpn.code);
          const avail = this.playMode === 'creative' ? activeWpn.magCapacity : this.ammoReserves[ammoKey] ?? 0;
          const needed = Math.max(0, activeWpn.magCapacity - activeWpn.ammoInMag);
          const take = Math.min(avail, needed);
          activeWpn.ammoInMag += take;
          if (this.playMode !== 'creative') {
            this.ammoReserves[ammoKey] = Math.max(0, avail - take);
          }
        }
      } else if (
        this.mode === 'playing' &&
        !this.hasAnyModalOpen() &&
        !this.player.isSwimming &&
        !this.player.isSprinting &&
        this.mountedBikeId === null &&
        this.mountedKayakId === null &&
        activeWpn.code !== 'wpn_hunting_bow' &&
        activeWpn.code !== 'wpn_slingshot' &&
        activeWpn.code !== 'wpn_slingshot_pro'
      ) {
        const curFireMode = resolveFireMode(activeWpn.code, this.fireModeByWeapon[activeWpn.code]);
        if (this.burstRemaining > 0) {
          this.burstNextShotCooldown -= dt;
          if (this.burstNextShotCooldown <= 0 && activeWpn.fireCooldown <= 0) {
            if (activeWpn.ammoInMag > 0) {
              this.fireCurrentWeapon();
              this.burstRemaining -= 1;
              const cat = getCatalogItemByCode(activeWpn.code);
              this.burstNextShotCooldown = 60 / Math.max(60, cat?.firearm?.rpm ?? 600);
            } else {
              this.burstRemaining = 0;
            }
          }
        } else if (this.mouseLeftDown && isHoldToFireMode(curFireMode) && activeWpn.fireCooldown <= 0 && activeWpn.ammoInMag > 0) {
          this.fireCurrentWeapon();
        }
      }
    } else {
      this.burstRemaining = 0;
    }
    if (this.shootAnimTimer > 0) this.shootAnimTimer = Math.max(0, this.shootAnimTimer - dt);
    if (this.interactAnimTimer > 0) this.interactAnimTimer = Math.max(0, this.interactAnimTimer - dt);
    if (this.shoveCooldownTimer > 0) this.shoveCooldownTimer = Math.max(0, this.shoveCooldownTimer - dt);
    if (this.shoveAnimTimer > 0) this.shoveAnimTimer = Math.max(0, this.shoveAnimTimer - dt);
    if (this.discoveryBannerState) {
      this.discoveryBannerState.timer -= dt;
      if (this.discoveryBannerState.timer <= 0) this.discoveryBannerState = null;
    }
    this.corpseCleanupTimer += dt;
    if (this.corpseCleanupTimer >= 2.0) {
      this.corpseCleanupTimer = 0;
      this.pruneExpiredCorpses();
      this.stuckArrows.prune(this.simTime);
    }
    {
      const activeFoodSlot = this.hotbarWheel[this.activeHotbarIndex];
      const canEatNow = Boolean(
        activeFoodSlot?.kind === 'food' &&
        activeFoodSlot.foodSlotIndex !== undefined &&
        this.player.bio.alive &&
        !this.hasAnyModalOpen() &&
        !this.player.isSwimming &&
        this.mountedBikeId === null &&
        this.mountedKayakId === null,
      );
      if (canEatNow && activeFoodSlot!.foodSlotIndex !== undefined) {
        const fItem = this.inventory.slots[activeFoodSlot!.foodSlotIndex];
        this.eatDurationSec = getConsumableDurationSec(fItem) || getConsumeDurationSec(fItem);
        const step = stepEatProgress(this.eatElapsedSec, this.eatDurationSec, dt, this.mouseLeftDown, Boolean(fItem));
        this.eatElapsedSec = step.elapsedSec;
        if (step.completed) {
          this.eatElapsedSec = 0;
          this.consumeFoodInventorySlot(activeFoodSlot!.foodSlotIndex);
        }
      } else {
        this.eatElapsedSec = 0;
      }
    }
    if (this.chromaticAberrationTimer > 0) {
      this.chromaticAberrationTimer = Math.max(0, this.chromaticAberrationTimer - dt);
    }
    if (this.meleeCooldown > 0) this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    if (this.isChargingMelee && this.mouseLeftDown) {
      this.meleeChargeTime = Math.min(1.0, this.meleeChargeTime + dt);
    }
    if (this.isDrawingBow && (this.player.isSprinting || this.player.isSwimming)) {
      this.isDrawingBow = false;
      this.bowDrawTime = 0;
    } else if (this.isDrawingBow && this.mouseLeftDown) {
      this.bowDrawTime = Math.min(0.65, this.bowDrawTime + dt);
    }

    // Character Input & Physics (Pause movement cleanly if UI modal is open!)
    const pausedByUi = this.hasAnyModalOpen();
    let moveForward = 0;
    let moveRight = 0;
    let leanTarget = 0;
    let stanceTarget: Stance = 'stand';
    let sprint = false;

    if (!pausedByUi) {
      const kb = resolveKeybindings(this.settings.keybindings);
      if (this.keys.has(kb.moveForward)) moveForward += 1;
      if (this.keys.has(kb.moveBack)) moveForward -= 1;
      if (this.keys.has(kb.moveRight)) moveRight += 1;
      if (this.keys.has(kb.moveLeft)) moveRight -= 1;
      this.lastStrafeInput = moveRight;
      if (this.keys.has(kb.leanLeft)) leanTarget -= 1;
      if (this.keys.has(kb.leanRight)) leanTarget += 1;
      if (this.keys.has('ControlLeft') || this.crouchToggled) stanceTarget = 'crouch';
      if (this.proneToggled) stanceTarget = 'prone';
      sprint = (this.keys.has(kb.sprint) || this.keys.has('ShiftRight')) && moveForward > 0 && !this.mouseRightDown;

      const ctrl = sharedControllerInput.snapshot;
      if (ctrl.connected && sharedControllerInput.getActiveMode() === 'controller') {
        const ctrlCfg = sharedControllerInput.getSettings();
        if (Math.abs(ctrl.lsY) > 0.15) {
          moveForward += -ctrl.lsY;
        }
        if (Math.abs(ctrl.lsX) > 0.15) {
          moveRight += ctrl.lsX;
        }
        if (moveForward <= 0.15) {
          this.ctrlSprintToggled = false;
        }
        const padSprintHeld = ctrlCfg.sprintMode === 'hold'
          ? sharedControllerInput.isDown(XBOX_BTN.L3) && ctrl.lt < 0.35
          : this.ctrlSprintToggled;
        if ((padSprintHeld || ctrl.lsY < -0.78) && moveForward > 0 && !this.mouseRightDown) {
          sprint = true;
        }
        // LT + L3 / R3 leans left/right
        if (ctrl.lt > 0.35) {
          if (sharedControllerInput.isDown(XBOX_BTN.L3)) leanTarget -= 1;
          if (sharedControllerInput.isDown(XBOX_BTN.R3)) leanTarget += 1;
        }

        const look = sharedControllerInput.getLookDelta(this.mouseRightDown);
        if (look.mag > 0) {
          const activeWpn = this.getActiveWeaponState();
          const adsNow = this.mouseRightDown && activeWpn !== null;
          const scopeZoom = adsNow && this.getActiveScopeType() === 'hunting_4x' ? 0.36 : adsNow ? 0.56 : 1.0;
          const lookSpeed = 2.15 * dt * scopeZoom;
          if (this.mountedBikeId !== null || this.mountedKayakId !== null) {
            this.bikeHeadYawOffset = Math.max(-1.12, Math.min(1.12, this.bikeHeadYawOffset - look.x * lookSpeed));
          } else {
            this.player.yaw -= look.x * lookSpeed;
            this.player.pitch = Math.max(-1.52, Math.min(1.52, this.player.pitch - look.y * lookSpeed));
          }
        }
      }
    }

    // Bed Sleep fade sequence
    if (this.sleepTimer > 0) {
      this.sleepTimer = Math.max(0, this.sleepTimer - dt);
      const p = 1 - this.sleepTimer / this.sleepDuration;
      if (p < 0.42) {
        this.sleepFadeAlpha = Math.min(1, p / 0.42);
      } else if (p < 0.58) {
        this.sleepFadeAlpha = 1;
        if (!this.sleepAdvanced) {
          this.sleepAdvanced = true;
          this.climate.dayCount += 1;
          this.climate.timeOfDayHours = 6.5;
          this.player.bio.stamina = 100;
          this.player.bio.coreTempC = Math.max(this.player.bio.coreTempC, 36.8);
          for (const z of Object.values(this.player.bio.zones)) {
            z.hp = Math.min(100, z.hp + 35);
          }
          this.pushFeed(`Slept through the night — Day ${this.climate.dayCount} morning.`);
        }
      } else {
        this.sleepFadeAlpha = Math.max(0, 1 - (p - 0.58) / 0.42);
      }
      if (this.sleepTimer === 0) this.sleepFadeAlpha = 0;
    }

    const gearStats = computeGearStats(this.equippedGear, this.skills.endurance.level);
    this.player.bio.clothingClo = 0.75 + gearStats.totalCloBonus;
    let filledSlots = 0;
    for (let i = 0; i < this.inventory.slots.length; i++) {
      if (this.inventory.slots[i]) filledSlots++;
    }
    this.player.bio.carriedMassKg = Math.max(
      2,
      filledSlots * 0.75 + gearStats.totalWeightKg * 0.45,
    );

    // Tick 7 Days to Die Timed Container / Abandoned Car Search
    if (this.activeSearch) {
      const sdx = this.player.x - this.activeSearch.x;
      const sdz = this.player.z - this.activeSearch.z;
      if (pausedByUi || this.mountedBikeId !== null || this.mountedKayakId !== null || this.player.creativeFlying || sdx * sdx + sdz * sdz > 15.21) {
        this.activeSearch = null;
      } else {
        this.activeSearch.elapsedSec += dt;
        if (this.activeSearch.elapsedSec >= this.activeSearch.nextAudioAt) {
          this.activeSearch.nextAudioAt += 0.42;
          this.audio.playSearchRummage();
        }
        if (this.activeSearch.elapsedSec >= this.activeSearch.durationSec) {
          const done = this.activeSearch;
          this.openedSearchKeys.add(done.key);
          this.activeSearch = null;
          done.onComplete();
        }
      }
    }

    // Creative Mode or Admin God Mode: 100% Invincibility (zero limb damage, zero bleeding, unlimited stamina/oxygen)
    if (this.playMode === 'creative' || this.adminGodMode) {
      applyCreativeInvincibility(this.player);
    }

    let activeBikeRoll = 0;
    let phys = { stepped: false, swimStroke: false, foliageRustle: false };

    // Enforce Creative SP-only freecam invariant every tick
    if (this.cameraMode === 'free' && !this.isFreeCamAllowed()) {
      this.cameraMode = 'first';
      this.freeCamInitialized = false;
    }

    // Detached Freecam flight (WASD + Space/Ctrl moves camera smoothly while player body stays put!)
    if (this.cameraMode === 'free' && !pausedByUi) {
      if (!this.freeCamInitialized) {
        this.freeCamYaw = this.player.yaw;
        this.freeCamPitch = Math.max(-0.85, Math.min(0.85, this.player.pitch));
        this.freeCamPos.set(this.player.x, this.player.y + this.player.eyeHeight + 0.65, this.player.z);
        this.freeCamInitialized = true;
      }
      const flySpeed = sprint ? 22.0 : 9.5;
      const fwdX = -Math.sin(this.freeCamYaw) * Math.cos(this.freeCamPitch);
      const fwdY = Math.sin(this.freeCamPitch);
      const fwdZ = -Math.cos(this.freeCamYaw) * Math.cos(this.freeCamPitch);
      const rgtX = Math.cos(this.freeCamYaw);
      const rgtZ = -Math.sin(this.freeCamYaw);
      const upFly = (this.keys.has('Space') ? 1 : 0) - (this.keys.has('ControlLeft') || this.keys.has('KeyC') ? 1 : 0);
      this.freeCamPos.x += (fwdX * moveForward + rgtX * moveRight) * flySpeed * dt;
      this.freeCamPos.y += (fwdY * moveForward + upFly) * flySpeed * dt;
      this.freeCamPos.z += (fwdZ * moveForward + rgtZ * moveRight) * flySpeed * dt;
      moveForward = 0;
      moveRight = 0;
      leanTarget = 0;
      sprint = false;
      this.jumpJustPressed = false;
    }

    if (this.mantleTimer > 0) {
      this.mantleTimer = Math.max(0, this.mantleTimer - dt);
      const t = 1 - this.mantleTimer / this.mantleDuration;
      const ease = 1 - (1 - t) * (1 - t);
      this.player.x = this.mantleStartX + (this.mantleTargetX - this.mantleStartX) * ease;
      this.player.y = this.mantleStartY + (this.mantleTargetY - this.mantleStartY) * ease + Math.sin(t * Math.PI) * 0.14;
      this.player.z = this.mantleStartZ + (this.mantleTargetZ - this.mantleStartZ) * ease;
      this.player.vy = 0;
    } else if (this.playMode === 'creative' && this.player.creativeFlying && this.mountedBikeId === null && this.mountedKayakId === null) {
      stepCreativeFlightPhysics(
        this.player,
        {
          moveForward,
          moveRight,
          sprint,
          jumpJustPressed: false,
          jumpHeld: !pausedByUi && this.keys.has('Space'),
          descendHeld: !pausedByUi && (this.keys.has('KeyC') || this.keys.has('ControlLeft')),
          leanTarget: 0,
          stanceTarget: 'stand',
        },
        this.world,
        dt,
      );
      this.jumpJustPressed = false;
    } else if (this.mountedBikeId !== null) {
      const bike = this.bicycles.find((b) => b.id === this.mountedBikeId);
      if (bike) {
        if (this.mountedVehicleSeat === 1) {
          // Passenger bench seat: rides seamlessly behind driver, free 360° aim & shooting
          this.player.x = bike.x - Math.sin(bike.yaw) * 0.34;
          this.player.y = bike.y + 0.56;
          this.player.z = bike.z - Math.cos(bike.yaw) * 0.34;
          this.player.vx = bike.vx;
          this.player.vz = bike.vz;
          this.player.grounded = true;
          this.player.vy = 0;
          activeBikeRoll = bike.leanRoll * 0.85;
        } else {
          const wetNow = this.rainPuddles ? this.rainPuddles.getWetness() : this.climate.surfaceWetness;
          const onPuddleNow = this.rainPuddles ? this.rainPuddles.isOnPuddle(bike.x, bike.z) : false;
          const bRes = stepBicycle(
            bike,
            this.player,
            moveForward,
            moveRight,
            this.world,
            dt,
            sprint,
            this.skills.endurance.level,
            wetNow,
            onPuddleNow,
          );
          if (bRes.hydroplaning && Math.random() < dt * 16) {
            this.spawnParticles(bike.x, bike.y + 0.08, bike.z, 2, 0x9ec0d4, 2.2, 0.075);
          }
          if (bRes.staminaDrain > 0) {
            this.player.bio.stamina = Math.max(0, this.player.bio.stamina - bRes.staminaDrain);
          } else {
            this.player.bio.stamina = Math.min(100, this.player.bio.stamina + dt * 5.0 * gearStats.staminaRegenMult);
          }
          this.bikeSteerInput = moveRight;
          this.player.yaw = bike.yaw - Math.PI + this.bikeHeadYawOffset;
          this.player.pitch += (-0.07 - this.player.pitch) * Math.min(1, dt * 14);
          activeBikeRoll = bike.leanRoll;
          if (bRes.tickSpoke) this.audio.playBikeTick();
          if (bRes.tireTrack) {
            const underBike = this.world.getSurfaceBlockUnder(bike.x, bike.y, bike.z);
            this.decalManager.spawnTireTrack(
              bike.x,
              bike.y,
              bike.z,
              bike.yaw,
              underBike === BLOCK_IDS.SNOW_DRIFT || underBike === BLOCK_IDS.PACKED_SNOW
                ? 'snow'
                : underBike === BLOCK_IDS.WET_BENTONITE_CLAY || underBike === BLOCK_IDS.RIVER_SILT
                  ? 'mud'
                  : 'soil',
            );
          }
          this.bikeSyncAccum += dt;
          if (this.bikeSyncAccum >= 0.08) {
            this.bikeSyncAccum = 0;
            this.sendBikeSync(bike);
          }
        }
      }
      this.jumpJustPressed = false;
    } else if (this.mountedKayakId !== null) {
      const kayak = this.kayaks.find((k) => k.id === this.mountedKayakId);
      if (kayak) {
        const kRes = stepKayak(
          kayak,
          this.player,
          moveForward,
          moveRight,
          this.world,
          this.simTime,
          dt,
          this.skills.endurance.level,
        );
        if (kRes.staminaDrain > 0) {
          this.player.bio.stamina = Math.max(0, this.player.bio.stamina - kRes.staminaDrain);
        } else {
          this.player.bio.stamina = Math.min(100, this.player.bio.stamina + dt * 8.5 * gearStats.staminaRegenMult);
        }
        this.kayakSteerInput = moveRight;
        this.player.yaw = kayak.yaw - Math.PI + this.bikeHeadYawOffset;
        this.player.pitch += (-0.06 - this.player.pitch) * Math.min(1, dt * 12);
        const kShake = this.kayakShakeTimer > 0 ? Math.sin(this.kayakShakeTimer * 44) * 0.14 * Math.min(1, this.kayakShakeTimer / 0.55) : 0;
        activeBikeRoll = kayak.rollBob * 1.4 + kShake;
        if (kRes.paddleSplash) {
          const wyRaw = this.world.getWaterSurfaceY(kayak.x, kayak.y + 0.3, kayak.z, 2.6, true);
          this.spawnWaterSplash(kayak.x, wyRaw > 0 ? wyRaw : kayak.y, kayak.z, 0.45);
        }
      }
      this.jumpJustPressed = false;
    } else if (this.seatedOnCouch) {
      if (Math.abs(moveForward) > 0.1 || Math.abs(moveRight) > 0.1 || this.jumpJustPressed) {
        this.seatedOnCouch = null;
      } else {
        this.player.x = this.seatedOnCouch.x;
        this.player.y = this.seatedOnCouch.y;
        this.player.z = this.seatedOnCouch.z;
        this.player.bio.stamina = Math.min(100, this.player.bio.stamina + dt * 16);
      }
      phys = { stepped: false, swimStroke: false, foliageRustle: false };
      this.jumpJustPressed = false;
    } else if (this.mpStagingActive) {
      this.player.x = this.mpStagingAnchor.x;
      this.player.y = this.mpStagingAnchor.y + 52;
      this.player.z = this.mpStagingAnchor.z;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.vz = 0;
      this.player.grounded = false;
      this.lastAirVy = 0;
      this.jumpJustPressed = false;
      this.slideJustPressed = false;
      this.slideToPronePending = false;
      phys = { stepped: false, swimStroke: false, foliageRustle: false };
    } else if (this.parachuteActive) {
      // Exclusive steered multiplayer parachute glide & flare physics (zero fall damage!)
      const flaring = !pausedByUi && (this.keys.has('Space') || this.keys.has('KeyS'));
      const forwardSpeed = moveForward > 0 ? 7.2 : moveForward < 0 ? 1.8 : 4.2;
      const fwdX = -Math.sin(this.player.yaw);
      const fwdZ = -Math.cos(this.player.yaw);
      const rightX = Math.cos(this.player.yaw);
      const rightZ = -Math.sin(this.player.yaw);
      const targetVx = fwdX * forwardSpeed * (moveForward === 0 ? 0.35 : 1) + rightX * moveRight * 4.4 + this.climate.windX * 0.45;
      const targetVz = fwdZ * forwardSpeed * (moveForward === 0 ? 0.35 : 1) + rightZ * moveRight * 4.4 + this.climate.windZ * 0.45;
      const targetVy = flaring ? -2.6 : -5.4;
      const damp = 1 - Math.exp(-3.4 * dt);
      this.player.vx += (targetVx - this.player.vx) * damp;
      this.player.vz += (targetVz - this.player.vz) * damp;
      this.player.vy += (targetVy - this.player.vy) * damp;
      this.player.x += this.player.vx * dt;
      this.player.y += this.player.vy * dt;
      this.player.z += this.player.vz * dt;
      this.player.grounded = false;
      this.lastAirVy = 0;
      this.jumpJustPressed = false;
      this.parachuteSwayPhase += dt * 1.9;

      const groundY = this.world.getGroundHeightAt(this.player.x, this.player.z);
      const altM = Math.max(0, this.player.y - groundY);
      if (this.parachuteGroup) {
        this.parachuteGroup.position.set(this.player.x, this.player.y, this.player.z);
        this.parachuteGroup.rotation.set(
          Math.sin(this.parachuteSwayPhase * 0.7) * 0.04 + moveForward * -0.08,
          this.player.yaw,
          Math.cos(this.parachuteSwayPhase) * 0.06 + moveRight * -0.14,
        );
      }
      const altBucket = Math.ceil(altM / 10) * 10;
      if (altM > 5 && altBucket !== this.parachuteLastBannerAlt) {
        this.parachuteLastBannerAlt = altBucket;
        this.pushFeed(`PARACHUTE ALT ${Math.round(altM)}m${flaring ? ' · FLARING' : ''}`);
      }
      if (altM <= 0.45) {
        this.player.y = groundY;
        this.player.vy = 0;
        this.player.grounded = true;
        this.landingDip = 0.25;
        this.lastAirVy = 0;
        this.stopMultiplayerParachute(true);
      }
      phys = { stepped: false, swimStroke: false, foliageRustle: false };
    } else {
      if (this.jumpJustPressed && this.player.grounded) {
        // Larger smooth spring anticipation bob + subtle FOV lift + quiet takeoff whoosh
        this.jumpBobVel += JUMP_BOB_IMPULSE * 11.2;
        this.jumpLandFovPulse = Math.max(this.jumpLandFovPulse, 2.6);
        this.audio.playJumpWhoosh();
      }
      phys = stepCharacterPhysics(
        this.player,
        {
          moveForward,
          moveRight,
          sprint,
          jumpJustPressed: this.jumpJustPressed,
          jumpHeld: !pausedByUi && this.keys.has('Space'),
          slideJustPressed: this.slideJustPressed,
          slideToProne: this.slideToPronePending,
          leanTarget,
          stanceTarget,
          enduranceLevel: this.skills.endurance.level,
          speedMult: gearStats.speedMult,
          staminaRegenMult: gearStats.staminaRegenMult,
          stealthMult: gearStats.stealthMult,
        },
        this.world,
        dt,
      );
      this.resolvePropAndNpcCollisions(dt);
      this.jumpJustPressed = false;
      this.slideJustPressed = false;
      this.slideToPronePending = false;
      // Subtle stance-change viewbob (stand <-> crouch <-> prone)
      if (this.player.stance !== this.lastStanceForBob) {
        const rank = (s: Stance) => (s === 'stand' ? 2 : s === 'crouch' ? 1 : 0);
        const dir = rank(this.player.stance) - rank(this.lastStanceForBob);
        this.jumpBobVel += dir > 0 ? 0.52 : -0.46;
        this.lastStanceForBob = this.player.stance;
      }
      if (this.player.isSliding && !this.player.slideIntoProne) {
        this.crouchToggled = false;
      }
    }
    if (!this.parachuteActive) {
      if (!this.player.grounded) {
        this.lastAirVy = Math.min(this.lastAirVy, this.player.vy);
        if (!Number.isFinite(this.peakAirY) || this.player.y > this.peakAirY) {
          this.peakAirY = this.player.y;
        }
      } else if (!this.prevGrounded) {
        const impact = Math.max(Math.abs(this.lastAirVy), (phys as { landedImpact?: number }).landedImpact ?? 0);
        const fallDistM = Number.isFinite(this.peakAirY) ? Math.max(0, this.peakAirY - this.player.y) : 0;
        // Jumping/dropping from a high ledge/roof (CAR_ALARM_FALL_HEIGHT_M = 4.0m / 8 half-voxels) onto a car triggers its alarm!
        if (fallDistM >= CAR_ALARM_FALL_HEIGHT_M) {
          for (const cp of this.props) {
            if (!isVehiclePropKind(cp.kind)) continue;
            const cdx = this.player.x - cp.x;
            const cdz = this.player.z - cp.z;
            if (cdx * cdx + cdz * cdz > 10.24) continue;
            if (Math.abs(this.player.y - cp.y) > 3.6) continue;
            if (shouldFallTriggerCarAlarm(fallDistM, this.carAlarms.has(cp.id), this.explodedCarIds.has(cp.id))) {
              const alarmEntry = createVehicleAlarmEntry(cp.x, cp.y + 1.0, cp.z);
              this.carAlarms.set(cp.id, alarmEntry);
              this.soundStimuli.push({ x: cp.x, y: cp.y + 1.0, z: cp.z, db: 118, age: 0 });
              attractInfectedToAlarm(this.infected, cp.x, cp.z, 85, 24, this.player.x, this.player.z);
              this.pushBanner('CAR ALARM TRIGGERED — INFECTED INCOMING!');
              if (this.mpClient?.getStatus() === 'connected') {
                this.mpClient.send({
                  type: 'car_alarm',
                  propId: cp.id,
                  x: cp.x,
                  y: cp.y + 1.0,
                  z: cp.z,
                  remaining: alarmEntry.remaining,
                });
              }
              this.spawnOffFovZombiesToward(cp.x, cp.z, 2);
              break;
            }
          }
        }
        const fb = computeFallFeedback(impact);
        if (fb.landingDip > 0) {
          this.landingDip = Math.min(1, Math.max(this.landingDip, fb.landingDip));
          this.jumpBobVel -= fb.camDipMeters * 14.2;
          this.jumpLandFovPulse = Math.min(this.jumpLandFovPulse, -3.2 * Math.max(0.35, fb.landingDip));
          this.audio.playLandThud(Math.max(0.28, fb.landingDip));
          if (fb.traumaAdd > 0) {
            this.trauma = Math.min(1, this.trauma + fb.traumaAdd);
          }
          if (fb.chromaticAberration > 0) {
            this.chromaticAberrationPeak = Math.max(this.chromaticAberrationPeak, fb.chromaticAberration);
            this.chromaticAberrationDuration = Math.max(this.chromaticAberrationDuration, fb.chromaticDurationSec);
            this.chromaticAberrationTimer = this.chromaticAberrationDuration;
          }
        }
        this.lastAirVy = 0;
        this.peakAirY = -Infinity;
      }
    }
    // Softer, silkier spring-damper vertical jump/landing camera bob + FOV pulse
    const jbForce = -this.jumpBobY * 95 - this.jumpBobVel * 11.5;
    this.jumpBobVel += jbForce * dt;
    this.jumpBobY += this.jumpBobVel * dt;
    if (Math.abs(this.jumpBobY) < 0.0004 && Math.abs(this.jumpBobVel) < 0.002) {
      this.jumpBobY = 0;
      this.jumpBobVel = 0;
    }
    this.jumpLandFovPulse *= Math.exp(-8.5 * dt);
    if (Math.abs(this.jumpLandFovPulse) < 0.04) this.jumpLandFovPulse = 0;
    // Detect ANY newly fractured limb (fall break = loud bone crunch; combat hit break = subtle crunch!)
    {
      const newFrac = detectNewlyFracturedZone(this.lastZoneFracturedSnapshot, this.player.bio.zones);
      if (newFrac.zone) {
        const fromFall = !this.parachuteActive && this.landingDip > 0.68 && newFrac.isLeg;
        this.audio.playBoneCrunch(!fromFall);
        if (fromFall) {
          this.pushFeed('CRACK — Leg fractured from the fall!');
          this.chromaticAberrationPeak = Math.max(this.chromaticAberrationPeak, 0.92);
          this.chromaticAberrationDuration = 1.35;
          this.chromaticAberrationTimer = 1.35;
        }
      }
      for (const [zk, zv] of Object.entries(this.player.bio.zones)) {
        this.lastZoneFracturedSnapshot[zk] = Boolean(zv.fractured);
      }
    }
    this.prevGrounded = this.player.grounded;
    this.landingDip = Math.max(0, this.landingDip - dt * 4.5);

    // Step unmounted resting bicycles
    for (const bike of this.bicycles) {
      if (!bike.mounted) {
        stepBicycle(bike, this.player, 0, 0, this.world, dt);
      }
    }

    // Reward Endurance XP naturally as player sprints, swims, jumps & climbs
    if (this.player.isSprinting || this.player.isSwimming || this.player.onLadder) {
      const ex = addSkillXp(this.skills, 'endurance', dt * (this.player.isSwimming ? 4.5 : 2.6));
      if (ex.leveledUp) this.pushFeed(`${ex.skillLabel} Lv.${ex.newLevel}!`);
    }

    if (phys.stepped) {
      const under = this.world.getSurfaceBlockUnder(this.player.x, this.player.y, this.player.z);
      const underTr = getBlockTrait(under);
      const surfaceName = this.player.inWater
        ? 'Water'
        : under === BLOCK_IDS.SNOW_DRIFT || under === BLOCK_IDS.PACKED_SNOW
          ? 'Snow'
          : under === BLOCK_IDS.PINE_FLOOR_PLANK || under === BLOCK_IDS.PINE_LUMBER_WALL
            ? 'Pine Lumber'
            : under === BLOCK_IDS.WET_BENTONITE_CLAY || under === BLOCK_IDS.DRY_BENTONITE_CLAY
              ? 'Bentonite'
              : underTr && underTr.frictionMu >= 0.78
                ? 'Granite'
                : 'Dirt';
      this.audio.playFootstep(
        surfaceName,
        this.player.isSprinting ? 'run' : this.player.stance !== 'stand' ? 'crouch' : 'walk',
      );
      this.footstepSoundAccum += dt;
      if (this.player.footstepEmitDb > 22 && (this.player.isSprinting || this.footstepSoundAccum >= 0.35)) {
        this.footstepSoundAccum = 0;
        this.soundStimuli.push({
          x: this.player.x,
          y: this.player.y + 0.2,
          z: this.player.z,
          db: this.player.footstepEmitDb,
          age: 0,
        });
      }
      const isRainWet = this.climate.rainIntensity > 0.15 || this.climate.surfaceWetness > 0.35;
      const isSnowUnder = under === BLOCK_IDS.SNOW_DRIFT || under === BLOCK_IDS.PACKED_SNOW;
      const isMudUnder = under === BLOCK_IDS.WET_BENTONITE_CLAY || under === BLOCK_IDS.RIVER_SILT;
      const isSandUnder = under === BLOCK_IDS.RED_DESERT_SAND || under === BLOCK_IDS.CREEK_GRAVEL;
      const isRockUnder = Boolean(
        under === BLOCK_IDS.WIND_RIVER_GRANITE ||
        under === BLOCK_IDS.CAVE_STONE ||
        under === BLOCK_IDS.WET_LIMESTONE ||
        under === BLOCK_IDS.POURED_CONCRETE ||
        under === BLOCK_IDS.COBBLESTONE_WALL ||
        under === BLOCK_IDS.RED_DESERT_SANDSTONE,
      );
      if (blockLeavesFootprint(under) && !this.player.inWater && !isRockUnder) {
        this.decalManager.spawnFootprint(
          this.player.x,
          this.player.y,
          this.player.z,
          this.player.yaw,
          isSnowUnder ? 'snow' : isMudUnder ? 'mud' : isSandUnder ? 'sand' : 'soil',
          { wet: isRainWet },
        );
      }
      if (isSnowUnder && !this.player.inWater) {
        this.spawnParticles(this.player.x, this.player.y + 0.08, this.player.z, 4, 0xdfe8f2, 0.85, 0.045);
      }
    }
    if (this.player.inWater && !this.prevPlayerInWater) {
      const wyRaw = this.world.getWaterSurfaceY(this.player.x, this.player.y + 0.45, this.player.z, 2.8, true);
      const wy = wyRaw > 0 ? wyRaw : this.player.y + 0.08;
      const intensity = computeWaterSplashIntensity(this.player.vy, 1.0);
      this.spawnWaterSplash(this.player.x, wy, this.player.z, intensity);
    }
    this.prevPlayerInWater = Boolean(this.player.inWater);
    if (this.player.inWater || phys.swimStroke) {
      const pSpd = Math.hypot(this.player.vx, this.player.vz);
      const isFastSwim = Boolean(this.player.isSprinting && this.player.isSwimming && pSpd > 1.2);
      this.swimWakeAccum += dt;
      const wakeInterval = isFastSwim ? 0.095 : 0.16;
      if ((pSpd > 0.45 && this.swimWakeAccum >= wakeInterval) || phys.swimStroke) {
        this.swimWakeAccum = 0;
        const wyRaw = this.world.getWaterSurfaceY(this.player.x, this.player.y + 0.45, this.player.z, 2.8, true);
        const wy = wyRaw > 0 ? wyRaw : this.player.y + 0.1;
        // Crisp pixel-style swimming wake ring + square foam droplets trailing behind movement!
        const dirX = pSpd > 0.2 ? this.player.vx / pSpd : -Math.sin(this.player.yaw);
        const dirZ = pSpd > 0.2 ? this.player.vz / pSpd : -Math.cos(this.player.yaw);
        const prof = computeSwimStrokeProfile(isFastSwim, pSpd, Math.random());
        this.spawnWaterSplash(
          this.player.x - dirX * (isFastSwim ? 0.34 : 0.26),
          wy,
          this.player.z - dirZ * (isFastSwim ? 0.34 : 0.26),
          phys.swimStroke ? Math.max(0.38, prof.splashIntensity) : prof.splashIntensity * 0.72,
          true,
        );
        this.spawnParticles(
          this.player.x - dirX * 0.35,
          wy + 0.03,
          this.player.z - dirZ * 0.35,
          isFastSwim ? prof.bubbleCount : Math.max(2, Math.floor(prof.bubbleCount * 0.7)),
          0xe6f6ff,
          isFastSwim ? 1.45 : 0.95,
          isFastSwim ? 0.092 : 0.075,
        );
      }
      this.swimAudioAccum += dt;
      if ((phys.swimStroke && this.swimAudioAccum >= 0.32) || (pSpd > 0.65 && this.swimAudioAccum >= this.swimStrokeTargetSec)) {
        const prof = computeSwimStrokeProfile(isFastSwim, pSpd, Math.random());
        this.swimAudioAccum = 0;
        this.swimStrokeTargetSec = prof.intervalSec;
        this.audio.playSwimStroke(isFastSwim, 0);
        this.soundStimuli.push({
          x: this.player.x,
          y: this.player.y + 0.2,
          z: this.player.z,
          db: prof.noiseDb,
          age: 0,
        });
      }
    } else {
      this.swimAudioAccum = 0.28;
      this.swimStrokeTargetSec = 0.56;
    }
    if (phys.foliageRustle) this.audio.playFoliageRustle();
    if (this.player.onLadder && Math.abs(this.player.vy) > 0.6 && Math.random() < dt * 3.5) {
      this.audio.playLadderStep();
    }

    // Progressive Block Mining while holding LMB on tool/hand
    if (!pausedByUi) {
      this.stepProgressiveBlockMining(dt);
    }

    // Biometrics, Radiation & Thermal Coupling
    const radShield = 1 - gearStats.totalRadProtection;
    const rawRad = this.propagation.sampleRadiationMsvH(this.world, this.player.x, this.player.y + 0.9, this.player.z);
    const ambientRad = rawRad * radShield;
    const activeLightDef = HANDHELD_LIGHTS[this.equipables.activeLight];
    const lightWarmth = this.equipables.lightOn ? activeLightDef.warmthC : 0;
    const radiantWarmth = this.propagation.sampleRadiantWarmthC(this.world, this.player.x, this.player.y + 0.8, this.player.z) + lightWarmth;

    stepCharacterBiometrics(this.player, this.climate, radiantWarmth, ambientRad, this.world, dt, {
      coldResist: gearStats.coldResist,
      bleedResist: gearStats.bleedResist,
      radResist: gearStats.totalRadProtection,
    });

    // Torch ignition of nearby weed crops!
    if (this.equipables.lightOn && activeLightDef.ignitesCrops && Math.random() < dt * 2.5) {
      const cvx = Math.floor(this.player.x / VOXEL_SIZE);
      const cvy = Math.floor((this.player.y + 0.6) / VOXEL_SIZE);
      const cvz = Math.floor(this.player.z / VOXEL_SIZE);
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (this.world.getBlock(cvx + dx, cvy, cvz + dz) === BLOCK_IDS.CANNABIS_CROP) {
            this.world.setBlock(cvx + dx, cvy, cvz + dz, BLOCK_IDS.BURNT_CROP, true);
            this.audio.playFireCrackle();
          }
        }
      }
    }

    // Barbed Wire / Spike Trap self & AI hazards
    const pFootBlock = this.world.getBlock(Math.floor(this.player.x / VOXEL_SIZE), Math.floor((this.player.y + 0.2) / VOXEL_SIZE), Math.floor(this.player.z / VOXEL_SIZE));
    if (this.playMode !== 'creative' && !this.adminGodMode && (pFootBlock === BLOCK_IDS.BARBED_WIRE_TRAP || pFootBlock === BLOCK_IDS.SPIKE_TRAP) && Math.random() < dt * 1.4) {
      applyPlayerTrauma(this.player, 'leftLeg', 6 * (1 - gearStats.bleedResist * 0.5), 0.2 * (1 - gearStats.bleedResist), 0);
    }
    if (Math.random() < dt * 1.8) {
      for (const inf of this.infected) {
        if (!inf.alive) continue;
        const ib = this.world.getBlock(Math.floor(inf.x / VOXEL_SIZE), Math.floor((inf.y + 0.2) / VOXEL_SIZE), Math.floor(inf.z / VOXEL_SIZE));
        if (ib === BLOCK_IDS.BARBED_WIRE_TRAP || ib === BLOCK_IDS.SPIKE_TRAP) {
          const hit = applyInfectedBallisticHit(inf, 'limbs', 260, 1, 0, 0);
          if (hit.killed) this.handleInfectedKilled(inf);
        }
      }
      for (const r of this.raiders) {
        if (!r.alive) continue;
        const rb = this.world.getBlock(Math.floor(r.x / VOXEL_SIZE), Math.floor((r.y + 0.2) / VOXEL_SIZE), Math.floor(r.z / VOXEL_SIZE));
        if (rb === BLOCK_IDS.BARBED_WIRE_TRAP || rb === BLOCK_IDS.SPIKE_TRAP) {
          const hit = applyRaiderHit(r, 'limbs', 220, 0, 0, this.world);
          if (hit.killed) this.handleRaiderKilled(r);
        }
      }
    }

    if (!this.player.bio.alive && this.playMode !== 'creative' && !this.adminGodMode) {
      const cause =
        (this.player.bio.infection ?? 0) > 0.7
          ? 'illness'
          : this.player.bio.radiationMsv > 300
            ? 'radiation'
            : (this.player.bio.foodPoisoning ?? 0) > 0.6
              ? 'poison'
              : this.player.bio.bloodMl < 500
                ? 'bleed'
                : this.player.bio.hydration < 2
                  ? 'dehydration'
                  : this.player.bio.calories < 2
                    ? 'starvation'
                    : this.player.bio.coreTempC < 28
                      ? 'hypothermia'
                      : 'horde';
      this.deathMessage = formatTerrariaDeathMessage(this.characterName, cause);
      this.deathCamDrop = 0;
      this.chatLog.push({
        id: this.nextChatId++,
        kind: 'world',
        sender: 'DEATH',
        text: this.deathMessage,
        timestampMs: Date.now(),
      });
      if (this.chatLog.length > 60) this.chatLog.shift();
      this.mpClient?.sendPlayerDied(cause);
      this.closeAllUiOnDeath();
      this.spawnSurvivalDeathBackpack();
      this.validateRespawnBed(false);
      this.mode = 'dead';
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      this.emitHud();
      return;
    }

    // Geiger counter clicks when holding Geiger counter, wearing dosimeter trinket, or near radiation
    const activeHotbarSlot = this.hotbarWheel[this.activeHotbarIndex];
    const holdingGeigerNow =
      activeHotbarSlot?.id === 'item_geiger_counter' ||
      activeHotbarSlot?.weaponCode === 'geiger' ||
      gearStats.dosimeterEquipped;
    const currentRadMsv = this.player.bio.currentRadRateMsvH;

    if (holdingGeigerNow || currentRadMsv > 0.005) {
      const radRate = Math.max(0.005, currentRadMsv);
      const interval = holdingGeigerNow
        ? Math.max(0.06, 1.2 / (0.3 + radRate * 25))
        : Math.max(0.2, 2.5 / (0.4 + radRate * 0.8));
      this.geigerAccum -= dt * (1 / interval);
      if (this.geigerAccum <= 0) {
        this.geigerAccum = 1;
        this.audio.playGeigerClick();
      }
    }

    // Step active DayZ x Unturned cooking stations & subtle steam/smoke particles
    if (this.cookingStations.size > 0) {
      this.cookingParticleAccum += dt;
      const emitParts = this.cookingParticleAccum >= 0.25;
      if (emitParts) this.cookingParticleAccum = 0;
      for (const [sKey, st] of this.cookingStations.entries()) {
        const events = stepCookingStation(st, dt, this.climate.ambientTempC);
        if (sKey === this.activeCookingStationKey || events.waterPurified || events.fireDied || events.newlyCooked.length > 0 || events.newlyBurnt.length > 0) {
          this.cookingSnapTick++;
        }
        if (emitParts && st.lit) {
          const c1 = sKey.indexOf(',');
          const c2 = sKey.indexOf(',', c1 + 1);
          const wx = (+sKey.slice(0, c1) + 0.5) * VOXEL_SIZE;
          const wy = (+sKey.slice(c1 + 1, c2) + 0.85) * VOXEL_SIZE;
          const wz = (+sKey.slice(c2 + 1) + 0.5) * VOXEL_SIZE;
          const cdx = wx - this.player.x;
          const cdz = wz - this.player.z;
          if (cdx * cdx + cdz * cdz < 576) {
            if (st.burning) this.spawnParticles(wx, wy, wz, 2, 0x2c2825, 1.8, 0.09);
            else if (st.steaming) this.spawnParticles(wx, wy, wz, 1, 0xd8dee4, 1.1, 0.08);
            else if (st.sizzling) this.spawnParticles(wx, wy, wz, 1, 0xb8a898, 1.0, 0.06);
          }
        }
        if (events.waterPurified) this.pushFeed('Water at campfire finished boiling — safe to drink!');
        if (events.fireDied) this.pushFeed('Campfire burned down to cold ash.');
        for (const lbl of events.newlyCooked) this.pushFeed(`${lbl} is Cooked perfectly!`);
        for (const lbl of events.newlyBurnt) this.pushBanner(`${lbl} burned!`);
      }
    }

    // Gentle real-time food spoilage in backpack (~every 12s)
    this.spoilageAccum += dt;
    if (this.spoilageAccum >= 12) {
      const dtHours = this.spoilageAccum / 1440;
      this.spoilageAccum = 0;
      for (const s of this.inventory.slots) {
        if (!s) continue;
        if (s.expansionItemId) {
          const sp = stepFoodSpoilage(s.expansionItemId, s.foodAgeHours ?? 0, dtHours, this.climate.ambientTempC, Boolean(s.foodSalted));
          s.foodAgeHours = sp.ageHours;
          s.foodFreshness = sp.freshness === 'aging' ? 'stale' : sp.freshness;
        } else if (s.foodItemKey) {
          const prof = FOOD_COOK_PROFILES[s.foodItemKey];
          if (prof && prof.spoilHours > 0) {
            const tempMult = this.climate.ambientTempC <= 0 ? 0.15 : this.climate.ambientTempC <= 8 ? 0.45 : this.climate.ambientTempC >= 24 ? 1.55 : 1.0;
            const saltMult = s.foodSalted ? 0.35 : 1.0;
            const smokeMult = s.foodSmoked ? 0.45 : 1.0;
            const nextAge = (s.foodAgeHours ?? 0) + dtHours * tempMult * saltMult * smokeMult;
            s.foodAgeHours = nextAge;
            s.foodFreshness = nextAge >= prof.spoilHours ? 'spoiled' : nextAge >= prof.spoilHours * 0.6 ? 'stale' : 'fresh';
          }
        }
      }
    }

    // Directional SpotLight for Flashlight / Weapon Rail Light + PointLight for torches/glowsticks
    const tickWpn = this.getActiveWeaponState();
    const tickEff = tickWpn ? this.getEffectiveFirearmStats(tickWpn.code) : null;
    const railLightActive = Boolean(tickEff?.hasFlashlight && this.weaponLightOn);
    const handheldOn = this.equipables.lightOn && this.equipables.activeLight !== 'none';
    const isFlashlightHandheld = handheldOn && this.equipables.activeLight === 'flashlight';
    if (railLightActive || isFlashlightHandheld) {
      this.weaponSpotLight.visible = true;
      this.weaponSpotLight.color.setHex(railLightActive ? 0xfff8e6 : activeLightDef.colorHex);
      this.weaponSpotLight.intensity = railLightActive ? 3.6 : Math.max(2.6, activeLightDef.intensity * 1.12);
      this.weaponSpotLight.distance = railLightActive ? 34 : Math.max(24, activeLightDef.distance * 1.3);
      this.playerLight.visible = true;
      this.playerLight.color.setHex(railLightActive ? 0xfff8e6 : activeLightDef.colorHex);
      this.playerLight.intensity = 0.42;
      this.playerLight.distance = 7.5;
    } else if (handheldOn) {
      this.weaponSpotLight.visible = false;
      this.weaponSpotLight.intensity = 0;
      this.playerLight.visible = activeLightDef.intensity > 0.01;
      this.playerLight.color.setHex(activeLightDef.colorHex);
      this.playerLight.intensity = Math.min(1.65, activeLightDef.intensity * 0.85);
      this.playerLight.distance = activeLightDef.distance;
    } else {
      this.weaponSpotLight.visible = false;
      this.weaponSpotLight.intensity = 0;
      this.playerLight.visible = false;
      this.playerLight.intensity = 0;
    }

    // Voxel Water Flow, Fire, Leaf Decay & Regrowth (once per rendered frame to avoid 2x catch-up spikes)
    if (isFinalSubstep) {
      this.propagation.stepWaterFlow(this.world, visualDt);
      const fireParts = this.propagation.stepFire(this.world, visualDt, this.climate.windX, this.climate.windZ, this.climate.rainIntensity);
      for (const fp of fireParts) {
        this.spawnParticles(fp.x, fp.y, fp.z, 1, fp.type === 'ember' ? 0xf2a544 : 0x5c5854, 1.4, 0.08);
      }
      const decayedLeaves = this.propagation.stepLeafDecayAndRegrowth(this.world, visualDt);
      for (const dl of decayedLeaves) {
        this.spawnParticles(dl.x, dl.y, dl.z, 2, dl.colorHex, 1.2, 0.07);
      }
      this.stepActiveFireSim(visualDt);
    }
    if (this.lodRebuildCooldown > 0) this.lodRebuildCooldown -= dt;
    if (
      isFinalSubstep &&
      this.lodDirtyFromStream &&
      this.lodRebuildCooldown <= 0 &&
      this.streamedColsSinceLodRebuild >= (this.isSoftwareGl ? 64 : 64)
    ) {
      this.lodDirtyFromStream = false;
      this.streamedColsSinceLodRebuild = 0;
      this.lodRebuildCooldown = this.isSoftwareGl ? 16.0 : 14.0;
      this.updateDistantLodRings(false, undefined, undefined, true);
    }

    // Periodic scent node for blood tracking
    this.scentAccum += dt;
    if (this.scentAccum >= 1.5) {
      this.scentAccum = 0;
      let totalBleed = 0;
      const bz = this.player.bio.zones;
      for (const k in bz) totalBleed += bz[k as keyof typeof bz].bleeding;
      if (totalBleed > 0.05) {
        this.scentNodes.push({ x: this.player.x, z: this.player.z, intensity: Math.min(1, totalBleed), age: 0 });
        if (this.scentNodes.length > 24) this.scentNodes.shift();
      }
    }
    for (let i = this.soundsAgeTick(dt); i >= 0; i--) {
      void i;
    }

    // Check player projectiles hitting neutral/wandering survivors (turns them into hostile raiders!)
    this.checkPlayerProjectilesVsNpcs(dt);

    // Ballistics Step (Infected + Raiders + Wildlife + Birds + Voxels with exact articulated rig raycasts)
    const ballEvents = stepBallistics(
      this.projectiles,
      this.world,
      this.infected,
      this.climate.windX,
      this.climate.windZ,
      dt,
      this.wildlife,
      this.birds,
      this.player.x,
      this.player.z,
      this.raiders,
      this.exactRigTester,
    );
    for (const ev of ballEvents) {
      if (ev.type === 'infected_flesh' || ev.type === 'infected_kill') {
        const bdx = -ev.nx;
        const bdy = Math.max(-0.25, Math.min(0.45, -ev.ny + 0.14));
        const bdz = -ev.nz;
        const isKill = ev.type === 'infected_kill';
        const isHead = ev.hitZone === 'head';
        this.spawnBloodSplatterBurst(ev.x, ev.y, ev.z, bdx, bdy, bdz, isKill ? 20 : isHead ? 16 : 14);
        if (ev.isCorpse && ev.infectedId !== undefined) {
          this.infectedRenderer.applyRagdollImpulse(ev.infectedId, -ev.nx * 2.0, 0.52, -ev.nz * 2.0, ev.hitZone ?? 'torso');
        }
        if (ev.infectedId !== undefined) {
          this.infectedRenderer.addWoundDecal(
            ev.infectedId,
            ev.hitZone ?? 'torso',
            ev.x,
            ev.y,
            ev.z,
            ev.nx,
            ev.ny,
            ev.nz,
            isHead ? 0.12 : 0.15,
          );
          if (ev.isArrow && ev.dirX !== undefined && ev.dirY !== undefined && ev.dirZ !== undefined) {
            this.stuckArrows.stick({
              hitX: ev.x,
              hitY: ev.y,
              hitZ: ev.z,
              dirX: ev.dirX,
              dirY: ev.dirY,
              dirZ: ev.dirZ,
              isBolt: ev.isBolt,
              timeSec: this.simTime,
              attachTarget: this.infectedRenderer.getAttachGroup(ev.infectedId),
            });
          }
        }
        const allowGore = Boolean(ev.goreCapable);
        if (allowGore && ev.goreLimb) {
          this.spawnGoreGib(ev.x, ev.y, ev.z, ev.nx, Math.max(0.35, ev.ny + 0.35), ev.nz, ev.goreLimb);
        } else if (allowGore && !ev.isCorpse && (ev.hitZone === 'limbs' || isKill || (isHead && Math.random() < 0.72))) {
          const limbPool: Array<'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg'> = ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
          const gKind = isHead ? 'head' : limbPool[Math.floor(Math.random() * limbPool.length)];
          this.spawnGoreGib(ev.x, ev.y, ev.z, ev.nx, Math.max(0.32, ev.ny + 0.36), ev.nz, gKind);
        }
        if (allowGore && !ev.isCorpse && isKill && Math.random() < 0.65) {
          const extraPool: Array<'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg'> = ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
          this.spawnGoreGib(ev.x, ev.y, ev.z, -ev.nx * 0.7, 0.52, -ev.nz * 0.7, extraPool[Math.floor(Math.random() * extraPool.length)]);
        }
        this.hitMarkerTimer = 0.26;
        this.hitMarkerKind = isKill ? 'kill' : isHead ? 'headshot' : 'hit';
        this.playFleshImpact(ev.x, ev.y, ev.z, isKill ? 1.22 : isHead ? 1.14 : 1.0);
        if (this.mpClient?.getStatus() === 'connected' && ev.infectedId !== undefined) {
          this.mpClient.send({
            type: 'ai_damage',
            kind: 'infected',
            id: ev.infectedId,
            damage: Math.max(8, Math.round(ev.remainingEnergyJ / 18)),
          });
        }
        if (ev.type === 'infected_kill' && ev.infectedId !== undefined) {
          const inf = this.infected.find((x) => x.id === ev.infectedId);
          if (inf) this.handleInfectedKilled(inf);
        }
      } else if (ev.type === 'infected_armor_stop') {
        this.spawnParticles(ev.x, ev.y, ev.z, 6, 0xf2c96d, 4.5, 0.045);
        this.hitMarkerTimer = 0.18;
        this.hitMarkerKind = 'armor';
        this.audio.playArmorClang();
      } else if (ev.type === 'raider_hit' || ev.type === 'raider_kill') {
        const bdx = -ev.nx;
        const bdy = Math.max(-0.25, Math.min(0.45, -ev.ny + 0.12));
        const bdz = -ev.nz;
        const rIsKill = ev.type === 'raider_kill';
        const rIsHead = ev.hitZone === 'head';
        this.spawnBloodSplatterBurst(ev.x, ev.y, ev.z, bdx, bdy, bdz, rIsKill ? 16 : 11);
        if (ev.isCorpse && ev.raiderId !== undefined) {
          this.raiderRenderer.applyRagdollImpulse(ev.raiderId, -ev.nx * 2.1, 0.52, -ev.nz * 2.1, ev.hitZone ?? 'torso');
        }
        if (ev.isArrow && ev.raiderId !== undefined && ev.dirX !== undefined && ev.dirY !== undefined && ev.dirZ !== undefined) {
          this.stuckArrows.stick({
            hitX: ev.x,
            hitY: ev.y,
            hitZ: ev.z,
            dirX: ev.dirX,
            dirY: ev.dirY,
            dirZ: ev.dirZ,
            isBolt: ev.isBolt,
            timeSec: this.simTime,
            attachTarget: this.raiderRenderer.getAttachGroup(ev.raiderId),
          });
        }
        if (ev.goreCapable && ev.goreLimb) {
          this.spawnGoreGib(ev.x, ev.y, ev.z, ev.nx, Math.max(0.35, ev.ny + 0.38), ev.nz, ev.goreLimb);
        } else if (ev.goreCapable && !ev.isCorpse && (rIsKill || ev.hitZone === 'limbs' || rIsHead)) {
          const gKind = rIsHead ? 'head' : 'leftArm';
          this.spawnGoreGib(ev.x, ev.y, ev.z, ev.nx, Math.max(0.35, ev.ny + 0.38), ev.nz, gKind);
        }
        if (!ev.isCorpse) {
          this.hitMarkerTimer = 0.25;
          this.hitMarkerKind = rIsKill ? 'kill' : rIsHead ? 'headshot' : 'hit';
        }
        this.playFleshImpact(ev.x, ev.y, ev.z, ev.type === 'raider_kill' ? 1.15 : 0.98);
        if (!ev.isCorpse && this.mpClient?.getStatus() === 'connected' && ev.raiderId !== undefined) {
          this.mpClient.send({
            type: 'ai_damage',
            kind: 'raider',
            id: ev.raiderId,
            damage: Math.max(8, Math.round(ev.remainingEnergyJ / 20)),
          });
        }
        if (ev.type === 'raider_kill' && ev.raiderId !== undefined) {
          const r = this.raiders.find((x) => x.id === ev.raiderId);
          if (r) this.handleRaiderKilled(r);
        }
      } else if (ev.type === 'wildlife_hit' || ev.type === 'wildlife_kill') {
        const bdx = -ev.nx;
        const bdy = Math.max(-0.25, Math.min(0.45, -ev.ny + 0.12));
        const bdz = -ev.nz;
        this.spawnBloodSplatterBurst(ev.x, ev.y, ev.z, bdx, bdy, bdz, ev.type === 'wildlife_kill' ? 15 : 10);
        if (ev.isCorpse && ev.wildlifeId !== undefined) {
          this.wildlifeRenderer.applyRagdollImpulse(ev.wildlifeId, -ev.nx * 1.9, 0.45, -ev.nz * 1.9);
        }
        if (ev.isArrow && ev.wildlifeId !== undefined && ev.dirX !== undefined && ev.dirY !== undefined && ev.dirZ !== undefined) {
          this.stuckArrows.stick({
            hitX: ev.x,
            hitY: ev.y,
            hitZ: ev.z,
            dirX: ev.dirX,
            dirY: ev.dirY,
            dirZ: ev.dirZ,
            isBolt: ev.isBolt,
            timeSec: this.simTime,
            attachTarget: this.wildlifeRenderer.getAttachGroup(ev.wildlifeId),
          });
        }
        if (ev.goreCapable && ev.goreLimb) {
          this.spawnGoreGib(ev.x, ev.y, ev.z, ev.nx, Math.max(0.32, ev.ny + 0.36), ev.nz, ev.goreLimb);
        } else if (ev.goreCapable && !ev.isCorpse && (ev.type === 'wildlife_kill' || ev.hitZone === 'head')) {
          this.spawnGoreGib(ev.x, ev.y, ev.z, ev.nx, Math.max(0.32, ev.ny + 0.36), ev.nz, 'head');
        }
        if (!ev.isCorpse) {
          this.hitMarkerTimer = 0.22;
          this.hitMarkerKind = ev.type === 'wildlife_kill' ? 'kill' : ev.hitZone === 'head' ? 'headshot' : 'hit';
        }
        if (!ev.isCorpse && this.mpClient?.getStatus() === 'connected' && ev.wildlifeId !== undefined) {
          this.mpClient.send({
            type: 'ai_damage',
            kind: 'wildlife',
            id: ev.wildlifeId,
            damage: Math.max(8, Math.round(ev.remainingEnergyJ / 20)),
          });
        }
        if (ev.type === 'wildlife_kill') {
          this.pushFeed('Game downed — aim at carcass & press [F] to harvest.');
          const h = addSkillXp(this.skills, 'hunting', 32);
          if (h.leveledUp) this.pushFeed(`${h.skillLabel} Lv.${h.newLevel}!`);
        }
      } else if (ev.type === 'bird_kill') {
        this.spawnParticles(ev.x, ev.y, ev.z, 8, 0x948978, 2.8, 0.06);
        this.hitMarkerTimer = 0.2;
        this.pushFeed('Bird shot down!');
      } else if (ev.type === 'water_splash') {
        const isSludge = ev.blockId === BLOCK_IDS.NUCLEAR_SLUDGE;
        this.spawnWaterSplash(ev.x, ev.y, ev.z, 0.36, false, isSludge);
      } else if (ev.type === 'glass_shatter') {
        this.spawnParticles(ev.x, ev.y, ev.z, 18, 0xaee2f2, 5.2, 0.065);
        this.audio.playGlassShatter();
        if (ev.brokenVoxel) {
          this.remeshAllDirtySubchunks(4.0);
          if (this.mpClient?.getStatus() === 'connected') {
            this.mpClient.send({
              type: 'voxel_edit',
              vx: ev.brokenVoxel.vx,
              vy: ev.brokenVoxel.vy,
              vz: ev.brokenVoxel.vz,
              blockId: BLOCK_IDS.AIR,
            });
          }
          this.recheckWorldLootSupport(ev.x, ev.z, 4.0);
        }
      } else if (ev.type === 'voxel_hit' || ev.type === 'voxel_penetrate' || ev.type === 'ricochet') {
        if (ev.blockId === BLOCK_IDS.EXPLOSIVE_FUEL_BARREL && ev.brokenVoxel) {
          this.triggerBarrelExplosion(ev.brokenVoxel.vx, ev.brokenVoxel.vy, ev.brokenVoxel.vz);
        } else {
          const matKind = classifyBlockMaterial(ev.blockId);
          this.decalManager.spawnImpactDecal(ev.x, ev.y, ev.z, ev.nx, ev.ny, ev.nz, matKind, false);
          if (matKind === 'wood' && ev.blockId !== undefined) {
            this.spawnWoodChipBurstAt(ev.x, ev.y, ev.z, ev.nx, ev.ny, ev.nz, ev.blockId, 'bullet');
          } else {
            this.spawnMaterialBurst(ev.x, ev.y, ev.z, matKind, 'bullet');
          }
          if (ev.blockId !== undefined) {
            const hitTr = getBlockTrait(ev.blockId);
            if (hitTr?.isTreeLeaf) {
              this.spawnLeafBurstAt(ev.x, ev.y, ev.z, ev.blockId, 9);
            }
          }
          if (ev.isArrow && ev.dirX !== undefined && ev.dirY !== undefined && ev.dirZ !== undefined) {
            this.stuckArrows.stick({
              hitX: ev.x,
              hitY: ev.y,
              hitZ: ev.z,
              dirX: ev.dirX,
              dirY: ev.dirY,
              dirZ: ev.dirZ,
              isBolt: ev.isBolt,
              timeSec: this.simTime,
            });
          }
          if (ev.type === 'ricochet') {
            this.spawnParticles(ev.x, ev.y, ev.z, 5, 0xffe073, 4.9, 0.036);
            this.audio.playMaterialImpact('metal', 'bullet');
          } else {
            this.audio.playMaterialImpact(matKind, 'bullet');
          }
        }
      }
    }

    // Step active car alarms (dual-tone pulsing horn, off-FOV zombies, & raider scout escalation)
    if (this.carAlarms.size > 0) {
      for (const [carId, al] of this.carAlarms.entries()) {
        al.remaining -= dt;
        al.elapsed += dt;
        if (al.remaining <= 0 || this.explodedCarIds.has(carId)) {
          this.carAlarms.delete(carId);
          continue;
        }
        al.beepAccum += dt;
        if (al.beepAccum >= 0.42) {
          al.beepAccum = 0;
          al.beepHigh = !al.beepHigh;
          if (al.beepHigh) {
            // Subtle amber alarm flash spark at hood/roof
            this.spawnParticles(al.x, al.y + 0.55, al.z, 2, 0xffaa2b, 0.8, 0.09);
          }
          const dist = Math.hypot(al.x - this.player.x, al.y - this.player.y, al.z - this.player.z);
          if (dist < 115) {
            const sp = computeSpatialAudioParams(
              this.player.x,
              this.player.y + this.player.eyeHeight,
              this.player.z,
              this.player.yaw,
              al.x,
              al.y,
              al.z,
              115,
              this.settings.audioPreset ?? 'headphones',
              this.settings.spatialStrength ?? 1.0,
            );
            if (sp.audible) {
              this.audio.playCarAlarmPulse(al.beepHigh, sp.pan, sp.lowpassHz, sp.reverbSend, dist);
            }
          }
        }
        al.alertAccum += dt;
        if (al.alertAccum >= 1.1) {
          al.alertAccum = 0;
          this.soundStimuli.push({ x: al.x, y: al.y, z: al.z, db: 118, age: 0 });
          attractInfectedToAlarm(this.infected, al.x, al.z, 85, 22, this.player.x, this.player.z);
        }
        al.spawnAccum -= dt;
        if (al.spawnAccum <= 0 && al.spawnedZombies < al.maxSpawnZombies) {
          al.spawnAccum = 4.2 + Math.random() * 1.8;
          const batch = Math.min(2, al.maxSpawnZombies - al.spawnedZombies);
          al.spawnedZombies += batch;
          this.spawnOffFovZombiesToward(al.x, al.z, batch);
        }
        if (!al.raiderScoutQueued && al.elapsed >= 9.5) {
          al.raiderScoutQueued = true;
          const nearTown = this.findNearestTownPoi(al.x, al.z, 82);
          this.pendingScoutWaves.push({
            id: this.nextScoutWaveId++,
            kind: 'raider_scout',
            reason: 'car_alarm',
            targetX: al.x,
            targetZ: al.z,
            delaySec: 4.5 + Math.random() * 3.5,
            count: 2,
            nearTownName: nearTown?.name,
          });
        }
      }
    }

    // Step delayed off-FOV zombie waves & raider scout squads triggered by alarms/explosions
    if (this.pendingScoutWaves.length > 0 && this.mode === 'playing' && !this.mpStagingActive) {
      for (let i = this.pendingScoutWaves.length - 1; i >= 0; i--) {
        const w = this.pendingScoutWaves[i];
        w.delaySec -= dt;
        if (w.delaySec > 0) continue;
        this.pendingScoutWaves.splice(i, 1);
        if (w.kind === 'zombie_wave') {
          this.spawnOffFovZombiesToward(w.targetX, w.targetZ, w.count);
        } else {
          const aliveRaiders = this.raiders.reduce((acc, r) => acc + (r.alive ? 1 : 0), 0);
          if (aliveRaiders < 28) {
            const sp = pickOffFovSpawnPoint(this.player.x, this.player.z, this.player.yaw, w.targetX, w.targetZ, 34, 56);
            const hpMult = this.difficulty === 'scavenger' ? 0.85 : this.difficulty === 'hardcore' ? 1.3 : 1.0;
            const squad = spawnRaiderSquadAt(
              this.world,
              sp.x,
              sp.z,
              w.count,
              hpMult,
              { x: w.targetX, z: w.targetZ, kind: 'ambush' },
              this.playerHasFirearm(),
            );
            this.raiders.push(...squad);
            this.pushFeed(
              w.reason === 'explosion'
                ? 'Raider scouts spotted converging on the blast site!'
                : 'Raiders heard the car alarm and are scouting the area!',
            );
          }
        }
      }
    }

    // Evaluate Town Defense events ("DEFEND <TOWN NAME>" ONLY for discovered towns!)
    if (this.mode === 'playing' && !this.mpStagingActive && this.npcs.length > 0) {
      const townPoiNow = pickDefendableTownPoi(
        this.genWorld.pois.map((p, idx) => ({
          id: `${p.name}_${Math.round(p.x)}_${Math.round(p.z)}`,
          name: p.name,
          kind: p.kind,
          x: p.x,
          z: p.z,
          discovered: this.discoveredPoiIds.has(`poi_${idx}`),
        })),
        this.player.x,
        this.player.z,
        this.activeTownDefense?.townId,
      );
      if (townPoiNow) {
        const defRad = 48;
        const r2 = defRad * defRad;
        let zInTown = 0;
        let rInTown = 0;
        let npcsAlive = 0;
        for (const z of this.infected) {
          if (!z.alive) continue;
          const dx = z.x - townPoiNow.x;
          const dz = z.z - townPoiNow.z;
          if (dx * dx + dz * dz <= r2) zInTown++;
        }
        for (const r of this.raiders) {
          if (!r.alive) continue;
          const dx = r.x - townPoiNow.x;
          const dz = r.z - townPoiNow.z;
          if (dx * dx + dz * dz <= r2) rInTown++;
        }
        for (const n of this.npcs) {
          if (!n.alive || n.isWanderer || n.isTrader) continue;
          npcsAlive++;
        }
        const townPoiKey = `${townPoiNow.name}_${Math.round(townPoiNow.x)}_${Math.round(townPoiNow.z)}`;
        const initCount = this.townInitialNpcCounts.get(townPoiKey) ?? Math.max(1, npcsAlive);
        const step = evaluateTownDefenseStep(
          this.activeTownDefense,
          { id: townPoiKey, name: townPoiNow.name, x: townPoiNow.x, z: townPoiNow.z, radiusM: defRad },
          zInTown,
          rInTown,
          npcsAlive,
          initCount,
          dt,
        );
        this.activeTownDefense = step.state;
        if (step.result.justStarted && step.state) {
          const threatLabel =
            step.state.threatKind === 'mixed'
              ? 'ZOMBIES & RAIDERS'
              : step.state.threatKind === 'raiders'
                ? 'RAIDERS'
                : 'ZOMBIES';
          this.pushBanner(`DEFEND "${step.state.townName.toUpperCase()}" FROM ${threatLabel}!`);
          this.pushFeed(`Town Alert: ${step.state.townName} is under attack by ${threatLabel.toLowerCase()}!`);
          if (this.mpClient?.getStatus() === 'connected') {
            this.mpClient.send({
              type: 'town_event',
              townName: step.state.townName,
              status: 'started',
              threatKind: step.state.threatKind,
            });
          }
        } else if (step.result.justWon && step.state) {
          this.townReputation = Math.min(100, this.townReputation + step.result.repDelta);
          this.factionTownRep = clampFactionRep(this.factionTownRep + step.result.repDelta * 2);
          this.scripWallet = clampScripWallet(this.scripWallet + step.result.scripDelta);
          const standing = getFactionStandingState(this.factionTownRep);
          this.pushBanner(`${step.state.townName.toUpperCase()} DEFENDED! +${step.result.repDelta} REP`);
          this.pushFeed(
            `Saved ${step.state.townName}! Town Rep +${step.result.repDelta} (${standing}), +${step.result.scripDelta} scrip.`,
          );
          if (this.mpClient?.getStatus() === 'connected') {
            this.mpClient.send({
              type: 'town_event',
              townName: step.state.townName,
              status: 'victory',
              threatKind: step.state.threatKind,
              repDelta: step.result.repDelta,
              scripDelta: step.result.scripDelta,
            });
          }
          this.activeTownDefense = null;
        } else if (step.result.justFailed && step.state) {
          this.townReputation = Math.max(-100, this.townReputation + step.result.repDelta);
          this.factionTownRep = clampFactionRep(this.factionTownRep + step.result.repDelta * 2);
          this.pushBanner(`${step.state.townName.toUpperCase()} OVERRUN!`);
          if (this.mpClient?.getStatus() === 'connected') {
            this.mpClient.send({
              type: 'town_event',
              townName: step.state.townName,
              status: 'failed',
              threatKind: step.state.threatKind,
              repDelta: step.result.repDelta,
            });
          }
          this.activeTownDefense = null;
        }
      }
    }

    // AI Steps: Infected <-> Raiders <-> Townsfolk Mutual Faction Combat + Wildlife
    // In connected MP, the server authoritatively applies infected/raider/wildlife damage via onPlayerDamage
    // so disabling local playerVuln prevents double-damage & ghost hits while snapshots keep AI positions synced.
    const mpConnectedNow = this.mpClient?.getStatus() === 'connected';
    const playerVuln = !mpConnectedNow && this.playMode !== 'creative' && !this.adminGodMode && !this.adminInvisible;
    const diffDmgMult = this.difficulty === 'scavenger' ? 0.72 : this.difficulty === 'hardcore' ? 1.45 : 1.0;
    const diffDetectMult = this.adminInvisible
      ? 0.0
      : this.difficulty === 'scavenger' ? 0.75 : this.difficulty === 'hardcore' ? 1.3 : 1.0;

    const infRes = stepInfectedAI(
      this.infected,
      this.player,
      this.world,
      this.climate,
      this.soundStimuli,
      this.scentNodes,
      dt,
      playerVuln,
      diffDmgMult,
      this.raiders,
      this.npcs,
      [],
      this.wildlife,
      gearStats.totalArmor,
      diffDetectMult,
      this.isPlayerBlockingMelee(),
    );
    if (infRes.playerHit) {
      const blockedInf = Boolean(infRes.playerHit.blocked);
      if (blockedInf) {
        this.audio.playMeleeBlock(this.hotbarWheel[this.activeHotbarIndex]?.kind === 'melee');
        this.player.bio.stamina = Math.max(0, this.player.bio.stamina - 6);
        this.trauma = Math.min(1, this.trauma + 0.14);
        this.hitJoltPitch = Math.max(-0.14, Math.min(0.14, this.hitJoltPitch + 0.022));
        this.pushFeed('Blocked infected strike!');
      } else {
        this.damageFlashTimer = 0.42;
        this.trauma = Math.min(1, this.trauma + 0.54);
      }
      const hitAx = infRes.playerHit.attackerX ?? (this.player.x - Math.sin(this.player.yaw));
      const hitAz = infRes.playerHit.attackerZ ?? (this.player.z - Math.cos(this.player.yaw));
      const infBearing = computeRelativeBearingDeg(hitAx, hitAz, this.player.x, this.player.z, this.player.yaw);
      this.pushAttackIndicator(infBearing, false);
      this.recoilPitchOffset = Math.min(0.18, this.recoilPitchOffset + (blockedInf ? 0.02 : 0.05));
      this.recoilYawOffset += (Math.random() - 0.5) * (blockedInf ? 0.02 : 0.06);
      const side = Math.random() < 0.5 ? -1 : 1;
      this.hitJoltPitch = Math.max(-0.14, Math.min(0.14, this.hitJoltPitch + (blockedInf ? 0.018 : 0.052)));
      this.hitJoltYaw = Math.max(-0.14, Math.min(0.14, this.hitJoltYaw + side * (0.042 + Math.random() * 0.025) * (blockedInf ? 0.4 : 1)));
      this.hitJoltRoll = Math.max(-0.14, Math.min(0.14, this.hitJoltRoll + side * (0.058 + Math.random() * 0.02) * (blockedInf ? 0.4 : 1)));
      if (!blockedInf) {
        this.audio.playZombieStrikeImpact();
        this.audio.playInfectedTelegraph();
      }
      if (this.mountedKayakId !== null || this.mountedBikeId !== null) {
        this.mountedHitCount += 1;
        this.mountedHitDecayTimer = 5.0;
        const onKayak = this.mountedKayakId !== null;
        if (onKayak) {
          this.kayakShakeTimer = 0.55;
          this.trauma = Math.min(1, this.trauma + 0.32);
          this.hitJoltRoll += side * 0.095;
          if (this.mountedHitCount >= 3) {
            this.dismountKayak();
            this.mountedHitCount = 0;
            this.pushBanner('Zombies knocked you out of the kayak!');
          }
        } else {
          this.trauma = Math.min(1, this.trauma + 0.38);
          if (this.mountedHitCount >= 2) {
            this.dismountBicycle();
            this.mountedHitCount = 0;
            this.pushBanner('Zombies knocked you off the bicycle!');
          }
        }
      }
    }
    if (this.mountedHitDecayTimer > 0) {
      this.mountedHitDecayTimer -= dt;
      if (this.mountedHitDecayTimer <= 0) this.mountedHitCount = 0;
    }
    if (this.kayakShakeTimer > 0) this.kayakShakeTimer = Math.max(0, this.kayakShakeTimer - dt);
    if (infRes.raiderKilledId !== undefined) {
      const deadRaider = this.raiders.find((x) => x.id === infRes.raiderKilledId);
      if (deadRaider) {
        this.spawnParticles(deadRaider.x, deadRaider.y + 1.0, deadRaider.z, 10, 0x8a2420, 3.2, 0.06);
        this.pushFeed(`Infected mauled ${deadRaider.name}.`);
      }
    }
    if (infRes.npcKilledId !== undefined) {
      const deadNpc = this.npcs.find((x) => x.id === infRes.npcKilledId);
      if (deadNpc) {
        this.spawnParticles(deadNpc.x, deadNpc.y + 1.0, deadNpc.z, 10, 0x8a2420, 3.2, 0.06);
        this.pushBanner(`${deadNpc.name} was overrun by infected!`);
      }
    }
    if (infRes.wildlifeKilledId !== undefined) {
      const prey = this.wildlife.find((x) => x.id === infRes.wildlifeKilledId);
      if (prey) {
        this.spawnParticles(prey.x, prey.y + 0.6, prey.z, 8, 0x8a2420, 2.8, 0.05);
      }
    }
    if (infRes.eatingTriggered) {
      let minFeedDist = 999;
      for (const inf of this.infected) {
        if (inf.alive && inf.state === 'eat') {
          const d = Math.hypot(inf.x - this.player.x, inf.z - this.player.z);
          if (d < minFeedDist) minFeedDist = d;
        }
      }
      if (minFeedDist < 28) this.audio.playZombieFeed(minFeedDist);
    }
    if (infRes.telegraphTriggered) {
      this.audio.playInfectedTelegraph();
    }
    if (infRes.woodBreached) {
      this.audio.playImpact('wood');
      if (infRes.woodBreachedList && infRes.woodBreachedList.length > 0) {
        for (const bv of infRes.woodBreachedList) {
          this.recordVoxelDelta(bv.vx, bv.vy, bv.vz, BLOCK_IDS.AIR);
        }
      }
    }
    if (infRes.doorBeatenList && infRes.doorBeatenList.length > 0) {
      for (const db of infRes.doorBeatenList) {
        const dist = Math.hypot(db.x - this.player.x, db.z - this.player.z);
        if (dist < 48) {
          const bearing = computeRelativeBearingDeg(db.x, db.z, this.player.x, this.player.z, this.player.yaw);
          const pan = Math.sin((bearing * Math.PI) / 180);
          this.audio.playDoorBeat(db.isMetal, dist, pan, db.broken);
        }
        if (db.broken) {
          this.recordVoxelDelta(db.vx, db.vy, db.vz, BLOCK_IDS.AIR);
          this.spawnParticles(db.x, db.y, db.z, 12, db.isMetal ? 0x9aa3ad : 0x8b623c, 4.4, 0.065);
        } else {
          this.spawnParticles(db.x, db.y, db.z, 5, db.isMetal ? 0xe7c97f : 0x7b5330, 3.0, 0.045);
        }
      }
    }

    const raiderRes = stepRaidersAI(
      this.raiders,
      this.player,
      this.world,
      dt,
      playerVuln,
      gearStats.totalArmor,
      this.infected,
      this.npcs,
      diffDmgMult,
      diffDetectMult,
      [],
      this.isPlayerBlockingMelee(),
    );
    this.raiderDetection = raiderRes.maxDetectionMeter;
    this.raiderAlerted = this.raiders.some(
      (r) =>
        r.alive &&
        r.state === 'combat' &&
        (r.x - this.player.x) ** 2 + (r.z - this.player.z) ** 2 < 784,
    );
    if (raiderRes.detectionArcs.length > 0 || this.detectionArcs.length > 0) {
      this.detectionArcs = raiderRes.detectionArcs.map((a, idx) => ({
        id: idx + 1,
        bearingRad: (a.bearingDeg * Math.PI) / 180,
        intensity: a.amount,
        alerted: a.state === 'alert',
      }));
    }
    for (const ev of raiderRes.speechEvents) {
      this.audio.playRaiderChatter(ev.bearingDeg, ev.distanceM);
      this.chatterLines.push({
        id: `rch_${ev.raiderId}_${Math.round(this.simTime * 10)}`,
        speaker: ev.speaker,
        text: ev.text,
        distanceM: ev.distanceM,
        bearingDeg: ev.bearingDeg,
        alpha: 1,
        ttl: 4.2,
        maxTtl: 4.2,
      });
      if (this.chatterLines.length > 4) this.chatterLines.shift();
    }
    for (let i = this.chatterLines.length - 1; i >= 0; i--) {
      this.chatterLines[i].ttl -= dt;
      if (this.chatterLines[i].ttl <= 0) {
        this.chatterLines.splice(i, 1);
      } else {
        this.chatterLines[i].alpha = Math.min(1, this.chatterLines[i].ttl / 1.1);
      }
    }
    for (const sh of raiderRes.shots) {
      const dist = Math.hypot(sh.fromX - this.player.x, sh.fromZ - this.player.z);
      const bearingDeg = computeRelativeBearingDeg(sh.fromX, sh.fromZ, this.player.x, this.player.z, this.player.yaw);
      if (!sh.isMelee) {
        this.audio.playNpcGunshot(dist, bearingDeg, false, false, 'semi');
        this.soundStimuli.push({ x: sh.fromX, y: sh.fromY, z: sh.fromZ, db: 108, age: 0 });
        this.spawnParticles(sh.fromX, sh.fromY, sh.fromZ, 4, 0xf2b55c, 2.8, 0.05);
      }
      if (sh.hitPlayer) {
        const blockedMelee = Boolean(sh.isMelee && sh.blocked);
        if (blockedMelee) {
          this.audio.playMeleeBlock(this.hotbarWheel[this.activeHotbarIndex]?.kind === 'melee');
          this.player.bio.stamina = Math.max(0, this.player.bio.stamina - 7);
          this.trauma = Math.min(1, this.trauma + 0.14);
          this.pushFeed('Blocked raider melee strike!');
        } else {
          this.damageFlashTimer = 0.4;
          this.trauma = Math.min(1, this.trauma + (sh.isMelee ? 0.36 : 0.42));
        }
        if (!sh.isMelee) {
          this.chromaticAberrationPeak = Math.max(this.chromaticAberrationPeak, 0.46);
          this.chromaticAberrationDuration = 0.32;
          this.chromaticAberrationTimer = 0.32;
        }
        const rad = (bearingDeg * Math.PI) / 180;
        const sideHint = Math.sin(rad) >= 0 ? -1 : 1;
        this.hitJoltPitch = Math.max(-0.14, Math.min(0.14, this.hitJoltPitch + (sh.isMelee ? (blockedMelee ? 0.018 : 0.046) : 0.036)));
        this.hitJoltYaw = Math.max(-0.14, Math.min(0.14, this.hitJoltYaw + sideHint * (blockedMelee ? 0.016 : 0.038)));
        this.hitJoltRoll = Math.max(-0.14, Math.min(0.14, this.hitJoltRoll + sideHint * (sh.isMelee ? (blockedMelee ? 0.02 : 0.052) : 0.044)));
        this.pushAttackIndicator(bearingDeg, false);
      } else if (!sh.isMelee) {
        // Bullet whiz-by Doppler sound, subtle directional near-miss arrow & CA pulse when raider shots pass close!
        const nm = detectBulletNearMiss(
          sh.fromX,
          sh.fromY,
          sh.fromZ,
          sh.toX,
          sh.toY,
          sh.toZ,
          this.player.x,
          this.player.y + this.player.eyeHeight,
          this.player.z,
          3.4,
        );
        if (nm.nearMiss) {
          this.audio.playBulletWhiz(nm.closestDistM, bearingDeg);
          this.pushAttackIndicator(bearingDeg, true);
          this.chromaticAberrationPeak = Math.max(this.chromaticAberrationPeak, 0.32);
          this.chromaticAberrationDuration = 0.24;
          this.chromaticAberrationTimer = Math.max(this.chromaticAberrationTimer, 0.24);
        } else if (dist < 18) {
          const proximity = Math.max(0.12, (1 - dist / 18) * 0.24);
          this.chromaticAberrationPeak = Math.max(this.chromaticAberrationPeak, proximity);
          this.chromaticAberrationDuration = 0.18;
          this.chromaticAberrationTimer = Math.max(this.chromaticAberrationTimer, 0.18);
        }
      }
      if (sh.hitInfectedId !== undefined) {
        this.spawnBloodSplatterBurst(sh.toX, sh.toY, sh.toZ, sh.toX - sh.fromX, sh.toY - sh.fromY, sh.toZ - sh.fromZ, 8);
        this.playFleshImpact(sh.toX, sh.toY, sh.toZ, 0.9);
        if (sh.killedInfectedId !== undefined) {
          const deadInf = this.infected.find((x) => x.id === sh.killedInfectedId);
          if (deadInf) this.pushFeed(`${sh.raiderName} dropped an infected nearby.`);
        }
      }
      if (sh.killedNpcId !== undefined) {
        const deadNpc = this.npcs.find((x) => x.id === sh.killedNpcId);
        if (deadNpc) this.pushBanner(`${sh.raiderName} killed ${deadNpc.name}!`);
      }
    }
    for (let i = this.attackIndicators.length - 1; i >= 0; i--) {
      this.attackIndicators[i].ttl -= dt;
      if (this.attackIndicators[i].ttl <= 0) {
        this.attackIndicators.splice(i, 1);
      } else {
        const ind = this.attackIndicators[i];
        ind.alpha = Math.max(0, Math.min(ind.isNearMiss ? 0.65 : 0.85, (ind.ttl / ind.maxTtl) * 1.35));
      }
    }

    // Armed Frontier Townsfolk Plaza Patrol, Doors, House Visits, Ambient Chatter, Stealth Investigation & Defensive Fire
    const npcEvents: TownNpcOutEvents = { doorEvents: [], speechEvents: [], discoveredPlayerEvents: [] };
    const npcShots = stepTownNpcsCombat(
      this.npcs,
      this.infected,
      this.raiders,
      this.world,
      dt,
      this.player.x,
      this.player.z,
      npcEvents,
      this.player.yaw,
      this.player.y,
      this.player.stance,
    );
    if (npcEvents.discoveredPlayerEvents && npcEvents.discoveredPlayerEvents.length > 0) {
      for (const dev of npcEvents.discoveredPlayerEvents) {
        this.townReputation = Math.max(-100, this.townReputation - 25);
        this.factionTownRep = clampFactionRep(this.factionTownRep - 50);
        this.pushBanner(`${dev.npcName.toUpperCase()} SPOTTED YOU — TOWN HOSTILE! -25 REP`);
      }
    }
    this.evaluateLiveTownRescues();
    for (const dev of npcEvents.doorEvents) {
      this.setNpcDoorOpen(dev.vx, dev.vy, dev.vz, dev.open);
    }
    for (const sev of npcEvents.speechEvents) {
      const dist = Math.hypot(sev.x - this.player.x, sev.z - this.player.z);
      if (dist <= 22) {
        const bearingDeg = computeRelativeBearingDeg(sev.x, sev.z, this.player.x, this.player.z, this.player.yaw);
        this.chatterLines.push({
          id: `nch_${sev.npcId}_${Math.round(this.simTime * 10)}`,
          speaker: sev.speaker,
          text: sev.text,
          distanceM: dist,
          bearingDeg,
          alpha: 1,
          tone: 'npc',
          ttl: 4.8,
          maxTtl: 4.8,
        });
        if (this.chatterLines.length > 4) this.chatterLines.shift();
      }
    }
    for (const sh of npcShots) {
      const dist = Math.hypot(sh.fromX - this.player.x, sh.fromZ - this.player.z);
      const bearingDeg = computeRelativeBearingDeg(sh.fromX, sh.fromZ, this.player.x, this.player.z, this.player.yaw);
      this.audio.playNpcGunshot(dist, bearingDeg, false, false, 'semi');
      if (dist < 16) {
        const proximity = Math.max(0.10, (1 - dist / 16) * 0.22);
        this.chromaticAberrationPeak = Math.max(this.chromaticAberrationPeak, proximity);
        this.chromaticAberrationDuration = 0.16;
        this.chromaticAberrationTimer = Math.max(this.chromaticAberrationTimer, 0.16);
      }
      this.soundStimuli.push({ x: sh.fromX, y: sh.fromY, z: sh.fromZ, db: 108, age: 0 });
      this.spawnParticles(sh.fromX, sh.fromY, sh.fromZ, 4, 0xf2cb6c, 2.8, 0.05);
      if (sh.hitPlayer && this.playMode !== 'creative' && !this.adminGodMode) {
        const npcArmor = computeGearStats(this.equippedGear, this.skills.endurance.level).totalArmor;
        const blockedNpcMelee = Boolean(sh.isMelee) && this.isPlayerBlockingMelee();
        const rawDmg = Math.max(4, Math.round((sh.playerDamage ?? 11) * (1 - npcArmor * 0.6)));
        const dmg = blockedNpcMelee ? Math.max(1, Math.round(rawDmg * 0.35)) : rawDmg;
        if (blockedNpcMelee) {
          this.audio.playMeleeBlock(this.hotbarWheel[this.activeHotbarIndex]?.kind === 'melee');
          this.player.bio.stamina = Math.max(0, this.player.bio.stamina - 6);
          this.pushFeed('Blocked incoming melee strike!');
        } else {
          this.damageFlashTimer = 0.36;
          this.localHitTwitchTimer = 0.24;
        }
        applyPlayerTrauma(this.player, 'thorax', dmg, blockedNpcMelee ? 0.04 : 0.14, 0);
        this.trauma = Math.min(1, this.trauma + (blockedNpcMelee ? 0.1 : sh.isMelee ? 0.28 : 0.34));
        const rad = (bearingDeg * Math.PI) / 180;
        const sideHint = Math.sin(rad) >= 0 ? -1 : 1;
        this.hitJoltPitch = Math.max(-0.14, Math.min(0.14, this.hitJoltPitch + (blockedNpcMelee ? 0.014 : 0.032)));
        this.hitJoltYaw = Math.max(-0.14, Math.min(0.14, this.hitJoltYaw + sideHint * (blockedNpcMelee ? 0.014 : 0.032)));
        this.hitJoltRoll = Math.max(-0.14, Math.min(0.14, this.hitJoltRoll + sideHint * (blockedNpcMelee ? 0.018 : 0.038)));
        this.pushAttackIndicator(bearingDeg, false);
      }
      if (sh.hitInfectedId !== undefined || sh.hitRaiderId !== undefined) {
        this.spawnBloodSplatterBurst(sh.toX, sh.toY, sh.toZ, sh.toX - sh.fromX, sh.toY - sh.fromY, sh.toZ - sh.fromZ, 8);
        if (sh.killedInfectedId !== undefined) {
          this.pushFeed(`${sh.npcName} shot down an infected at the town perimeter.`);
        } else if (sh.killedRaiderId !== undefined) {
          this.pushFeed(`${sh.npcName} took down a raider at the town perimeter.`);
        }
      }
    }

    // Water-entry splashes & pixel swimming wake trails for ALL nearby entities (NPCs, Raiders, Infected, Wildlife)
    const checkEntitySplash = (
      key: string,
      ex: number,
      ey: number,
      ez: number,
      evy: number,
      isSwim: boolean,
      speedSq: number,
      massScale: number,
    ): void => {
      const dist2 = (ex - this.player.x) ** 2 + (ez - this.player.z) ** 2;
      if (dist2 > 2304) return; // 48m audible/visible radius
      const prev = this.entityWaterPrev.get(key) ?? false;
      this.entityWaterPrev.set(key, isSwim);
      const nextAllowed = this.entityWaterCooldown.get(key) ?? 0;
      if (isSwim && !prev) {
        if (this.simTime < nextAllowed) return;
        const wy = this.world.getWaterSurfaceY(ex, ey + 0.6, ez, 2.8, true);
        if (wy > 0) {
          this.entityWaterCooldown.set(key, this.simTime + 1.25);
          this.spawnWaterSplash(ex, wy, ez, computeWaterSplashIntensity(Math.max(1.8, Math.abs(evy)), massScale));
        }
      } else if (isSwim && speedSq > 0.35 && this.simTime >= nextAllowed) {
        const wy = this.world.getWaterSurfaceY(ex, ey + 0.6, ez, 2.8, true);
        if (wy > 0) {
          this.entityWaterCooldown.set(key, this.simTime + 0.85);
          this.spawnWaterSplash(ex, wy, ez, 0.2 * massScale, true);
          this.spawnParticles(ex, wy + 0.03, ez, 2, 0xe4f6ff, 0.8, 0.06);
        }
      }
    };
    for (const n of this.npcs) {
      if (n.alive) checkEntitySplash(`n_${n.id}`, n.x, n.y, n.z, n.vy ?? 0, Boolean(n.isSwimming), n.moveSpeed * n.moveSpeed, 0.95);
    }
    for (const r of this.raiders) {
      if (r.alive) checkEntitySplash(`r_${r.id}`, r.x, r.y, r.z, r.vy ?? 0, Boolean(r.isSwimming), r.vx * r.vx + r.vz * r.vz, 1.0);
    }
    for (const inf of this.infected) {
      if (inf.alive) checkEntitySplash(`z_${inf.id}`, inf.x, inf.y, inf.z, inf.vy ?? 0, Boolean(inf.isSwimming), inf.vx * inf.vx + inf.vz * inf.vz, 0.92);
    }
    for (const a of this.wildlife) {
      if (a.alive) {
        const mScale = a.species === 'black_bear' || a.species === 'elk' || a.species === 'cow' ? 1.25 : a.species === 'rabbit' || a.species === 'squirrel' || a.species === 'snowshoe_hare' ? 0.42 : 0.78;
        checkEntitySplash(`w_${a.id}`, a.x, a.y, a.z, a.vy ?? 0, Boolean(a.isSwimming), a.vx * a.vx + a.vz * a.vz, mScale);
      }
    }

    // Random world encounters: wandering neutral Survivor groups & occasional roaming Raider squads
    this.roamingEncounterTimer -= dt;
    if (this.roamingEncounterTimer <= 0 && !pausedByUi) {
      this.roamingEncounterTimer = 58 + Math.random() * 48;
      let activeWanderers = 0;
      for (let i = 0; i < this.npcs.length; i++) {
        const n = this.npcs[i];
        if (n.alive && n.isWanderer) activeWanderers++;
      }
      let activeRoamingRaiders = 0;
      for (let i = 0; i < this.raiders.length; i++) {
        if (this.raiders[i].alive) activeRoamingRaiders++;
      }
      // Bias spawn direction subtly into the player's forward hemisphere so wild survivors are actually encountered
      const baseFwdYaw = Math.atan2(-Math.cos(this.player.yaw), -Math.sin(this.player.yaw));
      const ang = baseFwdYaw + (Math.random() - 0.5) * 1.9;
      const dist = 38 + Math.random() * 22;
      const sx = this.player.x + Math.cos(ang) * dist;
      const sz = this.player.z + Math.sin(ang) * dist;
      if (Math.random() < 0.72 && activeWanderers < 9) {
        const count = Math.random() < 0.45 ? 2 + (Math.random() < 0.3 ? 1 : 0) : 1;
        const grp = spawnWanderingSurvivorGroup(this.world, sx, sz, count);
        this.npcs.push(...grp);
      } else if (activeRoamingRaiders < 10) {
        const rDist = 56 + Math.random() * 26;
        const rx = this.player.x + Math.cos(ang) * rDist;
        const rz = this.player.z + Math.sin(ang) * rDist;
        const squad = spawnRaiderSquadAt(this.world, rx, rz, Math.random() < 0.35 ? 2 : 1, 1.0, undefined, this.playerHasFirearm());
        this.raiders.push(...squad);
      }
    }

    const isNight = this.climate.timeOfDayHours < 5.5 || this.climate.timeOfDayHours >= 19.5 || this.climate.preset === 'night' || this.climate.preset === 'full_moon';
    const wildRes = stepWildlifeAndBirds(
      this.wildlife,
      this.birds,
      this.world,
      this.player,
      this.infected,
      dt,
      isNight,
      moonPhase.isFullMoon,
      playerVuln,
      gearStats.totalArmor,
      diffDmgMult,
      gearStats.predatorWardMult,
      diffDetectMult,
    );
    if (wildRes.wolfHowlDistM !== undefined) {
      this.audio.playWolfHowl(wildRes.wolfHowlDistM);
    }
    if (wildRes.wolfTelegraph) {
      this.audio.playWolfGrowlLunge();
      this.pushBanner(`⚠ ${wildRes.wolfTelegraph.label} lunging!`);
    }
    if (wildRes.predatorHit) {
      this.damageFlashTimer = 0.44;
      this.trauma = Math.min(1, this.trauma + 0.58);
      const hitAx = wildRes.predatorHit.attackerX ?? (this.player.x - Math.sin(this.player.yaw));
      const hitAz = wildRes.predatorHit.attackerZ ?? (this.player.z - Math.cos(this.player.yaw));
      const wildBearing = computeRelativeBearingDeg(hitAx, hitAz, this.player.x, this.player.z, this.player.yaw);
      this.pushAttackIndicator(wildBearing, false);
      this.recoilPitchOffset = Math.min(0.18, this.recoilPitchOffset + 0.058);
      this.recoilYawOffset += (Math.random() - 0.5) * 0.072;
      const side = Math.random() < 0.5 ? -1 : 1;
      this.hitJoltPitch = Math.max(-0.14, Math.min(0.14, this.hitJoltPitch + 0.058));
      this.hitJoltYaw = Math.max(-0.14, Math.min(0.14, this.hitJoltYaw + side * (0.048 + Math.random() * 0.024)));
      this.hitJoltRoll = Math.max(-0.14, Math.min(0.14, this.hitJoltRoll + side * (0.068 + Math.random() * 0.022)));
      this.audio.playWolfBite();
      this.pushFeed(`⚠ ${wildRes.predatorHit.label} bit your ${wildRes.predatorHit.zone} (-${wildRes.predatorHit.damage} HP)!`);
    }
    if (wildRes.pattyDropped) {
      const { vx: pvx, vy: gvy, vz: pvz, sproutedMushroom } = wildRes.pattyDropped;
      if (this.world.getBlock(pvx, gvy, pvz) === BLOCK_IDS.AIR) {
        this.world.setBlock(
          pvx,
          gvy,
          pvz,
          sproutedMushroom ? BLOCK_IDS.PSILOCYBIN_MUSHROOM : BLOCK_IDS.COW_PATTY,
          true,
        );
      }
    }

    // Keep interacted bench sticky while standing within 3.8m; otherwise detect closest bench/campfire
    if (this.interactedBench) {
      const bvx = Math.floor(this.interactedBench.x / VOXEL_SIZE);
      const bvy = Math.floor(this.interactedBench.y / VOXEL_SIZE);
      const bvz = Math.floor(this.interactedBench.z / VOXEL_SIZE);
      const btr = getBlockTrait(this.world.getBlock(bvx, bvy, bvz));
      const bDist = Math.hypot(
        this.interactedBench.x - this.player.x,
        this.interactedBench.y - (this.player.y + 0.9),
        this.interactedBench.z - this.player.z,
      );
      if (bDist <= 3.8 && btr?.workstationKind === this.interactedBench.kind) {
        this.nearBench = this.interactedBench.kind;
      } else {
        this.interactedBench = null;
        this.nearBench = this.detectNearbyWorkbench();
      }
    } else {
      this.workbenchCheckAccum += dt;
      const wbMoved =
        !Number.isFinite(this.lastWorkbenchCheckX) ||
        (this.player.x - this.lastWorkbenchCheckX) ** 2 +
          (this.player.y - this.lastWorkbenchCheckY) ** 2 +
          (this.player.z - this.lastWorkbenchCheckZ) ** 2 >= 0.75 * 0.75;
      if (this.workbenchCheckAccum >= 0.45 || wbMoved) {
        this.workbenchCheckAccum = 0;
        this.lastWorkbenchCheckX = this.player.x;
        this.lastWorkbenchCheckY = this.player.y;
        this.lastWorkbenchCheckZ = this.player.z;
        this.nearBench = this.detectNearbyWorkbench();
      }
    }

    // Update Discovery & Map Fog of War ONLY during active gameplay (never in title/menu/staging!)
    if (this.mode === 'playing' && !this.mpStagingActive) {
      this.discoveryCheckAccum += dt;
      const ddx = this.player.x - this.lastDiscoveryX;
      const ddz = this.player.z - this.lastDiscoveryZ;
      const discMoved =
        !Number.isFinite(this.lastDiscoveryX) ||
        ddx * ddx + ddz * ddz >= 16.0;
      if (this.discoveryCheckAccum >= 0.5 || discMoved) {
        this.discoveryCheckAccum = 0;
        this.lastDiscoveryX = this.player.x;
        this.lastDiscoveryZ = this.player.z;
        this.updateDiscoveryAroundPlayer(false);
      }
    }

    // Crosshair-only interact prompt updated once per rendered frame outside fixed-timestep loop

    // Step Falling Structural Debris
    if (this.detachedBodies.length > 0) {
      stepDetachedBodies(this.world, this.detachedBodies, dt);
      for (const b of this.detachedBodies) {
        const grp = this.debrisMeshes.get(b.id);
        if (grp) {
          grp.position.set(b.cx, b.cy, b.cz);
          grp.rotation.set(b.rotX, b.rotY, b.rotZ);
        }
      }
    }

    // Periodic NPC, raider & infected footprints on natural terrain
    this.npcFootprintAccum += dt;
    if (this.npcFootprintAccum >= 0.42) {
      this.npcFootprintAccum = 0;
      const emitEntityFootprint = (ex: number, ey: number, ez: number, eyaw: number) => {
        const fdx = ex - this.player.x;
        const fdz = ez - this.player.z;
        if (fdx * fdx + fdz * fdz > 784) return;
        const under = this.world.getSurfaceBlockUnder(ex, ey, ez);
        if (!blockLeavesFootprint(under)) return;
        this.decalManager.spawnFootprint(
          ex,
          ey,
          ez,
          eyaw,
          under === BLOCK_IDS.SNOW_DRIFT || under === BLOCK_IDS.PACKED_SNOW
            ? 'snow'
            : under === BLOCK_IDS.WET_BENTONITE_CLAY || under === BLOCK_IDS.RIVER_SILT
              ? 'mud'
              : 'soil',
        );
      };
      for (const r of this.raiders) {
        if (r.alive && r.vx * r.vx + r.vz * r.vz > 0.1225) emitEntityFootprint(r.x, r.y, r.z, r.yaw);
      }
      for (const inf of this.infected) {
        if (inf.alive && inf.vx * inf.vx + inf.vz * inf.vz > 0.1225) emitEntityFootprint(inf.x, inf.y, inf.z, inf.yaw);
      }
    }

    // Sync Dynamic Entity & Animated Prop Renderers (strictly once per rendered frame!)
    const isCalmWeather = this.climate.rainIntensity < 0.25 && this.climate.snowIntensity < 0.25;
    if (isFinalSubstep) {
      const groundSample = (wx: number, wz: number) => this.world.getGroundHeightAt(wx, wz);
      this.infectedRenderer.sync(this.infected, undefined, this.player.x, this.player.z, groundSample);
      this.wildlifeRenderer.sync(this.wildlife, this.birds, undefined, this.player.x, this.player.z, groundSample);
      this.raiderRenderer.sync(this.raiders, this.player.x, this.player.z, groundSample);
      this.npcRenderer.sync(this.npcs, this.quests, this.player.x, this.player.z, this.simTime, groundSample);
      this.doorRenderer.syncAndAnimate(this.world, this.player.x, this.player.z, visualDt);
      this.doorScanAccum = 0;
      this.workbenchScanAccum += visualDt;
      if (this.workbenchScanAccum >= 0.9) {
        this.workbenchScanAccum = 0;
        this.scanNearbyWorkbenchesAndLights();
      }
      this.workbenchRenderer.update(this.simTime);
      const hideHandlebarId =
        this.mountedBikeId !== null && this.mountedVehicleSeat === 0 && this.cameraMode === 'first'
          ? this.mountedBikeId
          : null;
      this.bicycleRenderer.sync(this.bicycles, hideHandlebarId);
      this.tumbleweedRenderer.update(this.world, this.player.x, this.player.z, visualDt, 0.8 + this.climate.windSpeedMs * 0.12);
      this.syncCampfireMeshes(false, visualDt);
      this.updateDistantLodRings(false);
      this.decalManager.update(visualDt);
      this.propsRenderer.update(
        visualDt,
        this.simTime,
        this.player.x,
        this.player.y,
        this.player.z,
        isNight,
        isCalmWeather,
        (wx, wz) => this.world.getGroundHeightAt(wx, wz),
        this.climate.windX,
        this.climate.windZ,
      );
    }

    // Low-stamina out-of-breath panting audio (cold-weather breath puff particles removed to avoid obstructing view)
    const staminaFrac = this.player.bio.stamina / 100;
    if (this.playMode !== 'creative' && staminaFrac < 0.26) {
      this.breathExhaleAccum -= dt;
      if (this.breathExhaleAccum <= 0) {
        const exert = Math.min(1, (0.26 - staminaFrac) / 0.26);
        this.breathExhaleAccum = 1.05 - exert * 0.42;
        if (exert > 0.05) {
          this.audio.playBreathExhale(exert);
        }
      }
    }

    // Particles, Falling Needles & Precipitation (once per rendered frame!)
    if (isFinalSubstep) {
      this.stepParticles(visualDt);
      this.stepFallingLeaves(visualDt);
      this.stepPrecipitation(visualDt);
      this.stepAmbientBiomeParticles(visualDt);
    }

    // Camera Placement, Effective Attachment Scope FOV Zoom & Viewmodel Rig
    const activeSlotMode = this.hotbarWheel[this.activeHotbarIndex];
    const isMountedVehicle = this.mountedBikeId !== null || this.mountedKayakId !== null;
    if (isMountedVehicle && this.mouseRightDown) this.mouseRightDown = false;
    const isAimingNow = this.mouseRightDown && activeSlotMode?.kind === 'weapon' && !pausedByUi && !isMountedVehicle;
    const effCamStats = activeWpn ? this.getEffectiveFirearmStats(activeWpn.code) : null;
    const scopeVisual = effCamStats?.scopeVisual ?? 'none';
    const opticRenderMode = this.settings.scopeRenderMode ?? 'pip';
    this.viewmodel.setOpticRenderMode(opticRenderMode);
    this.lastScopeVisual = isAimingNow ? scopeVisual : 'none';
    const isPipOpticActive =
      opticRenderMode === 'pip' && isAimingNow && isPipScopeVisual(scopeVisual) && this.cameraMode === 'first';
    const meleeChargeAlphaNow = this.isChargingMelee ? computeMeleeChargeAlpha(this.meleeChargeTime) : 0;
    const bowDrawAlphaNow = this.isDrawingBow ? Math.min(1, this.bowDrawTime / 0.65) : 0;
    const targetFov = this.binocularsActive && !pausedByUi
      ? Math.max(58, this.settings.fov - 4)
      : isAimingNow
        ? isPipOpticActive
          ? PIP_SCOPE_SPECS[scopeVisual].outerAdsFovDeg
          : effCamStats?.adsFov ?? 54
        : this.player.psilocybinTimer > 0 || (this.player.jointTimer ?? 0) > 0
          ? this.settings.fov + 5 + ((this.player.jointTimer ?? 0) > 0 ? Math.sin(this.simTime * 1.4) * 2.2 : 0) + this.jumpLandFovPulse
          : this.settings.fov + meleeChargeAlphaNow * 6.5 - bowDrawAlphaNow * 5.0 + this.jumpLandFovPulse;
    const fovLerpRate = this.binocularsActive || isAimingNow ? 14 * (effCamStats?.adsSpeedMult ?? 1) : 14;
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * fovLerpRate);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Camera world transform with trauma shake, camera-right bobbing & seated couch/kayak eye height
    const seatDrop = this.seatedOnCouch ? 0.56 : this.mountedKayakId !== null ? 0.18 : 0;
    const eyeY = this.player.y + this.player.eyeHeight + this.player.visualStepOffset - seatDrop;
    // Valve-style snappy recoil spring recovery (CS/HL2 responsive return!)
    this.recoilPitchOffset *= Math.exp(-11.5 * dt);
    this.recoilYawOffset *= Math.exp(-12.5 * dt);
    if (Math.abs(this.recoilPitchOffset) < 0.0002) this.recoilPitchOffset = 0;
    if (Math.abs(this.recoilYawOffset) < 0.0002) this.recoilYawOffset = 0;

    // Step falling physics on dropped blocks/items (once per rendered frame)
    if (isFinalSubstep) {
      let lootMoved = false;
      for (let li = 0; li < this.worldLoot.length; li++) {
        const l = this.worldLoot[li];
        if (l.pickedUp || l.vy === undefined) continue;
        const gY = l.groundY ?? this.world.getGroundHeightAt(l.x, l.z);
        if (l.y > gY + 0.02 || Math.abs(l.vy) > 0.05) {
          l.vy -= 14.5 * visualDt;
          l.y += l.vy * visualDt;
          l.x += (l.vx ?? 0) * visualDt;
          l.z += (l.vz ?? 0) * visualDt;
          lootMoved = true;
          if (l.y <= gY + 0.02) {
            l.y = gY + 0.02;
            l.vy = Math.abs(l.vy) > 1.1 ? -l.vy * 0.28 : 0;
            l.vx = (l.vx ?? 0) * 0.4;
            l.vz = (l.vz ?? 0) * 0.4;
            if (Math.abs(l.vy) < 0.05) l.vy = undefined;
          }
        }
      }
      if (lootMoved) {
        this.lootRenderer?.sync(this.worldLoot, this.player.x, this.player.z, this.simTime, this.settings.showGroundItemRings !== false);
      }
      // Auto-pickup grounded stackable items when player already holds a matching stack with room
      if (this.player.bio.alive) {
        for (let li = 0; li < this.worldLoot.length; li++) {
          const l = this.worldLoot[li];
          if (l.pickedUp || l.vy !== undefined) continue;
          const dx = l.x - this.player.x;
          const dz = l.z - this.player.z;
          if (dx * dx + dz * dz > 2.15 * 2.15 || Math.abs(l.y - this.player.y) > 1.9) continue;
          const incoming = {
            blockId: l.blockId,
            expansionItemId: l.expansionItemId,
            ammoKey: l.kind === 'ammo' ? l.ammoKey : undefined,
            code:
              l.kind === 'bandage'
                ? 'med_bandage'
                : l.kind === 'ration'
                  ? 'med_ration'
                  : l.kind === 'drink'
                    ? (l.subKind === 'murky_water' ? 'med_murky_water' : 'med_water_bottle')
                    : undefined,
          };
          if (findStackableTopUpSlotIndex(this.inventory.slots, incoming) >= 0) {
            this.collectWorldLootItem(l);
            break;
          }
        }
      }
      // Gently animate waving planted Territory Flags
      if (this.plantedFlags.length > 0) {
        for (let fi = 0; fi < this.plantedFlags.length; fi++) {
          const pf = this.plantedFlags[fi];
          pf.clothMesh.rotation.y = Math.sin(this.simTime * 3.1 + fi * 1.4) * 0.14;
        }
      }
    }

    if (isFinalSubstep) {
      // Step fading 3D bullet tracer streaks in one batched LineSegments buffer
      if (this.tracerSegments) {
        let tracerDirty = false;
        let colorDirty = false;
        for (let ti = 0; ti < 24; ti++) {
          const tr = this.tracerSlots[ti];
          if (!tr.active) continue;
          tr.ttl -= visualDt;
          const base = ti * 6;
          if (tr.ttl <= 0) {
            tr.active = false;
            this.tracerPositions[base + 0] = 0;
            this.tracerPositions[base + 1] = 0;
            this.tracerPositions[base + 2] = 0;
            this.tracerPositions[base + 3] = 0;
            this.tracerPositions[base + 4] = 0;
            this.tracerPositions[base + 5] = 0;
            tracerDirty = true;
          } else {
            const fade = Math.max(0, tr.ttl / tr.maxTtl);
            this.tracerColors[base + 0] = tr.r * fade;
            this.tracerColors[base + 1] = tr.g * fade;
            this.tracerColors[base + 2] = tr.b * fade;
            this.tracerColors[base + 3] = tr.r * fade;
            this.tracerColors[base + 4] = tr.g * fade;
            this.tracerColors[base + 5] = tr.b * fade;
            colorDirty = true;
          }
        }
        if (tracerDirty) (this.tracerSegments.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        if (colorDirty) (this.tracerSegments.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
      }

      // Step tumbling zombie gore gibs (shared geometry cache, skips height query once settled!)
      for (let gi = this.activeGoreGibs.length - 1; gi >= 0; gi--) {
        const g = this.activeGoreGibs[gi];
        g.ttl -= visualDt;
        if (g.ttl <= 0) {
          g.mesh.visible = false;
          g.settled = false;
          this.scene.remove(g.mesh);
          if (this.goreGibPool[g.kind].length < 18) this.goreGibPool[g.kind].push(g.mesh);
          const last = this.activeGoreGibs.length - 1;
          if (gi !== last) this.activeGoreGibs[gi] = this.activeGoreGibs[last];
          this.activeGoreGibs.pop();
        } else if (!g.settled) {
          const gY = this.world.getGroundHeightAt(g.mesh.position.x, g.mesh.position.z) + 0.08;
          if (g.mesh.position.y > gY || Math.abs(g.vy) > 0.08) {
            g.vy -= 16.0 * visualDt;
            g.mesh.position.x += g.vx * visualDt;
            g.mesh.position.y += g.vy * visualDt;
            g.mesh.position.z += g.vz * visualDt;
            g.mesh.rotation.x += g.rx * visualDt;
            g.mesh.rotation.y += g.ry * visualDt;
            if (g.mesh.position.y <= gY) {
              g.mesh.position.y = gY;
              g.vy = Math.abs(g.vy) > 1.2 ? -g.vy * 0.34 : 0;
              g.vx *= 0.55;
              g.vz *= 0.55;
              g.rx *= 0.4;
              g.ry *= 0.4;
              if (Math.abs(g.vy) <= 0.08 && Math.abs(g.vx) < 0.12 && Math.abs(g.vz) < 0.12) {
                g.settled = true;
              }
            }
          } else {
            g.settled = true;
          }
        }
      }
    }

    // Step dynamic airdrops, distress caches, signal smoke, beacon strobes, flare hiss & raider squads
    if (this.mode === 'playing' && !pausedByUi) {
      this.worldEventTimer -= dt;
      if (this.worldEventTimer <= 0 && this.playMode !== 'creative') {
        this.worldEventTimer = 175 + Math.random() * 95;
        const r = Math.random();
        this.triggerWorldEvent(r < 0.48 ? 'airdrop' : r < 0.82 ? 'distress_cache' : 'raider_ambush');
      }
      const evRes = stepAirdrops(this.airdrops, this.pdaEventPings, dt);
      for (const sm of evRes.smokeSpawns) {
        this.spawnParticles(sm.x, sm.y, sm.z, 2, 0xd44d38, 1.5, 0.24);
      }
      const blink = Math.sin(this.simTime * 7.5) > 0.2;
      for (const d of this.airdrops) {
        const entry = this.airdropMeshes.get(d.id);
        if (entry) {
          entry.grp.position.set(d.x, d.y, d.z);
          entry.chuteGrp.visible = !d.landed;
          entry.beaconMat.emissiveIntensity = blink && !d.looted ? 0.92 : 0.16;
        }
      }
      for (const bp of evRes.beaconPulses) {
        if (this.player) {
          const dist = Math.hypot(bp.x - this.player.x, bp.z - this.player.z);
          if (dist < 32) this.audio.playFlareHiss(dist);
        }
      }
      for (const landed of evRes.justLanded) {
        if (this.player) {
          const dist = Math.hypot(landed.x - this.player.x, landed.z - this.player.z);
          this.audio.playAirdropThud(dist);
          if (dist < 36) this.trauma = Math.min(1, this.trauma + Math.max(0.08, (1 - dist / 36) * 0.42));
        }
        const dropWaterY = this.world.getWaterSurfaceY(landed.x, landed.y + 0.6, landed.z, 2.6, true);
        if (dropWaterY > 0 && Math.abs(dropWaterY - landed.y) <= 0.85) {
          this.spawnWaterSplash(landed.x, dropWaterY, landed.z, 1.0);
        } else {
          this.spawnParticles(landed.x, landed.y + 0.15, landed.z, 18, 0x9c8b73, 4.2, 0.22);
        }
        this.pushFeed(`[PDA] Supply Airdrop touched down at (${Math.round(landed.x)}E, ${Math.round(landed.z)}S)!`);
        if (!landed.raidersDispatched) {
          landed.raidersDispatched = true;
          const rAng = Math.random() * Math.PI * 2;
          const rx = landed.x + Math.cos(rAng) * 38;
          const rz = landed.z + Math.sin(rAng) * 38;
          const squad = spawnRaiderSquadAt(this.world, rx, rz, 3, 1.0, { x: landed.x, z: landed.z, kind: 'airdrop' }, this.playerHasFirearm());
          this.raiders.push(...squad);
          this.pdaEventPings.push(createAirdropRaidersPing(rx, rz, 'Raiders Chasing Airdrop'));
          this.audio.playPdaPing();
          this.pushBanner('PDA PING: Raiders Moving On Airdrop!');
        }
      }

      const cacheRes = stepDistressCaches(this.distressCaches, dt);
      for (const sm of cacheRes.smokeSpawns) {
        this.spawnParticles(sm.x, sm.y, sm.z, 2, 0xe09638, 1.15, 0.2);
      }
      const cBlink = Math.sin(this.simTime * 5.2) > 0.35;
      for (const c of this.distressCaches) {
        const entry = this.distressCacheMeshes.get(c.id);
        if (entry) {
          entry.beaconMat.emissiveIntensity = cBlink && !c.looted ? 0.84 : 0.14;
        }
      }
      for (const bp of cacheRes.beepPulses) {
        if (this.player) {
          const dist = Math.hypot(bp.x - this.player.x, bp.z - this.player.z);
          if (dist < 42) this.audio.playPlaneEltBeep(dist);
          if (dist < 24) this.audio.playFlareHiss(dist);
        }
      }
    }

    for (const k of this.kayaks) {
      if (!k.mounted) stepKayak(k, null, 0, 0, this.world, this.simTime, dt);
    }

    const shakeMag = this.trauma * this.trauma * 0.065;
    const shakePitch = shakeMag * Math.sin(this.simTime * 47);
    const shakeYaw = shakeMag * Math.cos(this.simTime * 53);
    const shakeRoll = shakeMag * 0.72 * Math.sin(this.simTime * 41 + 1.1);
    this.trauma = Math.max(0, this.trauma - dt * 1.9);

    // Smooth decay for AI damage directional jolt impulse
    const joltDecay = Math.exp(-dt * 11.5);
    this.hitJoltPitch *= joltDecay;
    this.hitJoltYaw *= joltDecay;
    this.hitJoltRoll *= joltDecay;

    // Sweet-spot melee swing camera follow-through (subtle windup -> decisive sweep -> eased settle)
    let swingCamPitch = 0;
    let swingCamYaw = 0;
    let swingCamRoll = 0;
    if (this.swingCamTimer > 0) {
      this.swingCamTimer = Math.max(0, this.swingCamTimer - dt);
      const t = 1 - this.swingCamTimer / Math.max(0.01, this.swingCamDuration);
      const w = this.swingCamHeavy ? 1.45 : 1.0;
      const d = this.swingCamDir;
      if (t < 0.22) {
        const u = t / 0.22;
        const e = u * u * (3 - 2 * u);
        swingCamPitch = 0.018 * w * e;
        swingCamYaw = -0.022 * w * d * e;
        swingCamRoll = -0.016 * w * d * e;
      } else if (t < 0.50) {
        const u = (t - 0.22) / 0.28;
        const inv = 1 - u;
        const e = 1 - inv * inv * inv;
        swingCamPitch = (0.018 - 0.056 * e) * w;
        swingCamYaw = (-0.022 + 0.068 * e) * w * d;
        swingCamRoll = (-0.016 + 0.048 * e) * w * d;
      } else {
        const u = (t - 0.50) / 0.50;
        const inv = 1 - u;
        const e = inv * inv;
        swingCamPitch = -0.038 * w * e;
        swingCamYaw = 0.046 * w * d * e;
        swingCamRoll = 0.032 * w * d * e;
      }
    }

    if (isFinalSubstep) {
      const sleepPitch = this.sleepTimer > 0 ? Math.sin(this.sleepFadeAlpha * Math.PI * 0.5) * 0.55 : 0;
      const sleepDrop = this.sleepFadeAlpha * 0.42;
      // Transform bobOffsetX along camera-right vector instead of world X!
      const camRightX = Math.cos(this.player.yaw);
      const camRightZ = -Math.sin(this.player.yaw);
      // Heavier, physical vertical foot-strike + lateral weight shift + roll camera bob when sprinting
      const planarSpeed = Math.hypot(this.player.vx, this.player.vz);
      const runBobStrength =
        this.player.grounded && this.player.isSprinting && !this.player.isSliding && planarSpeed > 2.5
          ? Math.min(1, (planarSpeed - 2.5) / 3.8)
          : 0;
      if (runBobStrength > 0.01) {
        this.runFootBobPhase += visualDt * (10.6 + Math.min(3.6, planarSpeed * 0.45));
      }
      const sWave = Math.sin(this.runFootBobPhase);
      const runFootBobY =
        runBobStrength > 0.01
          ? (Math.abs(sWave) * 0.076 - 0.036 - Math.pow(Math.max(0, -Math.cos(this.runFootBobPhase * 2)), 2.6) * 0.032) *
            runBobStrength
          : 0;
      const runFootBobX = runBobStrength > 0.01 ? sWave * 0.034 * runBobStrength : 0;
      const runFootBobRoll = runBobStrength > 0.01 ? sWave * 0.022 * runBobStrength : 0;
      const combinedBobY = this.player.bobOffsetY + runFootBobY + this.jumpBobY;

      // Sync camera transform (First-Person OR 3rd-Person Over-the-Shoulder OR Free Orbit Cam)
      const slideAlpha = this.player.slideAlpha ?? 0;
      const movePitchBias = computeJumpLandSlidePitch(
        this.jumpBobVel,
        this.landingDip,
        slideAlpha,
        this.simTime * 19,
      );
      const slideShakeRoll = slideAlpha > 0.02 ? Math.sin(this.simTime * 27.3) * 0.011 * slideAlpha : 0;
      // Unified cheek-weld breathing sway: in 1P ADS, main camera glides 1:1 with the sight picture
      // so irons, holos, red dots, PiP scopes, and bullets all stay naturally locked together!
      const scopeFollow =
        this.cameraMode === 'first' && this.viewmodel.getAdsAlpha() > 0.01
          ? this.viewmodel.getAdsAlpha()
          : 0;
      const lookPitch = Math.max(
        -1.52,
        Math.min(
          1.52,
          this.player.pitch +
            this.recoilPitchOffset +
            this.scopeSwayPitchRad * scopeFollow +
            shakePitch +
            this.hitJoltPitch +
            swingCamPitch +
            movePitchBias -
            sleepPitch,
        ),
      );
      const lookYaw =
        this.player.yaw +
        this.recoilYawOffset +
        this.scopeSwayYawRad * scopeFollow +
        shakeYaw +
        this.hitJoltYaw +
        swingCamYaw;
      const lookRoll =
        this.player.bobRoll +
        runFootBobRoll -
        this.player.lean * 0.08 +
        activeBikeRoll +
        shakeRoll +
        this.hitJoltRoll +
        swingCamRoll +
        slideShakeRoll -
        slideAlpha * 0.045;

      const eyeOriginX = this.player.x + this.player.leanOffsetX;
      const eyeOriginY = eyeY + combinedBobY - sleepDrop;
      const eyeOriginZ = this.player.z + this.player.leanOffsetZ;

      this.thirdCrosshairOffX = 0;
      this.thirdCrosshairOffY = 0;

      if (this.mpStagingActive) {
        this.mpStagingOrbitAngle += visualDt * 0.14;
        const r = 34;
        const ax = this.mpStagingAnchor.x;
        const ay = this.mpStagingAnchor.y;
        const az = this.mpStagingAnchor.z;
        this.camera.position.set(
          ax + Math.sin(this.mpStagingOrbitAngle) * r,
          ay + 24 + Math.sin(this.mpStagingOrbitAngle * 0.5) * 3,
          az + Math.cos(this.mpStagingOrbitAngle) * r,
        );
        this.camera.lookAt(ax, ay + 2.5, az);
      } else if (this.cameraMode === 'free') {
        if (!this.freeCamInitialized) {
          this.freeCamYaw = this.player.yaw;
          this.freeCamPitch = Math.max(-0.85, Math.min(0.85, this.player.pitch));
          this.freeCamPos.set(eyeOriginX, eyeOriginY + 0.65, eyeOriginZ);
          this.freeCamInitialized = true;
        }
        this.camera.position.copy(this.freeCamPos);
        _euler.set(this.freeCamPitch, this.freeCamYaw, 0, 'YXZ');
        this.camera.quaternion.setFromEuler(_euler);
      } else if (this.cameraMode === 'third') {
        const orbitYaw = lookYaw;
        const orbitPitch = -lookPitch;
        const distBack = isAimingNow ? 1.78 : 2.85;
        const rightShift = isAimingNow ? 0.72 : 0.80;
        const upShift = 0.28;

        const rX = Math.cos(orbitYaw);
        const rZ = -Math.sin(orbitYaw);
        const bX = Math.sin(orbitYaw) * Math.cos(orbitPitch);
        const bY = Math.sin(orbitPitch);
        const bZ = Math.cos(orbitYaw) * Math.cos(orbitPitch);

        const targetCamX = eyeOriginX + rX * rightShift + bX * distBack;
        const targetCamY = eyeOriginY + upShift + bY * distBack;
        const targetCamZ = eyeOriginZ + rZ * rightShift + bZ * distBack;

        // Pull camera forward in front of ANY solid block INCLUDING tree leaves (includeFoliage = true)
        // with asymmetric exponential smoothing & deadband to eliminate vibration/jitter
        const dcx = targetCamX - eyeOriginX;
        const dcy = targetCamY - eyeOriginY;
        const dcz = targetCamZ - eyeOriginZ;
        const dcLen = Math.hypot(dcx, dcy, dcz) || 1;
        const camDirX = dcx / dcLen;
        const camDirY = dcy / dcLen;
        const camDirZ = dcz / dcLen;
        const camWall = this.world.raycast(eyeOriginX, eyeOriginY, eyeOriginZ, camDirX, camDirY, camDirZ, dcLen + 0.16, true, false);
        const clampedDist = computeCameraClampTarget(Boolean(camWall), camWall ? camWall.distanceM : dcLen, dcLen, 0.28, 0.56);
        this.thirdCamDistSmoothed = smoothCameraDistance(this.thirdCamDistSmoothed, clampedDist, visualDt, Boolean(camWall));
        const safeT = Math.min(1.0, Math.max(0.20, this.thirdCamDistSmoothed / dcLen));

        this.camera.position.set(
          eyeOriginX + dcx * safeT,
          eyeOriginY + dcy * safeT,
          eyeOriginZ + dcz * safeT,
        );

        _euler.set(lookPitch, lookYaw, lookRoll * 0.55, 'YXZ');
        this.camera.quaternion.setFromEuler(_euler);
        // Keep crosshair dead-center in 3P; bullets & arrows now converge directly onto the camera center ray!
        this.thirdCrosshairOffX = 0;
        this.thirdCrosshairOffY = 0;
      } else {
        const totalCamBobX = this.player.bobOffsetX + runFootBobX;
        this.camera.position.set(
          eyeOriginX + camRightX * totalCamBobX,
          eyeOriginY,
          eyeOriginZ + camRightZ * totalCamBobX,
        );
        _euler.set(lookPitch, lookYaw, lookRoll, 'YXZ');
        this.camera.quaternion.setFromEuler(_euler);
      }

      // Measure muzzle wall distance for viewmodel cover tuck + laser/rangefinder raycast
      _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
      const fwdCam = _fwd;
      const wallHit = this.world.raycast(eyeOriginX, eyeOriginY, eyeOriginZ, fwdCam.x, fwdCam.y, fwdCam.z, 1.5, false, false);
      this.lastWallDist = wallHit ? wallHit.distanceM : 5;

      let laserDistM = 28;
      if (effCamStats?.laserColor || effCamStats?.hasRangefinder || this.binocularsActive) {
        this.rangefinderAccum += visualDt;
        if (this.rangefinderAccum >= 0.08) {
          this.rangefinderAccum = 0;
          const maxRf = this.binocularsActive ? 320 : 220;
          const longHit = this.world.raycast(eyeOriginX, eyeOriginY, eyeOriginZ, fwdCam.x, fwdCam.y, fwdCam.z, maxRf, false, false);
          this.rangefinderDistM = longHit ? Math.round(longHit.distanceM * 10) / 10 : null;
        }
        if (this.rangefinderDistM !== null) laserDistM = Math.min(48, Math.max(0.4, this.rangefinderDistM));
      } else {
        this.rangefinderDistM = null;
      }

      // Deep, visibly moving flowing water surface waves & ripples!
      this.wytexGpu.updateWater(visualDt, this.climate.windX, this.climate.windZ);
      this.wytexGpu.waterMaterial.opacity = 0.87 + Math.sin(this.simTime * 1.9) * 0.025;
      this.kayakRenderer.sync(this.kayaks, this.mountedKayakId, this.kayakShakeTimer);

      const moveSpeedMs = Math.hypot(this.player.vx, this.player.vz);
      const armTremor = getArmAimPenaltyFactor(this.player);
      const activeBaseCat = activeWpn ? getCatalogItemByCode(activeWpn.code)?.firearm : null;
      const effSwayRatio = effCamStats && activeBaseCat ? effCamStats.baseSway / Math.max(0.0001, activeBaseCat.baseSway) : 1;
      this.activeSwayFactor = effSwayRatio * (this.player.stance !== 'stand' ? effCamStats?.crouchSwayMult ?? 0.72 : 1) * armTremor;
      const isZoomedOptic =
        scopeVisual === 'prism_2x' ||
        scopeVisual === 'acog_4x' ||
        scopeVisual === 'hunting_6x' ||
        scopeVisual === 'sniper_8x' ||
        scopeVisual === 'nv_ranger' ||
        scopeVisual === 'thermal_ir';
      const breathHeld = Boolean(this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && this.player.bio.stamina > 12;
      const sw = this.scopeSwayCtrl.update({
        dt: visualDt,
        isAiming: isAimingNow && scopeVisual !== 'none',
        weaponKey: activeWpn ? `${activeWpn.code}:${scopeVisual}` : '',
        isZoomedOptic,
        swayFactor: this.activeSwayFactor,
        breathHeld,
        cameraFovDeg: this.camera.fov,
        isCrouched: this.player.stance !== 'stand',
        viewportHeightPx: this.renderer.domElement.clientHeight,
      });
      this.scopeSwayX = sw.pxX;
      this.scopeSwayY = sw.pxY;
      this.scopeSwayYawRad = sw.yawOffsetRad;
      this.scopeSwayPitchRad = sw.pitchOffsetRad;
      const usePipForScope =
        opticRenderMode === 'pip' &&
        Boolean(this.pipScope) &&
        isPipScopeVisual(scopeVisual) &&
        this.cameraMode === 'first';
      const isReflexOptic =
        scopeVisual === 'red_dot' || scopeVisual === 'holo' || scopeVisual === 'reflex_green' ||
        scopeVisual === 'dot_amber' || scopeVisual === 'holo_cyan' || scopeVisual === 'reflex_tpost' ||
        scopeVisual === 'holo_delta' || scopeVisual === 'scrap_red_dot';
      const hideForMagnifiedScope =
        isAimingNow &&
        (opticRenderMode === 'overlay'
          ? isReflexOptic || isZoomedOptic
          : isZoomedOptic && !usePipForScope);

      const inThirdOrFree = this.cameraMode !== 'first';
      const activeKayak = this.mountedKayakId !== null ? this.kayaks.find((k) => k.id === this.mountedKayakId) : null;
      const wpnReloadAlpha = activeWpn && activeWpn.reloadTimer > 0 ? Math.min(1, Math.max(0, 1 - activeWpn.reloadTimer / Math.max(0.1, this.activeReloadTotal))) : 0;
      this.viewmodel.update({
        dt: visualDt,
        ads: isAimingNow,
        wallDistanceM: this.lastWallDist,
        bobOffsetX: this.player.bobOffsetX,
        bobOffsetY: combinedBobY,
        bobRoll: this.player.bobRoll,
        heartRateBpm: this.player.bio.heartRateBpm,
        leanAmount: this.player.lean,
        timeSec: this.simTime,
        isSwimming: this.player.isSwimming,
        swimPhase: this.player.swimPhase,
        onLadder: this.player.onLadder,
        ladderPhase: this.player.ladderAnimPhase,
        isSprinting: this.player.isSprinting,
        reloadAlpha: wpnReloadAlpha,
        chargeAlpha: this.isChargingMelee ? computeMeleeChargeAlpha(this.meleeChargeTime) : 0,
        bowDrawAlpha: this.isDrawingBow ? Math.min(1, this.bowDrawTime / 0.65) : 0,
        sawingActive: this.getActiveMeleeId() === 'handsaw' && this.mouseLeftDown && this.miningTargetKey !== null,
        miningActive: this.miningTargetKey !== null && this.getActiveMeleeId() !== 'handsaw',
        activeLight: this.equipables.activeLight,
        lightOn: this.equipables.lightOn,
        scopedHideViewmodel: hideForMagnifiedScope || inThirdOrFree || this.mpStagingActive,
        bikeHeadYawOffset: (this.mountedBikeId !== null || this.mountedKayakId !== null) ? this.bikeHeadYawOffset : 0,
        bikeSteerAngle: this.mountedBikeId !== null ? this.bikeSteerInput : 0,
        kayakPaddlePhase: activeKayak ? activeKayak.paddlePhase : 0,
        kayakSteerAngle: activeKayak ? this.kayakSteerInput : 0,
        watchEquipped: gearStats.watchEquipped,
        lookDeltaYaw: this.lookDeltaYawAccum,
        lookDeltaPitch: this.lookDeltaPitchAccum,
        moveSpeedMs,
        landingDip: this.landingDip,
        armTremor,
        laserColor: effCamStats?.laserColor ?? null,
        laserDistM,
        adsSpeedMult: effCamStats?.adsSpeedMult ?? 1.0,
        shovePhase: this.shoveAnimTimer > 0 ? 1 - this.shoveAnimTimer / SHOVE_CONFIG.animDurationSec : 0,
        eatProgress: this.eatElapsedSec > 0 ? Math.min(1, this.eatElapsedSec / Math.max(0.4, this.eatDurationSec)) : 0,
        foodPropKind: (() => {
          const sl = this.hotbarWheel[this.activeHotbarIndex];
          if (sl?.kind !== 'food' || sl.foodSlotIndex === undefined) return 'none';
          return this.getFoodPropKind(this.inventory.slots[sl.foodSlotIndex]);
        })(),
        consumableKey: (() => {
          const sl = this.hotbarWheel[this.activeHotbarIndex];
          if (sl?.kind !== 'food' || sl.foodSlotIndex === undefined) return 'none';
          return resolveConsumableVisualKey(this.inventory.slots[sl.foodSlotIndex]);
        })(),
        breathHeld,
        isCrouching: this.player.stance !== 'stand',
        strafeInput: this.lastStrafeInput,
        isBlocking: this.isPlayerBlockingMelee(),
        scopeSwayYawRad: this.scopeSwayYawRad,
        scopeSwayPitchRad: this.scopeSwayPitchRad,
      });
      this.lookDeltaYawAccum = 0;
      this.lookDeltaPitchAccum = 0;

      // Grounded 3D First-Person Legs (hidden in 3rd-person / free cam)
      const activeBike = this.mountedBikeId !== null ? this.bicycles.find((b) => b.id === this.mountedBikeId) : null;
      this.fpLegsGroundAccum += visualDt;
      if (
        !Number.isFinite(this.lastFpGroundX) ||
        this.fpLegsGroundAccum >= 0.08 ||
        Math.abs(this.player.x - this.lastFpGroundX) > 0.08 ||
        Math.abs(this.player.z - this.lastFpGroundZ) > 0.08
      ) {
        this.fpLegsGroundAccum = 0;
        this.lastFpGroundX = this.player.x;
        this.lastFpGroundZ = this.player.z;
        this.cachedFpGroundY = this.world.getSupportFloorY(this.player.x, this.player.y + 0.28, this.player.z, 0.16, 0.85);
      }
      const showFpLegs = this.cameraMode === 'first' && !this.mpStagingActive && this.player.bio.alive;
      this.firstPersonLegs.group.visible = showFpLegs;
      if (showFpLegs) {
        this.firstPersonLegs.update({
          x: this.player.x,
          y: this.player.y + this.player.visualStepOffset,
          z: this.player.z,
          footGroundY: this.cachedFpGroundY,
          yaw: activeBike ? (activeBike as { yaw: number }).yaw - Math.PI : this.player.yaw,
          horizSpeed: moveSpeedMs,
          vy: this.player.vy,
          grounded: this.player.grounded,
          stance: this.player.stance,
          isSprinting: this.player.isSprinting,
          onLadder: this.player.onLadder,
          ladderPhase: this.player.ladderAnimPhase,
          isSwimming: this.player.isSwimming,
          swimPhase: this.player.swimPhase,
          gaitPhase: this.player.gaitPhase,
          mountedBicycle: activeBike !== null && activeBike !== undefined,
          bikePedalPhase: activeBike ? (activeBike as { pedalPhase: number }).pedalPhase : 0,
          creativeFlying: this.player.creativeFlying,
          dt: visualDt,
        });
      }

      // Update landing edge detection, subtle hit twitch & realistic head/body dead-zone solver (used in 3P & MP)
      if (!this.wasGroundedPrev && this.player.grounded && !this.player.isSwimming && !this.player.creativeFlying) {
        this.localLandTimer = 0.22;
        this.localLandStrength = Math.max(0.4, Math.min(1.0, Math.abs(this.player.vy) / 6.5 + 0.45));
      }
      this.wasGroundedPrev = this.player.grounded;
      if (this.localLandTimer > 0) this.localLandTimer = Math.max(0, this.localLandTimer - visualDt);
      if (this.damageFlashTimer > 0.26) this.localHitTwitchTimer = Math.max(this.localHitTwitchTimer, 0.22);
      if (this.localHitTwitchTimer > 0) this.localHitTwitchTimer = Math.max(0, this.localHitTwitchTimer - visualDt);
      const localMovingNow = moveSpeedMs > 0.35;
      const hbLocal = computeHeadBodyAngles({
        aimYaw: this.player.yaw,
        aimPitch: this.player.pitch,
        currentBodyYaw: this.localBodyYaw,
        moving: localMovingNow || this.player.isSprinting || this.mouseRightDown || this.shootAnimTimer > 0,
        dt: visualDt,
      });
      this.localBodyYaw = hbLocal.bodyYaw;
      this.localHeadYaw = hbLocal.headYaw;

      // Local 3rd-Person Body (PlayerRig):
      // Fully visible in 3P/FreeCam or MP with nearby players; shadow-only in Solo FP when shadows are enabled.
      const hasNearbyMpPlayers =
        this.mpClient?.getStatus() === 'connected' &&
        this.remotePlayerRenderer.hasNearbyPlayers(this.player.x, this.player.y, this.player.z, 110);
      const fpShadowOnly =
        this.cameraMode === 'first' &&
        !this.mpStagingActive &&
        !hasNearbyMpPlayers &&
        this.settings.shadowsEnabled &&
        this.settings.firstPersonShadow !== false;
      const shouldUpdateLocalRig = (inThirdOrFree || fpShadowOnly) && !this.mpStagingActive;
      this.localPlayerRig.setNvgActive(this.isNvgEquipped() && this.nvgOn);
      this.localPlayerRig.root.visible = shouldUpdateLocalRig;
      if (shouldUpdateLocalRig) {
        const activeSlotLocal = this.hotbarWheel[this.activeHotbarIndex];
        let localHeld = 'empty_hand';
        if (activeSlotLocal?.kind === 'weapon' && activeSlotLocal.weaponCode) localHeld = activeSlotLocal.weaponCode;
        else if (activeSlotLocal?.kind === 'block' && activeSlotLocal.blockId !== undefined) localHeld = `block:${activeSlotLocal.blockId}`;
        else if (activeSlotLocal?.kind === 'food') localHeld = `food:${activeSlotLocal.foodItemKey ?? 'ration'}`;
        else if (activeSlotLocal?.kind === 'melee' && activeSlotLocal.meleeId) localHeld = activeSlotLocal.meleeId;
        if (moveSpeedMs > 0.3) this.localStridePhase += visualDt * (this.player.isSprinting ? 12.8 : this.player.stance === 'crouch' ? 6.2 : 8.2);
        const isReloadLocal = Boolean(activeWpn && activeWpn.reloadTimer > 0);
        const isAimLocal = this.mouseRightDown && activeSlotLocal?.kind === 'weapon';
        const isShootLocal = this.shootAnimTimer > 0;
        const isAirborneLocal = !this.player.grounded && !this.player.creativeFlying && this.mountedBikeId === null && this.mountedKayakId === null;
        let localAnim: PlayerAnimState = 'idle';
        if (!this.player.bio.alive) localAnim = 'dead';
        else if (this.mpSleepRequested || this.sleepTimer > 0) localAnim = 'sleep';
        else if (this.damageFlashTimer > 0.1) localAnim = 'hurt';
        else if (this.shoveAnimTimer > 0) localAnim = 'shove';
        else if (this.eatElapsedSec > 0 && activeSlotLocal?.kind === 'food') localAnim = 'eat';
        else if (isReloadLocal) localAnim = 'reload';
        else if (this.activeSearch !== null || this.openLootTarget !== null) localAnim = 'loot';
        else if (this.interactAnimTimer > 0) localAnim = 'interact';
        else if (this.swingAnimTimer > 0) localAnim = 'swing';
        else if (isShootLocal) localAnim = 'shoot';
        else if (this.player.isSwimming) localAnim = 'swim';
        else if (this.player.onLadder) localAnim = 'ladder';
        else if (isAirborneLocal) localAnim = 'jump';
        else if (this.localLandTimer > 0) localAnim = 'land';
        else if (isAimLocal) localAnim = 'aim';
        else if (this.player.stance === 'prone') localAnim = 'prone';
        else if (this.player.stance === 'crouch') localAnim = 'crouch';
        else if (this.player.isSprinting && moveSpeedMs > 3.5) localAnim = 'sprint';
        else if (localMovingNow) localAnim = 'walk';
        this.localPlayerRig.root.position.set(this.player.x, this.player.y + this.player.visualStepOffset, this.player.z);
        // Flip PI because PlayerRig forward is +Z while camera forward at yaw=0 is -Z; body follows head dead-zone
        this.localPlayerRig.bodyGroup.rotation.y = this.localBodyYaw + Math.PI;
        this.localPlayerRig.applyGear(serializeNetGearSignature(this.equippedGear), this.playerOutfitHex);
        this.localPlayerRig.setAppearance(this.playerAppearance);
        const activeCustomTeam = this.activeCustomTeamId
          ? this.customTeams.find((t) => t.id === this.activeCustomTeamId) ?? null
          : null;
        if (activeCustomTeam) {
          this.localPlayerRig.setTeamEmblem(activeCustomTeam.primaryHex, activeCustomTeam.emblemPixels);
        } else {
          this.localPlayerRig.setTeamColor(getTeamColorHex(this.playerTeam));
        }
        const lAtt = activeSlotLocal?.kind === 'weapon' && activeSlotLocal.weaponCode ? sanitizeNetWeaponAttachments(this.weaponAttachments[activeSlotLocal.weaponCode]) : undefined;
        this.localPlayerRig.setHeldItem(localHeld, lAtt, !this.player.bio.alive || this.sleepTimer > 0);
        // Apply shadow-only mode AFTER gear/appearance/held-item rebuilds so newly created meshes never flash in 1P
        this.localPlayerRig.setShadowOnlyMode(fpShadowOnly);
        const mountedVehicleLocal: 'none' | 'bike' | 'moped' | 'kayak' | 'couch' =
          activeBike
            ? activeBike.kind === 'moped' ? 'moped' : 'bike'
            : activeKayak
              ? 'kayak'
              : this.seatedOnCouch ? 'couch' : 'none';
        this.localPlayerRig.applyAnimation({
          anim: this.player.isSliding ? 'slide' : localAnim,
          stance: this.player.stance,
          pitch: this.player.pitch,
          headYaw: this.localHeadYaw,
          stridePhase: this.localStridePhase,
          swingPhase: this.swingAnimTimer > 0 ? (1 - this.swingAnimTimer / 0.28) * Math.PI : 0,
          reloadPhase: wpnReloadAlpha,
          shovePhase: this.shoveAnimTimer > 0 ? 1 - this.shoveAnimTimer / SHOVE_CONFIG.animDurationSec : 0,
          eatPhase: this.eatElapsedSec > 0 ? Math.min(1, this.eatElapsedSec / Math.max(0.4, this.eatDurationSec)) : 0,
          moving: localMovingNow,
          sprinting: this.player.isSprinting && moveSpeedMs > 3.5,
          isSwimming: this.player.isSwimming,
          onLadder: this.player.onLadder,
          reloading: isReloadLocal,
          aiming: isAimLocal,
          shooting: isShootLocal,
          landing: this.localLandTimer > 0,
          landStrength: this.localLandStrength,
          hitTwitch: this.localHitTwitchTimer / 0.22,
          horizSpeed: moveSpeedMs,
          vx: this.player.vx,
          vz: this.player.vz,
          meshYaw: this.localBodyYaw + Math.PI,
          vy: this.player.vy,
          dt: visualDt,
          timeSec: this.simTime,
          hitFlash: this.damageFlashTimer,
          sleeping: this.sleepTimer > 0,
          alive: this.player.bio.alive,
          sliding: Boolean(this.player.isSliding),
          lean: this.player.lean,
          mountedVehicle: mountedVehicleLocal,
          vehicleSeat: this.mountedVehicleSeat,
          vehicleLean: activeBike ? activeBike.leanRoll : 0,
          pedalPhase: activeBike ? activeBike.pedalPhase : 0,
          paddlePhase: activeKayak ? activeKayak.paddlePhase : 0,
          steerInput: activeBike ? this.bikeSteerInput : activeKayak ? this.kayakSteerInput : 0,
          isBlocking: this.isPlayerBlockingMelee(),
        });
      }

      // Sky, Clouds, Moon Lighting, Rain Puddles, Lightning & Dynamic Exposure
      if (Number.isNaN(this.shadowAnchorPos.x)) {
        this.shadowAnchorPos.copy(this.camera.position);
      }
      if (this.rainPuddles) {
        const bgCol = this.scene.background instanceof THREE.Color ? this.scene.background.getHex() : 0x5c7084;
        this.rainPuddles.update({
          dt: visualDt,
          playerX: this.player.x,
          playerY: this.player.y,
          playerZ: this.player.z,
          preset: this.climate.preset,
          rainIntensity: this.climate.rainIntensity,
          skyHex: bgCol,
          sampleGroundY: this._sampleGroundYCb,
          sampleWaterY: this._sampleWaterYCb,
          onThunderStrike: (intensity) => {
            this.audio.playThunderclap(intensity);
          },
        });
        this.lightningFlashBoost = this.rainPuddles.getLightningFlash();
      } else {
        this.lightningFlashBoost = 0;
      }
      this.skyAndClouds.update(
        visualDt,
        this.climate,
        this.camera.position,
        this.sunLight,
        this.hemiLight,
        this.fog,
        this.scene.background as THREE.Color,
        moonPhase,
        this.shadowAnchorPos,
        this.lightningFlashBoost,
      );
      if (this.rtgiPass && this.rtgiPass.enabled) {
        const u = this.rtgiPass.material.uniforms;
        u.skyTint.value.copy(this.hemiLight.color);
        u.groundTint.value.copy(this.hemiLight.groundColor).multiplyScalar(2.4);
        if (u.uRayTraceOn.value > 0.5) {
          // Project sun direction vector into screen UV space for live sun ray-marching
          const sunProj = this.rtProjScratch;
          sunProj.copy(this.sunLight.position).sub(this.sunLight.target.position).normalize().multiplyScalar(120).add(this.camera.position);
          sunProj.project(this.camera);
          const sunInFront = sunProj.z < 1.0 && this.sunLight.intensity > 0.15;
          u.uSunScreenPos.value.set(sunProj.x * 0.5 + 0.5, sunProj.y * 0.5 + 0.5);
          u.uSunColor.value.copy(this.sunLight.color);
          const sunDayFactor = Math.max(0, Math.min(1, (this.sunLight.intensity - 0.15) / 2.2));
          u.uSunStrength.value = sunInFront ? sunDayFactor * (1.0 - Math.min(0.75, this.climate.rainIntensity * 0.7)) : 0.0;
          // Project active world point lights (campfires, streetlights, bunker/house lamps) — skip lights occluded by solid ground/walls!
          let pIdx = 0;
          const camX = this.camera.position.x;
          const camY = this.camera.position.y;
          const camZ = this.camera.position.z;
          for (let i = 0; i < this.worldLightPool.length && pIdx < 4; i++) {
            const pl = this.worldLightPool[i];
            if (pl.intensity <= 0.05) continue;
            const dx = pl.position.x - camX;
            const dy = pl.position.y - camY;
            const dz = pl.position.z - camZ;
            const distM = Math.max(1.0, Math.hypot(dx, dy, dz));
            if (pl.distance > 0 && distM > pl.distance * 1.45) continue;
            const lp = this.rtProjScratch;
            lp.copy(pl.position).project(this.camera);
            if (lp.z >= 1.0 || lp.z <= -1.0) continue;
            // Fast voxel LOS ray from camera to light so underground caves/vaults & walled-off rooms never glow through terrain
            let occluded = false;
            if (this.world && distM > 1.2) {
              const startDist = 0.65;
              const endDist = distM - 0.65;
              const steps = Math.min(48, Math.ceil((endDist - startDist) / VOXEL_SIZE));
              const invDist = 1 / distM;
              let lastVx = 1 << 30;
              let lastVy = 1 << 30;
              let lastVz = 1 << 30;
              for (let s = 0; s <= steps; s++) {
                const t = steps > 0 ? startDist + ((endDist - startDist) * s) / steps : startDist;
                const vx = Math.floor((camX + dx * invDist * t) / VOXEL_SIZE);
                const vy = Math.floor((camY + dy * invDist * t) / VOXEL_SIZE);
                const vz = Math.floor((camZ + dz * invDist * t) / VOXEL_SIZE);
                if (vx === lastVx && vy === lastVy && vz === lastVz) continue;
                lastVx = vx;
                lastVy = vy;
                lastVz = vz;
                if (this.world.isSolid(vx, vy, vz)) {
                  occluded = true;
                  break;
                }
              }
            }
            if (occluded) continue;
            u.uPointPos.value[pIdx].set(lp.x * 0.5 + 0.5, lp.y * 0.5 + 0.5);
            u.uPointCol.value[pIdx].copy(pl.color).multiplyScalar(Math.min(1.15, pl.intensity * 0.45));
            u.uPointRad.value[pIdx] = Math.min(0.30, Math.max(0.06, 2.0 / distM));
            pIdx++;
          }
          u.uPointCount.value = pIdx;
        }
      }
      if (this.ssrPass && this.ssrPass.enabled) {
        this.ssrPass.material.uniforms.wetness.value = Math.min(1, this.climate.surfaceWetness + this.climate.rainIntensity * 0.65);
      }
      // Functional Night Vision amplification (NVG goggles + NV scope) & Thermal/IR FLIR hot-entity signature override
      if (this.nvgOn && !this.isNvgEquipped()) this.nvgOn = false;
      const ambientLuxNow = this.getAmbientLux();
      const wantNvScopeBoost = isAimingNow && scopeVisual === 'nv_ranger' && this.mode === 'playing';
      const wantNvgBoost = this.nvgOn && this.isNvgEquipped() && this.mode === 'playing';
      const wantThermal = isAimingNow && scopeVisual === 'thermal_ir' && this.mode === 'playing';
      const useOverlayNvThermal = opticRenderMode === 'overlay';
      if ((wantNvScopeBoost && useOverlayNvThermal) || wantNvgBoost) {
        const dayMult = 1.0 + Math.max(0, ambientLuxNow - 0.35) * 0.85;
        this.hemiLight.intensity = Math.max(this.hemiLight.intensity, 1.85 * dayMult);
        this.sunLight.intensity = Math.max(this.sunLight.intensity, 1.25 * dayMult);
        this.renderer.toneMappingExposure = Math.max(this.renderer.toneMappingExposure, 1.48 + Math.max(0, ambientLuxNow - 0.45) * 0.55);
      }
      if (wantThermal) {
        if (useOverlayNvThermal) {
          this.hemiLight.intensity = Math.min(this.hemiLight.intensity, 0.42);
          this.sunLight.intensity = Math.min(this.sunLight.intensity, 0.35);
          this.renderer.toneMappingExposure = 0.86;
        }
        if (!this.thermalOverlayActive) {
          this.thermalOverlayActive = true;
          this.savedThermalMats.clear();
          const applyHeat = (grp: THREE.Object3D | undefined, heatHex: number, heatInt: number) => {
            if (!grp) return;
            grp.traverse((obj) => {
              if (!(obj as THREE.Mesh).isMesh) return;
              if (obj.userData?.isHeldWeapon || obj.userData?.ignoreRaycast) return;
              const mat = (obj as THREE.Mesh).material;
              const list = Array.isArray(mat) ? mat : [mat];
              for (const m of list) {
                if (m instanceof THREE.MeshStandardMaterial && !this.savedThermalMats.has(m)) {
                  this.savedThermalMats.set(m, { hex: m.emissive.getHex(), intensity: m.emissiveIntensity });
                  m.emissive.setHex(heatHex);
                  m.emissiveIntensity = heatInt;
                }
              }
            });
          };
          applyHeat(this.infectedRenderer.getGroup(), 0xff7b2e, 1.65);
          applyHeat(this.raiderRenderer.getGroup(), 0xfff0b8, 2.0);
          applyHeat(this.npcRenderer.getGroup(), 0xffd27a, 1.7);
          applyHeat(this.wildlifeRenderer.getGroup(), 0xff9d4a, 1.55);
          applyHeat(this.remotePlayerRenderer.getGroup(), 0xffffff, 2.15);
        }
      } else if (this.thermalOverlayActive) {
        this.thermalOverlayActive = false;
        for (const [m, saved] of this.savedThermalMats.entries()) {
          m.emissive.setHex(saved.hex);
          m.emissiveIntensity = saved.intensity;
        }
        this.savedThermalMats.clear();
      }
      // Depth-aware Underwater Shader & Water-Plane Fog (renders strictly ONLY when camera eye is below water surface!)
      {
        const camX = this.camera.position.x;
        const camY = this.camera.position.y;
        const camZ = this.camera.position.z;
        const surfY = this.world.getWaterSurfaceY(camX, camY + 0.01, camZ);
        const isEyeUnderwater = surfY > 0 && camY < surfY - 0.015;
        if (isEyeUnderwater) {
          const depthM = Math.max(0, surfY - camY);
          const depthNorm = Math.min(1, depthM / 7.5);
          this.underwaterOverlayMesh.visible = true;
          this.underwaterShaderMat.uniforms.uTime.value = this.simTime;
          this.underwaterShaderMat.uniforms.uDepthNorm.value = depthNorm;
          const r = Math.round(24 - depthNorm * 18);
          const g = Math.round(92 - depthNorm * 66);
          const b = Math.round(126 - depthNorm * 82);
          const uwHex = (r << 16) | (g << 8) | b;
          this.fog.color.setHex(uwHex);
          this.fog.density = 0.068 + depthNorm * 0.14;
          (this.scene.background as THREE.Color).setHex(uwHex);
        } else {
          this.underwaterOverlayMesh.visible = false;
        }
      }
      this.updateToneMappingExposure(visualDt);

      // Dynamic weather texture re-bake when snow/wetness changes significantly
      if (Math.abs(this.climate.surfaceWetness - this.lastRemeshWeather.wet) > 0.25 || Math.abs(this.climate.surfaceSnowDust - this.lastRemeshWeather.snow) > 0.25) {
        this.lastRemeshWeather = { wet: this.climate.surfaceWetness, snow: this.climate.surfaceSnowDust };
      }

      // Audio, Cave Reverb & Wilderness Ambience (throttled vertical cave ceiling scan @ 4 Hz!)
      const distRiverM = Math.abs(this.player.x - riverCenterVx(Math.floor(this.player.z / VOXEL_SIZE)) * VOXEL_SIZE);
      this.caveCheckAccum += visualDt;
      if (this.caveCheckAccum >= 0.25) {
        this.caveCheckAccum = 0;
        let underRoof = false;
        let overheadCaveStone = false;
        const pvx = Math.floor(this.player.x / VOXEL_SIZE);
        const pvz = Math.floor(this.player.z / VOXEL_SIZE);
        for (let vy = Math.floor((this.player.y + 1.8) / VOXEL_SIZE); vy < Math.min(this.world.sizeY, Math.floor((this.player.y + 14) / VOXEL_SIZE)); vy++) {
          const aboveId = this.world.getBlock(pvx, vy, pvz);
          if (this.world.isSolid(pvx, vy, pvz)) {
            underRoof = true;
            if (
              aboveId === BLOCK_IDS.CAVE_STONE ||
              aboveId === BLOCK_IDS.MOSSY_CAVE_STONE ||
              aboveId === BLOCK_IDS.WET_LIMESTONE ||
              aboveId === BLOCK_IDS.STALACTITE ||
              aboveId === BLOCK_IDS.WIND_RIVER_GRANITE
            ) {
              overheadCaveStone = true;
            }
            break;
          }
        }
        this.cachedUnderRoof = underRoof;
        const nowInCave = underRoof && overheadCaveStone;
        if (nowInCave !== this.inCave) {
          this.inCave = nowInCave;
          this.audio.setCaveAcoustics(this.inCave);
        }
      }
      if (this.inCave) {
        this.caveDripAccum -= visualDt;
        if (this.caveDripAccum <= 0) {
          this.caveDripAccum = 1.6 + Math.random() * 2.8;
          this.audio.playCaveDrip();
          this.spawnParticles(
            this.player.x + (Math.random() - 0.5) * 6,
            this.player.y + 2.8 + Math.random() * 1.4,
            this.player.z + (Math.random() - 0.5) * 6,
            2,
            0x8cc9e8,
            0.35,
            0.035,
          );
        }
      }
      const groundUnderPlayer = this.world.getGroundHeightAt(this.player.x, this.player.z);
      const altAboveGroundM = Math.max(0, this.player.y - groundUnderPlayer);
      this.audio.updateAmbience(
        this.climate.windSpeedMs,
        this.cachedUnderRoof,
        distRiverM,
        this.climate.rainIntensity > 0.25 || this.climate.snowIntensity > 0.25,
        this.hasAnyModalOpen(),
        visualDt,
        isNight,
        this.parachuteActive ? Math.max(12, altAboveGroundM) : altAboveGroundM,
      );

      // Crash ELT quiet alarm beep when near crash clearing
      const crashD = Math.hypot(this.player.x - this.genWorld.crashBeacon.x, this.player.z - this.genWorld.crashBeacon.z);
      if (crashD < 32) {
        this.eltBeepAccum -= visualDt;
        if (this.eltBeepAccum <= 0) {
          this.eltBeepAccum = 2.6;
          this.audio.playPlaneEltBeep(crashD);
        }
      }

      // Fire Crackle near campfires/active fires
      if (this.propagation.activeFires.length > 0 || this.world.campfireVoxels.length > 0) {
        this.fireAudioAccum -= visualDt;
        if (this.fireAudioAccum <= 0) {
          this.fireAudioAccum = 1.6;
          const nearFire =
            this.propagation.activeFires.some((f) => Math.hypot(f.vx * 0.5 - this.player.x, f.vz * 0.5 - this.player.z) < 9) ||
            this.world.campfireVoxels.some((c) => Math.hypot(c.vx * 0.5 - this.player.x, c.vz * 0.5 - this.player.z) < 8);
          if (nearFire) this.audio.playFireCrackle();
        }
      }

      // Atmospheric Distant Woods Screams & Wolf Howls (2.2x more frequent on Full Moon!)
      this.distantScreamAccum -= visualDt;
      if (this.distantScreamAccum <= 0) {
        this.distantScreamAccum = 28 + Math.random() * 24;
        this.audio.playDistantWoodsScream(Math.random() < 0.5 ? 0 : 1);
      }
      this.distantWolfAccum -= visualDt * (1 + (moonPhase.wolfHowlMult - 1) * 0.45);
      if (this.distantWolfAccum <= 0) {
        this.distantWolfAccum = 80 + Math.random() * 65;
        this.audio.playDistantWolfHowl(Math.random() < 0.5 ? 0 : 1);
      }
      this.zombieRaspAccum -= visualDt;
      if (this.zombieRaspAccum <= 0) {
        this.zombieRaspAccum = 2.2 + Math.random() * 2.6;
        let nearestInf = 99;
        let nearestBearing = 0;
        for (const inf of this.infected) {
          if (!inf.alive) continue;
          const d = Math.hypot(inf.x - this.player.x, inf.z - this.player.z);
          if (d < nearestInf) {
            nearestInf = d;
            nearestBearing = computeRelativeBearingDeg(inf.x, inf.z, this.player.x, this.player.z, this.player.yaw);
          }
        }
        if (nearestInf < 36) this.audio.playZombieAmbientRasp(nearestInf, nearestBearing);
      }
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer === 0) this.bannerMsg = null;
    }
    if (this.hitMarkerTimer > 0) this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    if (this.damageFlashTimer > 0) this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    if (this.shotVignetteTimer > 0) this.shotVignetteTimer = Math.max(0, this.shotVignetteTimer - dt);
    if (this.adsFireVignette > 0) {
      this.adsFireVignette *= Math.exp(-(this.mouseRightDown ? 1.1 : 2.8) * dt);
      if (this.adsFireVignette < 0.002) this.adsFireVignette = 0;
    }
    if (this.swingAnimTimer > 0) this.swingAnimTimer = Math.max(0, this.swingAnimTimer - dt);

    // Cancel multiplayer bed rest immediately if player moves
    if (this.mpSleepRequested && (Math.abs(moveForward) > 0.1 || Math.abs(moveRight) > 0.1 || this.jumpJustPressed)) {
      this.mpSleepRequested = false;
      this.mpClient?.send({ type: 'sleep_set', sleeping: false });
      this.pushFeed('Cancelled rest.');
    }

    // Update remote third-person player rigs & LOS-occluded floating nameplates + stream local input @ 20 Hz
    if (this.mpClient?.getStatus() === 'connected') {
      if (isFinalSubstep) {
        this.remotePlayerRenderer.update(
          visualDt,
          this.camera.position.x,
          this.camera.position.y,
          this.camera.position.z,
          this.world,
          this.simTime,
        );
      }
      this.mpInputAccum += dt;
      if (!this.mpStagingActive && this.mpInputAccum >= 0.05) {
        this.mpInputAccum = 0;
        const activeSlot = this.hotbarWheel[this.activeHotbarIndex];
        let heldItem = 'empty_hand';
        if (activeSlot?.kind === 'weapon' && activeSlot.weaponCode) heldItem = activeSlot.weaponCode;
        else if (activeSlot?.kind === 'block' && activeSlot.blockId !== undefined) heldItem = `block:${activeSlot.blockId}`;
        else if (activeSlot?.kind === 'food') heldItem = `food:${activeSlot.foodItemKey ?? 'ration'}`;
        else if (activeSlot?.kind === 'melee' && activeSlot.meleeId) heldItem = activeSlot.meleeId;
        const hSpeed = Math.hypot(this.player.vx, this.player.vz);
        const activeWpnMp = this.getActiveWeaponState();
        let anim: PlayerAnimState = 'idle';
        if (!this.player.bio.alive) anim = 'dead';
        else if (this.mpSleepRequested || this.sleepTimer > 0) anim = 'sleep';
        else if (this.damageFlashTimer > 0.1) anim = 'hurt';
        else if (this.shoveAnimTimer > 0) anim = 'shove';
        else if (this.eatElapsedSec > 0 && activeSlot?.kind === 'food') anim = 'eat';
        else if (activeWpnMp && activeWpnMp.reloadTimer > 0) anim = 'reload';
        else if (this.activeSearch !== null || this.openLootTarget !== null) anim = 'loot';
        else if (this.interactAnimTimer > 0) anim = 'interact';
        else if (this.swingAnimTimer > 0) anim = 'swing';
        else if (this.shootAnimTimer > 0) anim = 'shoot';
        else if (this.player.isSwimming) anim = 'swim';
        else if (this.player.onLadder) anim = 'ladder';
        else if (!this.player.grounded && !this.player.creativeFlying && this.mountedBikeId === null && this.mountedKayakId === null) anim = 'jump';
        else if (this.mouseRightDown && activeSlot?.kind === 'weapon') anim = 'aim';
        else if (this.player.stance === 'prone') anim = 'prone';
        else if (this.player.stance === 'crouch') anim = 'crouch';
        else if (this.player.isSprinting && hSpeed > 3.5) anim = 'sprint';
        else if (hSpeed > 0.35) anim = 'walk';
        const mpWpnCode = activeSlot?.kind === 'weapon' ? activeSlot.weaponCode : undefined;
        const rawAtt = mpWpnCode ? this.weaponAttachments[mpWpnCode] : undefined;
        const mpAttKey = mpWpnCode
          ? `${mpWpnCode}|${rawAtt?.optic ?? ''}|${rawAtt?.muzzle ?? ''}|${rawAtt?.underbarrel ?? ''}|${rawAtt?.mag ?? ''}|${rawAtt?.rail ?? ''}|${rawAtt?.stock ?? ''}`
          : '';
        if (mpAttKey !== this.cachedMpAttKey) {
          this.cachedMpAttKey = mpAttKey;
          this.cachedMpAtt = mpWpnCode ? sanitizeNetWeaponAttachments(rawAtt) : undefined;
        }
        const eq = this.equippedGear;
        const mpGearKey = `${eq.head?.gearId ?? ''}|${eq.face?.gearId ?? ''}|${eq.vest?.gearId ?? ''}|${eq.jacket?.gearId ?? ''}|${eq.undersuit?.gearId ?? ''}|${eq.pants?.gearId ?? ''}|${eq.boots?.gearId ?? ''}|${eq.backpack?.gearId ?? ''}|${eq.watch?.gearId ?? ''}|${eq.trinket1?.gearId ?? ''}|${eq.trinket2?.gearId ?? ''}|${eq.trinket3?.gearId ?? ''}|${eq.trinket4?.gearId ?? ''}`;
        if (mpGearKey !== this.cachedMpGearKey) {
          this.cachedMpGearKey = mpGearKey;
          this.cachedMpGearSig = serializeNetGearSignature(this.equippedGear);
        }
        const mpLightOn = Boolean(
          (this.equipables.lightOn && this.equipables.activeLight !== 'none') ||
          (mpWpnCode && this.weaponLightOn && this.getEffectiveFirearmStats(mpWpnCode)?.hasFlashlight),
        );
        const activeMpBike = this.mountedBikeId !== null ? this.bicycles.find((b) => b.id === this.mountedBikeId) : undefined;
        const mpVehicle: 'none' | 'bike' | 'moped' | 'kayak' | 'couch' =
          activeMpBike
            ? activeMpBike.kind === 'moped' ? 'moped' : 'bike'
            : this.mountedKayakId !== null ? 'kayak' : this.seatedOnCouch ? 'couch' : 'none';
        this.mpClient.sendInput({
          appearance: this.playerAppearance,
          customTeamId: this.activeCustomTeamId,
          x: this.player.x,
          y: this.player.y,
          z: this.player.z,
          vx: this.player.vx,
          vy: this.player.vy,
          vz: this.player.vz,
          yaw: this.player.yaw,
          pitch: this.player.pitch,
          stance: this.player.stance,
          lean: this.player.lean,
          vehicle: mpVehicle,
          vehicleSeat: this.mountedVehicleSeat,
          vehicleLean: activeMpBike ? activeMpBike.leanRoll : 0,
          pedalPhase: activeMpBike ? activeMpBike.pedalPhase : 0,
          bodyYaw: this.localBodyYaw,
          headYaw: this.localHeadYaw,
          reloading: Boolean(activeWpnMp && activeWpnMp.reloadTimer > 0),
          reloadPhase: activeWpnMp && activeWpnMp.reloadTimer > 0 ? Math.max(0, Math.min(1, 1 - activeWpnMp.reloadTimer / Math.max(0.1, this.activeReloadTotal))) : 0,
          swingPhase: this.swingAnimTimer > 0 ? (1 - this.swingAnimTimer / 0.28) * Math.PI : 0,
          shovePhase: this.shoveAnimTimer > 0 ? 1 - this.shoveAnimTimer / SHOVE_CONFIG.animDurationSec : 0,
          eatPhase: this.eatElapsedSec > 0 ? Math.min(1, this.eatElapsedSec / Math.max(0.4, this.eatDurationSec)) : 0,
          landing: this.localLandTimer > 0,
          hitTwitch: this.localHitTwitchTimer / 0.22,
          sprinting: this.player.isSprinting && hSpeed > 3.5,
          isSwimming: this.player.isSwimming,
          onLadder: this.player.onLadder,
          aiming: this.mouseRightDown && activeSlot?.kind === 'weapon',
          shooting: this.shootAnimTimer > 0,
          anim,
          heldItem,
          attachments: this.cachedMpAtt,
          lightOn: mpLightOn,
          nvgOn: this.isNvgEquipped() && this.nvgOn,
          hp: getOverallHealthPercent(this.player.bio),
          alive: this.player.bio.alive,
          gear: this.cachedMpGearSig,
          team: this.playerTeam,
        });
      }
    }

    // Throttle React HUD updates (~10 Hz idle, ~30 Hz during shot vignette pulse)
    if (isFinalSubstep) {
      this.hudAccum += visualDt;
      const hudInterval = (this.shotVignetteTimer > 0 || this.adsFireVignette > 0.005 || this.chromaticAberrationTimer > 0 || this.activeSearch !== null) ? 0.032 : 0.12;
      if (this.hudAccum >= hudInterval) {
        this.hudAccum = 0;
        const mpSleep = this.mpClient?.getSleepStatus();
        const activeCook = this.activeCookingStationKey ? this.cookingStations.get(this.activeCookingStationKey) : null;
        const cookSig = activeCook
          ? `${activeCook.lit ? 1 : 0}:${Math.round(activeCook.fireTempC)}:${Math.round(activeCook.fuelSec)}:${Math.round(activeCook.waterLevel01 * 20)}:${activeCook.waterBoiled ? 1 : 0}:${activeCook.slots.map((s) => (s ? `${s.doneness}${Math.round(s.progress * 40)}` : '_')).join('')}`
          : '';
        const activeSigWpn = this.getActiveWeaponState();
        const activeSigAtt = activeSigWpn ? this.weaponAttachments[activeSigWpn.code] : undefined;
        const pxS = Math.round(this.player.x * 2);
        const pyS = Math.round(this.player.y * 2);
        const pzS = Math.round(this.player.z * 2);
        const yawS = Math.round(this.player.yaw * 6);
        const stmS = Math.round(this.player.bio.stamina);
        const mrS = this.mouseRightDown ? 1 : 0;
        const wpnKey = activeSigWpn
          ? `${activeSigWpn.code}|${activeSigAtt?.optic ?? ''}|${activeSigAtt?.muzzle ?? ''}|${activeSigAtt?.underbarrel ?? ''}|${activeSigAtt?.rail ?? ''}|${activeSigAtt?.mag ?? ''}|${activeSigAtt?.stock ?? ''}`
          : '';
        const lootS = this.collidesWithLootPrompt ?? '';
        const bannerS = this.bannerMsg ?? '';
        const hmTS = Math.round(this.hitMarkerTimer * 10);
        const dfTS = Math.round(this.damageFlashTimer * 10);
        const svTS = Math.round(this.shotVignetteTimer * 30);
        const adsVS = Math.round(this.adsFireVignette * 40);
        const rfS = this.rangefinderDistM ?? -1;
        const wcS = this.weaponCustomizerOpen ? 1 : 0;
        const ckKeyS = this.activeCookingStationKey ?? '';
        const srKeyS = this.activeSearch ? this.activeSearch.key : '';
        const srPctS = this.activeSearch ? Math.round((this.activeSearch.elapsedSec / Math.max(0.1, this.activeSearch.durationSec)) * 100) : 0;
        const flyS = this.player.creativeFlying ? 1 : 0;
        const bikeS = this.mountedBikeId ?? -1;
        const kayakS = this.mountedKayakId ?? -1;
        const f1S = this.hudMinimalF1 ? 1 : 0;
        const mpStS = this.mpClient?.getStatus() ?? '';
        const mpCntS = this.mpClient?.getPlayerCount() ?? 0;
        const mpPingS = this.mpClient?.getPingMs() ?? 0;
        const mpOwnS = this.mpClient?.getIsOwner() ? 1 : 0;
        const slS = mpSleep ? mpSleep.sleeping : -1;
        const slT = mpSleep ? mpSleep.total : -1;
        const prev = this.lastHudScalars;
        const changed =
          !prev ||
          prev.px !== pxS || prev.py !== pyS || prev.pz !== pzS || prev.yaw !== yawS ||
          prev.stm !== stmS || prev.hb !== this.activeHotbarIndex || prev.mr !== mrS ||
          prev.wpn !== wpnKey || prev.loot !== lootS || prev.banner !== bannerS ||
          prev.hmT !== hmTS || prev.hmK !== this.hitMarkerKind || prev.dfT !== dfTS ||
          prev.svT !== svTS || prev.adsV !== adsVS || prev.rf !== rfS || prev.wc !== wcS ||
          prev.ckKey !== ckKeyS || prev.ckSig !== cookSig || prev.srKey !== srKeyS || prev.srPct !== srPctS ||
          prev.chatLen !== this.chatLog.length || prev.detLen !== this.detectionArcs.length ||
          prev.chtLen !== this.chatterLines.length || prev.mode !== this.mode || prev.fly !== flyS ||
          prev.bike !== bikeS || prev.kayak !== kayakS || prev.f1 !== f1S ||
          prev.mpSt !== mpStS || prev.mpCnt !== mpCntS || prev.mpPing !== mpPingS || prev.mpOwn !== mpOwnS ||
          prev.slS !== slS || prev.slT !== slT;
        if (changed) {
          this.lastHudScalars = {
            px: pxS, py: pyS, pz: pzS, yaw: yawS, stm: stmS, hb: this.activeHotbarIndex, mr: mrS,
            wpn: wpnKey, loot: lootS, banner: bannerS, hmT: hmTS, hmK: this.hitMarkerKind, dfT: dfTS,
            svT: svTS, adsV: adsVS, rf: rfS, wc: wcS, ckKey: ckKeyS, ckSig: cookSig,
            srKey: srKeyS, srPct: srPctS, chatLen: this.chatLog.length, detLen: this.detectionArcs.length,
            chtLen: this.chatterLines.length, mode: this.mode, fly: flyS, bike: bikeS, kayak: kayakS, f1: f1S,
            mpSt: mpStS, mpCnt: mpCntS, mpPing: mpPingS, mpOwn: mpOwnS, slS, slT,
          };
          this.emitHud();
        }
      }
    }
  }

  openCookingStationAt(vx: number, vy: number, vz: number, kind: CookStationKind): void {
    const key = `${vx},${vy},${vz}`;
    if (!this.cookingStations.has(key)) {
      this.cookingStations.set(key, createCookingStation(key, kind, kind !== 'stove', kind === 'stove' ? 600 : 240));
    }
    this.activeCookingStationKey = key;
    this.weaponCustomizerOpen = false;
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    try { document.exitPointerLock?.(); } catch { /* ignore */ }
    this.pointerLocked = false;
    this.emitHud();
  }

  closeCookingStation(): void {
    this.activeCookingStationKey = null;
    if (!this.hasAnyModalOpen()) this.acquirePointerLock();
    this.emitHud();
  }

  getCookingStation(key: string): CookingStationState | null {
    const st = this.cookingStations.get(key);
    if (!st) return null;
    const cached = this.cookingSnapCache.get(key);
    if (cached && cached.tick === this.cookingSnapTick) return cached.snap;
    const snap: CookingStationState = {
      ...st,
      slots: st.slots.map((s) => (s ? { ...s } : null)),
    };
    this.cookingSnapCache.set(key, { snap, tick: this.cookingSnapTick });
    return snap;
  }

  private syncCookingStationMp(st: CookingStationState): void {
    this.cookingSnapTick++;
    this.cookingSnapCache.delete(st.stationKey);
    if (this.mpClient?.getStatus() === 'connected') {
      this.mpClient.send({ type: 'cooking_sync', station: st });
    }
  }

  toggleCookingStationLit(key: string): void {
    const st = this.cookingStations.get(key);
    if (!st) return;
    if (!st.lit && st.fuelSec <= 1) {
      this.pushFeed('Add wood or coal before lighting.');
      return;
    }
    st.lit = !st.lit;
    this.audio.playWeaponCycle('bolt');
    this.syncCookingStationMp(st);
    this.emitHud();
  }

  addFuelToCookingStation(key: string, kind: 'wood' | 'coal' = 'wood'): void {
    const st = this.cookingStations.get(key);
    if (!st) return;
    if (this.playMode !== 'creative') {
      if (kind === 'coal' && (this.pouch.coal ?? 0) > 0) this.pouch.coal -= 1;
      else if ((this.pouch.wood ?? 0) > 0) this.pouch.wood -= 1;
      else if ((this.pouch.sticks ?? 0) > 0) this.pouch.sticks -= 1;
      else {
        this.pushFeed('No wood, sticks, or coal in pouch.');
        return;
      }
    }
    const addSec = kind === 'coal' ? 240 : 120;
    st.fuelSec = Math.min(st.maxFuelSec, st.fuelSec + addSec);
    if (!st.lit) st.lit = true;
    this.audio.playGatherChime();
    this.syncCookingStationMp(st);
    this.emitHud();
  }

  equipCookwareToCookingStation(key: string, invSlotIdx: number): void {
    const st = this.cookingStations.get(key);
    const item = this.inventory.slots[invSlotIdx];
    if (!st || !item || !item.cookwareId) return;
    const prev = st.cookwareId;
    st.cookwareId = item.cookwareId;
    item.quantity -= 1;
    if (item.quantity <= 0) this.inventory.slots[invSlotIdx] = null;
    if (prev) this.addItemOrDrop(makeCookwareInventoryItem(prev));
    this.audio.playGatherChime();
    this.pushFeed(`Placed ${COOKWARE_REGISTRY[st.cookwareId].name} on heat.`);
    this.syncCookingStationMp(st);
    this.emitHud();
  }

  addWaterToCookingStation(key: string, invSlotIdx?: number): void {
    const st = this.cookingStations.get(key);
    if (!st) return;
    if (!st.cookwareId || !COOKWARE_REGISTRY[st.cookwareId].canBoilWater) {
      this.pushFeed('Place a Cooking Pot or Tin Can Pot on the fire to boil water.');
      return;
    }
    let idx = invSlotIdx ?? -1;
    if (idx < 0) {
      idx = this.inventory.slots.findIndex((s) => s && (s.effectKind === 'murky_water' || s.effectKind === 'water_bottle'));
    }
    if (idx < 0 && this.playMode !== 'creative') {
      this.pushFeed('Need a Murky Water bottle or Water Bottle in backpack.');
      return;
    }
    if (idx >= 0) {
      const it = this.inventory.slots[idx]!;
      it.quantity -= 1;
      if (it.quantity <= 0) this.inventory.slots[idx] = null;
      this.addItemOrDrop(makeMedicalInventoryItem('empty_bottle', 1));
    }
    st.waterLevel01 = Math.min(1, st.waterLevel01 + 0.5);
    st.waterBoiled = false;
    this.audio.playGatherChime();
    this.pushFeed('Poured water into cookware — let it boil before collecting.');
    this.syncCookingStationMp(st);
    this.emitHud();
  }

  collectWaterFromCookingStation(key: string): void {
    const st = this.cookingStations.get(key);
    if (!st || st.waterLevel01 < 0.45) return;
    if (this.playMode !== 'creative') {
      const bottleIdx = this.inventory.slots.findIndex((s) => s && s.effectKind === 'empty_bottle');
      if (bottleIdx < 0) {
        this.pushFeed('Need an Empty Bottle in backpack to collect water.');
        return;
      }
      const bottle = this.inventory.slots[bottleIdx]!;
      bottle.quantity -= 1;
      if (bottle.quantity <= 0) this.inventory.slots[bottleIdx] = null;
    }
    st.waterLevel01 = Math.max(0, st.waterLevel01 - 0.5);
    this.addItemOrDrop(makeMedicalInventoryItem(st.waterBoiled ? 'water_bottle' : 'murky_water', 1));
    if (st.waterLevel01 < 0.05) st.waterBoiled = false;
    this.audio.playGatherChime();
    this.pushFeed(st.waterBoiled ? 'Filled bottle with purified boiled water!' : 'Collected unboiled water.');
    this.syncCookingStationMp(st);
    this.emitHud();
  }

  addItemToCookingStation(key: string, invSlotIdx: number): void {
    const st = this.cookingStations.get(key);
    const item = this.inventory.slots[invSlotIdx];
    if (!st || !item) return;
    if (item.category === 'cookware' && item.cookwareId) {
      this.equipCookwareToCookingStation(key, invSlotIdx);
      return;
    }
    const freeIdx = st.slots.findIndex((s) => s === null);
    if (freeIdx < 0) {
      this.pushFeed('Cooking grate is full — pull cooked food off first.');
      return;
    }
    let foodKey: string | null = item.foodItemKey ?? null;
    if (!foodKey) {
      if (item.effectKind === 'raw_venison') foodKey = 'raw_venison';
      else if (item.effectKind === 'raw_poultry') foodKey = 'raw_poultry';
      else if (item.effectKind === 'huckleberries') foodKey = 'huckleberries';
      else if (item.effectKind === 'ration') foodKey = 'ration_can';
      else if (item.effectKind === 'murky_water') foodKey = 'murky_water';
      else if (item.effectKind === 'cooked_meat') foodKey = 'cooked_meat';
      else if (item.effectKind === 'roast_elk_steak') foodKey = 'roast_elk_steak';
      else if (item.effectKind === 'bear_medallion') foodKey = 'bear_medallion';
      else if (item.effectKind === 'smoked_rabbit') foodKey = 'smoked_rabbit';
      else if (item.effectKind === 'venison_stew') foodKey = 'venison_stew';
      else if (item.effectKind === 'lions_mane_mushroom') foodKey = 'lions_mane';
      else if (item.effectKind === 'reishi_mushroom') foodKey = 'reishi';
      else if (item.effectKind === 'amanita_mushroom') foodKey = 'amanita';
      else if (item.effectKind === 'psilocybin_mushroom' || item.resourceKey === 'mushrooms') foodKey = 'raw_mushrooms';
    }
    if (!foodKey || !FOOD_COOK_PROFILES[foodKey]) {
      this.pushFeed('That item cannot be cooked over a fire.');
      return;
    }
    const newSlot = createCookingSlotItem(foodKey, {
      doneness: item.foodDoneness,
      freshness: item.foodFreshness,
      progress: item.foodProgress,
      salted: item.foodSalted,
      fatAdded: item.foodFatAdded,
      smoked: item.foodSmoked,
      ageHours: item.foodAgeHours,
    });
    if (item.foodDoneness === 'cooked' || item.foodDoneness === 'crispy' || item.foodDoneness === 'burnt') {
      (newSlot as typeof newSlot & { _alreadyAwardedXp?: boolean })._alreadyAwardedXp = true;
    }
    st.slots[freeIdx] = newSlot;
    item.quantity -= 1;
    if (item.quantity <= 0) this.inventory.slots[invSlotIdx] = null;
    this.audio.playGatherChime();
    this.syncCookingStationMp(st);
    this.emitHud();
  }

  takeFromCookingStation(key: string, slotIdx: number): void {
    const st = this.cookingStations.get(key);
    const slot = st?.slots[slotIdx];
    if (!st || !slot) return;
    st.slots[slotIdx] = null;
    if (slot.itemKey === 'murky_water') {
      this.addItemOrDrop(makeMedicalInventoryItem(slot.purified ? 'water_bottle' : 'murky_water', 1));
    } else {
      this.addItemOrDrop(
        makeFoodInventoryItem(slot.itemKey, 1, {
          doneness: slot.doneness,
          freshness: slot.freshness,
          progress: slot.progress,
          tempC: slot.tempC,
          purified: slot.purified,
          salted: slot.salted,
          fatAdded: slot.fatAdded,
          smoked: slot.smoked,
          ageHours: slot.ageHours,
        }),
      );
    }
    const alreadyAwarded = Boolean((slot as typeof slot & { _alreadyAwardedXp?: boolean })._alreadyAwardedXp);
    if (!alreadyAwarded && (slot.doneness === 'cooked' || slot.doneness === 'crispy')) {
      addSkillXp(this.skills, 'cooking', 16);
    }
    this.audio.playGatherChime();
    this.pushFeed(`Removed ${DONENESS_LABELS[slot.doneness]} ${slot.label}.`);
    this.syncCookingStationMp(st);
    this.emitHud();
  }

  toggleCookingSlotFat(key: string, slotIdx: number): void {
    const st = this.cookingStations.get(key);
    const slot = st?.slots[slotIdx];
    if (!st || !slot || slot.fatAdded) return;
    if (this.playMode !== 'creative' && (this.pouch.fat ?? 0) <= 0) {
      this.pushFeed('No rendered animal fat in pouch.');
      return;
    }
    if (this.playMode !== 'creative') this.pouch.fat -= 1;
    slot.fatAdded = true;
    this.pushFeed(`Added rendered fat to ${slot.label} (+calories, faster sear).`);
    this.syncCookingStationMp(st);
    this.emitHud();
  }

  toggleCookingSlotSalt(key: string, slotIdx: number): void {
    const st = this.cookingStations.get(key);
    const slot = st?.slots[slotIdx];
    if (!st || !slot || slot.salted) return;
    slot.salted = true;
    this.pushFeed(`Salted & cured ${slot.label} (slows spoilage 3x).`);
    this.syncCookingStationMp(st);
    this.emitHud();
  }

  jumpToCookingCraftTab(): void {
    this.activeCookingStationKey = null;
    this.preferredDrawerTab = 'crafting';
    this.onModalAction?.('toggle_drawer');
    this.emitHud();
  }

  private soundsAgeTick(dt: number): number {
    for (let i = this.soundStimuli.length - 1; i >= 0; i--) {
      this.soundStimuli[i].age += dt;
      if (this.soundStimuli[i].age > 2.5) this.soundStimuli.splice(i, 1);
    }
    for (let i = this.scentNodes.length - 1; i >= 0; i--) {
      this.scentNodes[i].age += dt;
      if (this.scentNodes[i].age > 18) this.scentNodes.splice(i, 1);
    }
    return -1;
  }

  private handleInfectedKilled(inf: InfectedEntity): void {
    this.kills += 1;
    // Heavy satisfying arterial gore burst + low dark pooling droplets
    const impX = inf.deathImpulseX ?? 0;
    const impZ = inf.deathImpulseZ ?? 0;
    this.spawnBloodSplatterBurst(inf.x, inf.y + 0.95, inf.z, impX || (Math.random() - 0.5), 0.25, impZ || (Math.random() - 0.5), 24);
    this.spawnParticles(inf.x, inf.y + 0.92, inf.z, 26, 0x8a1410, 4.4, 0.095);
    this.spawnParticles(inf.x, inf.y + 0.45, inf.z, 20, 0x4b0b09, 2.8, 0.12);
    this.spawnParticles(inf.x, inf.y + 1.05, inf.z, 7, 0xb8a894, 3.2, 0.055);
    const poolFloorY = this.world.getSupportFloorY(inf.x, inf.y + 0.45, inf.z, 0.14, 2.6);
    if (poolFloorY !== null) {
      this.decalManager.spawnBloodDecal(inf.x, poolFloorY, inf.z, 0, 1, 0, 0.92 + Math.random() * 0.34);
    }
    const zSkill = addSkillXp(this.skills, 'zombies', 28);
    if (zSkill.leveledUp) this.pushFeed(`${zSkill.skillLabel} Lv.${zSkill.newLevel}!`);
    if (this.activeTownDefense && this.activeTownDefense.status === 'active') {
      const dx = inf.x - this.activeTownDefense.centerX;
      const dz = inf.z - this.activeTownDefense.centerZ;
      if (dx * dx + dz * dz <= this.activeTownDefense.radiusM * this.activeTownDefense.radiusM) {
        this.activeTownDefense.killsByPlayer += 1;
      }
    }
    this.pushFeed(`Downed ${inf.archetype.replace(/_/g, ' ')} — [F] loot corpse.`);
  }

  private handleRaiderKilled(r: RaiderEntity): void {
    this.kills += 1;
    addSkillXp(this.skills, 'zombies', 45);
    for (const q of this.quests) {
      if (q.status === 'active' && q.kind === 'clear_raiders') {
        q.currentCount = Math.min(q.targetCount, q.currentCount + 1);
      }
    }
    if (this.activeTownDefense && this.activeTownDefense.status === 'active') {
      const dx = r.x - this.activeTownDefense.centerX;
      const dz = r.z - this.activeTownDefense.centerZ;
      if (dx * dx + dz * dz <= this.activeTownDefense.radiusM * this.activeTownDefense.radiusM) {
        this.activeTownDefense.killsByPlayer += 1;
      }
    }
    this.pushFeed(`Defeated ${r.name} — aim & press [F] to loot EFT gear!`);
  }

  private detectNearbyWorkbench(): WorkstationKind | null {
    const pvx = Math.floor(this.player.x / VOXEL_SIZE);
    const pvy = Math.floor((this.player.y + 0.5) / VOXEL_SIZE);
    const pvz = Math.floor(this.player.z / VOXEL_SIZE);
    let bestKind: WorkstationKind | null = null;
    let bestDistSq = 3.8 * 3.8;
    // Sphere-pruned voxel scan eliminates ~40% of wasted corner getBlock() lookups
    const maxRvSq = 60;
    for (let dy = -2; dy <= 3; dy++) {
      const dySq = dy * dy;
      for (let dz = -7; dz <= 7; dz++) {
        const dyzSq = dySq + dz * dz;
        if (dyzSq > maxRvSq) continue;
        for (let dx = -7; dx <= 7; dx++) {
          if (dyzSq + dx * dx > maxRvSq) continue;
          const tr = getBlockTrait(this.world.getBlock(pvx + dx, pvy + dy, pvz + dz));
          if (!tr?.workstationKind) continue;
          const wx = (pvx + dx + 0.5) * VOXEL_SIZE;
          const wy = (pvy + dy + 0.5) * VOXEL_SIZE;
          const wz = (pvz + dz + 0.5) * VOXEL_SIZE;
          const dSq =
            (wx - this.player.x) * (wx - this.player.x) +
            (wy - (this.player.y + 0.9)) * (wy - (this.player.y + 0.9)) +
            (wz - this.player.z) * (wz - this.player.z);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestKind = tr.workstationKind;
          }
        }
      }
    }
    return bestKind;
  }

  private updateDiscoveryAroundPlayer(silent = false): void {
    if (!silent && (this.mode !== 'playing' || this.mpStagingActive)) return;
    const cellX = Math.floor(this.player.x / 16);
    const cellZ = Math.floor(this.player.z / 16);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        this.discoveredCells.add(`${cellX + dx},${cellZ + dz}`);
      }
    }
    for (let idx = 0; idx < this.genWorld.pois.length; idx++) {
      const pid = `poi_${idx}`;
      if (this.discoveredPoiIds.has(pid)) continue;
      const poi = this.genWorld.pois[idx];
      const dx = poi.x - this.player.x;
      const dz = poi.z - this.player.z;
      const distSq = dx * dx + dz * dz;
      // Shortened structure discovery radius; Vault Bunkers only reveal when finding the vault entrance!
      let radius = 16;
      if (poi.kind === 'vault') {
        radius = 8.5;
      } else if (poi.kind === 'town' || poi.kind === 'suburb' || poi.kind === 'trailer_park' || poi.kind === 'checkpoint') {
        radius = 22;
      } else if (poi.kind === 'crash') {
        radius = 18;
      }
      if (distSq < radius * radius) {
        this.discoveredPoiIds.add(pid);
        if (!silent) {
          this.discoveryBannerState = {
            title: poi.name,
            role: poi.role,
            kind: poi.kind,
            timer: 4.5,
            maxTimer: 4.5,
          };
          this.audio.playDiscoverySparkle();
          this.pushFeed(`Discovered ${poi.name}!`);
        }
      }
    }
  }

  // =========================================================================
  // Meshing, Lights, Particles & Debris Helpers
  // =========================================================================

  private clearMeshes(): void {
    for (const key of Array.from(this.subchunkMeshes.keys())) {
      this.removeSubchunkMeshes(key);
    }
    for (const grp of this.debrisMeshes.values()) {
      this.debrisGroup.remove(grp);
    }
    this.debrisMeshes.clear();
    for (const l of this.worldLightPool) {
      l.intensity = 0;
      l.position.set(0, -200, 0);
    }
    this.activeWorldLightCount = 0;
    this.campfireCache.length = 0;
    this.activeCampfireKitPos = null;
    this.lastCampfireCount = -1;
    this.stopMultiplayerParachute(false);
    this.stuckArrows.clear();
  }

  private removeSubchunkMeshes(key: number): void {
    const b = this.subchunkMeshes.get(key);
    if (!b) return;
    const cx = Math.floor(b.centerX / (SUBCHUNK_SIZE * VOXEL_SIZE));
    const cz = Math.floor(b.centerZ / (SUBCHUNK_SIZE * VOXEL_SIZE));
    this.doorRenderer?.evictColumn(cx, cz);
    for (const m of [b.solid, b.cutout, b.glass, b.water]) {
      if (m) {
        this.terrainGroup.remove(m);
        m.geometry.dispose();
      }
    }
    this.subchunkMeshes.delete(key);
  }

  private remeshSingleSubchunk(k: number): void {
    const sc = this.world.chunkMap.get(k);
    if (!sc || (sc.isHomogeneous() && sc.uniformBlockId === BLOCK_IDS.AIR)) {
      this.removeSubchunkMeshes(k);
      this.world.dirtyKeys.delete(k);
      return;
    }
    const geos = buildSubchunkGeometry(
      this.world,
      sc,
      this.wytexArchive,
      this.climate.surfaceWetness,
      this.climate.surfaceSnowDust,
      this.settings.leafQuality ?? 'high',
    );
    const centerX = (sc.cx + 0.5) * SUBCHUNK_SIZE * VOXEL_SIZE;
    const centerZ = (sc.cz + 0.5) * SUBCHUNK_SIZE * VOXEL_SIZE;
    const px = this.player ? this.player.x : centerX;
    const pz = this.player ? this.player.z : centerZ;
    const distSq = (centerX - px) ** 2 + (centerZ - pz) ** 2;
    const shadowCacheKey = `${this.settings.shadowQuality}:${this.settings.shadowDistance ?? 120}`;
    if (this.cachedShadowCfgKey !== shadowCacheKey || !this.cachedShadowCfg) {
      this.cachedShadowCfgKey = shadowCacheKey;
      this.cachedShadowCfg = resolveShadowConfig(this.settings.shadowQuality, this.settings.shadowDistance);
    }
    if (this.cachedLeafCfgKey !== this.settings.leafQuality || !this.cachedLeafCfg) {
      this.cachedLeafCfgKey = this.settings.leafQuality;
      this.cachedLeafCfg = resolveLeafConfig(this.settings.leafQuality);
    }
    const shadowCfg = this.cachedShadowCfg;
    const leafCfg = this.cachedLeafCfg;
    const effectiveCutoutDistSq = Math.min(shadowCfg.cutoutDistSq, leafCfg.cutoutShadowDistCapSq);
    const allowCutoutShadow =
      !this.isSoftwareGl && shadowCfg.enabled && effectiveCutoutDistSq > 0 && distSq <= effectiveCutoutDistSq;

    const hadBundle = this.subchunkMeshes.has(k);
    let bundle = this.subchunkMeshes.get(k);
    if (!bundle) {
      bundle = { centerX, centerZ };
      this.subchunkMeshes.set(k, bundle);
    } else {
      bundle.centerX = centerX;
      bundle.centerZ = centerZ;
    }
    const targetBundle: SubchunkMeshBundle = bundle;

    const swapSlot = (
      slot: 'solid' | 'cutout' | 'glass' | 'water',
      geo: THREE.BufferGeometry | null,
      mat: THREE.Material,
      castShadow: boolean,
      receiveShadow: boolean,
      renderOrder: number,
    ) => {
      const existing = targetBundle[slot];
      if (!geo) {
        if (existing) {
          this.terrainGroup.remove(existing);
          existing.geometry.dispose();
          delete targetBundle[slot];
        }
        return;
      }
      if (existing) {
        const oldGeo = existing.geometry;
        existing.geometry = geo;
        existing.castShadow = castShadow;
        existing.receiveShadow = receiveShadow;
        oldGeo.dispose();
      } else {
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = castShadow;
        m.receiveShadow = receiveShadow;
        m.renderOrder = renderOrder;
        this.terrainGroup.add(m);
        targetBundle[slot] = m;
      }
    };

    const py = this.player ? this.player.y : 22;
    const allowSolidShadow =
      !this.isSoftwareGl &&
      shadowCfg.enabled &&
      distSq <= shadowCfg.solidDistSq &&
      !(py > 18 && sc.cy <= 1);
    swapSlot('solid', geos.solidGeo, this.wytexGpu.solidMaterial, allowSolidShadow, true, 0);
    swapSlot('cutout', geos.cutoutGeo, this.wytexGpu.cutoutMaterial, allowCutoutShadow, true, 0);
    swapSlot('glass', geos.glassGeo, this.wytexGpu.glassMaterial, false, false, 2);
    swapSlot('water', geos.waterGeo, this.wytexGpu.waterMaterial, false, true, 1);

    if (!targetBundle.solid && !targetBundle.cutout && !targetBundle.glass && !targetBundle.water) {
      this.subchunkMeshes.delete(k);
    }
    sc.dirty = false;
    this.world.dirtyKeys.delete(k);
    this.chunkRebuildsThisFrame++;
    this.propsVisDirty = true;
  }

  private getPooledDirtyCandidate(poolIndex: number, key: number, distSq: number): { key: number; distSq: number } {
    let entry = this.dirtyCandidatePool[poolIndex];
    if (!entry) {
      entry = { key, distSq };
      this.dirtyCandidatePool.push(entry);
    } else {
      entry.key = key;
      entry.distSq = distSq;
    }
    return entry;
  }

  private remeshNearbyPlayableChunks(radiusMeters: number): void {
    if (this.world.dirtyKeys.size === 0) return;
    const px = this.player ? this.player.x : 0;
    const py = this.player ? this.player.y : 22;
    const pz = this.player ? this.player.z : 0;
    const maxDistSq = radiusMeters * radiusMeters;
    const scratch = this.dirtySortScratch;
    scratch.length = 0;
    let poolIdx = 0;
    for (const k of this.world.dirtyKeys) {
      const sc = this.world.chunkMap.get(k);
      if (!sc) {
        this.world.dirtyKeys.delete(k);
        continue;
      }
      const distSq = (sc.cx * 8 + 4 - px) ** 2 + (sc.cz * 8 + 4 - pz) ** 2;
      if (distSq > maxDistSq) continue;
      if (py > 18 && sc.cy <= 1 && distSq > 20 * 20) continue;
      scratch.push(this.getPooledDirtyCandidate(poolIdx++, k, distSq));
    }
    scratch.sort(compareDirtyCandidates);
    for (let i = 0; i < scratch.length; i++) {
      this.remeshSingleSubchunk(scratch[i].key);
    }
  }

  private remeshDirtySubchunksBudgeted(maxCount = 2, maxMs = 4.2): void {
    if (this.world.dirtyKeys.size === 0) return;
    const startMs = performance.now();
    const px = this.player ? this.player.x : 0;
    const py = this.player ? this.player.y : 22;
    const pz = this.player ? this.player.z : 0;
    const loadR = Math.max(4, Math.min(24, Math.round(this.settings.renderDistanceChunks ?? 6)));
    const loadMeters = (loadR + 1.5) * SUBCHUNK_SIZE * VOXEL_SIZE;
    const maxDistSq = this.isSoftwareGl ? 54 * 54 : Math.max(78, loadMeters) ** 2;
    const frameConstrained = this.isSoftwareGl || this.frameMsAvg > 16.5;
    const backlogBoost = !frameConstrained && this.world.dirtyKeys.size > 16 ? 2 : 0;
    const effectiveMaxCount = frameConstrained ? 1 : maxCount + backlogBoost;
    const effectiveMaxMs = frameConstrained ? Math.min(maxMs, 2.0) : maxMs + (backlogBoost > 0 ? 1.8 : 0);
    const dirtySize = this.world.dirtyKeys.size;
    const needResort =
      this.dirtyCacheCursor >= this.dirtySortedCache.length ||
      this.simTime - this.lastDirtyCacheTime >= 0.85 ||
      dirtySize > this.lastDirtyCacheSize + 12 ||
      !Number.isFinite(this.lastDirtyCacheX) ||
      (px - this.lastDirtyCacheX) ** 2 + (pz - this.lastDirtyCacheZ) ** 2 > 64;

    if (needResort) {
      this.lastDirtyCacheTime = this.simTime;
      this.lastDirtyCacheX = px;
      this.lastDirtyCacheZ = pz;
      this.dirtyCacheCursor = 0;
      const candidates = this.dirtySortedCache;
      candidates.length = 0;
      let poolIdx = 0;
      for (const k of this.world.dirtyKeys) {
        const sc = this.world.chunkMap.get(k);
        if (!sc) {
          this.world.dirtyKeys.delete(k);
          continue;
        }
        const distSq = (sc.cx * 8 + 4 - px) ** 2 + (sc.cz * 8 + 4 - pz) ** 2;
        if (distSq <= maxDistSq) {
          const deepBonus = py > 18 && sc.cy <= 1 ? 900 : 0;
          candidates.push(this.getPooledDirtyCandidate(poolIdx++, k, distSq + deepBonus));
        }
      }
      candidates.sort(compareDirtyCandidates);
      this.lastDirtyCacheSize = this.world.dirtyKeys.size;
    }

    const candidates = this.dirtySortedCache;
    let built = 0;
    while (this.dirtyCacheCursor < candidates.length) {
      const key = candidates[this.dirtyCacheCursor++].key;
      if (!this.world.dirtyKeys.has(key)) continue;
      this.remeshSingleSubchunk(key);
      built++;
      if (built >= effectiveMaxCount || performance.now() - startMs >= effectiveMaxMs) break;
    }
    this.lastDirtyCacheSize = Math.min(this.lastDirtyCacheSize, this.world.dirtyKeys.size);
  }

  private remeshAllDirtySubchunks(maxBudgetMs = 0): void {
    if (this.world.dirtyKeys.size === 0) return;
    const t0 = maxBudgetMs > 0 ? performance.now() : 0;
    const px = this.player ? this.player.x : 0;
    const py = this.player ? this.player.y : 22;
    const pz = this.player ? this.player.z : 0;
    const loadR = Math.max(4, Math.min(24, Math.round(this.settings.renderDistanceChunks ?? 6)));
    const loadMeters = (loadR + 1.5) * SUBCHUNK_SIZE * VOXEL_SIZE;
    const maxDistSq = this.isSoftwareGl ? 52 * 52 : Math.max(78, loadMeters) ** 2;
    const deepNearSq = this.isSoftwareGl ? 18 * 18 : 26 * 26;
    const keys = this.dirtyKeysScratch;
    keys.length = 0;
    for (const k of this.world.dirtyKeys) keys.push(k);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const sc = this.world.chunkMap.get(k);
      if (!sc) {
        this.world.dirtyKeys.delete(k);
        continue;
      }
      const distSq = (sc.cx * 8 + 4 - px) ** 2 + (sc.cz * 8 + 4 - pz) ** 2;
      if (distSq > maxDistSq) continue;
      // On surface startup, defer far-away deep underground cave layers (cy<=1) until player approaches/descends
      if (py > 18 && sc.cy <= 1 && distSq > deepNearSq) continue;
      this.remeshSingleSubchunk(k);
      if (maxBudgetMs > 0 && performance.now() - t0 >= maxBudgetMs) break;
    }
  }

  private syncWorldPointLights(_force = false): void {
    if (!this.genWorld || !this.world || this.worldLightPool.length === 0) return;
    const px = this.mode === 'title' ? this.genWorld.crashBeacon.x : this.player ? this.player.x : 0;
    const py = this.mode === 'title' ? this.genWorld.crashBeacon.y : this.player ? this.player.y : 20;
    const pz = this.mode === 'title' ? this.genWorld.crashBeacon.z : this.player ? this.player.z : 0;
    const maxLights = this.getPresetConfig(this.settings.graphicsPreset).maxWorldLights;
    const candidates = this.worldLightCandidatesScratch;
    let candCount = 0;
    const pushCand = (x: number, y: number, z: number, color: number, intensity: number, dist: number, dSq: number) => {
      if (candCount < candidates.length) {
        const slot = candidates[candCount];
        slot.x = x; slot.y = y; slot.z = z; slot.color = color; slot.intensity = intensity; slot.dist = dist; slot.dSq = dSq;
      } else {
        candidates.push({ x, y, z, color, intensity, dist, dSq });
      }
      candCount++;
    };
    const maxRangeSq = 36 * 36;

    for (let i = 0; i < this.world.campfireVoxels.length; i++) {
      const cf = this.world.campfireVoxels[i];
      const lx = (cf.vx + 0.5) * VOXEL_SIZE;
      const ly = (cf.vy + 1.2) * VOXEL_SIZE;
      const lz = (cf.vz + 0.5) * VOXEL_SIZE;
      const dx = lx - px;
      const dy = ly - py;
      const dz = lz - pz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq <= maxRangeSq) pushCand(lx, ly, lz, 0xf5a24a, 1.45, 11.5, dSq);
    }
    const isVerticallyBlocked = (lx: number, ly: number, lz: number): boolean => {
      if (!this.world) return false;
      const diffY = py - ly;
      if (Math.abs(diffY) < 2.2) return false;
      const vx = Math.floor(lx / VOXEL_SIZE);
      const vz = Math.floor(lz / VOXEL_SIZE);
      const vyA = Math.floor(Math.min(ly, py) / VOXEL_SIZE) + 1;
      const vyB = Math.floor(Math.max(ly, py) / VOXEL_SIZE) - 1;
      for (let vy = vyA; vy <= vyB; vy++) {
        if (this.world.isSolid(vx, vy, vz)) return true;
      }
      return false;
    };
    for (let i = 0; i < this.genWorld.ghoulCaves.length; i++) {
      const cave = this.genWorld.ghoulCaves[i];
      const ly = cave.y + 1.2;
      const dx = cave.x - px;
      const dy = ly - py;
      const dz = cave.z - pz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > maxRangeSq) continue;
      if (py - ly > 2.2 && isVerticallyBlocked(cave.x, ly, cave.z)) continue;
      pushCand(cave.x, ly, cave.z, 0x5ee05c, 0.85, 7.0, dSq);
    }
    const isNightLight = this.climate.timeOfDayHours < 6.0 || this.climate.timeOfDayHours >= 19.2;
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      if (p.kind !== 'street_lamp' || !isNightLight || p.meta !== 'npc_town') continue;
      const dx = p.x - px;
      const dy = p.y + 3.2 - py;
      const dz = p.z - pz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq <= maxRangeSq) pushCand(p.x, p.y + 3.2, p.z, 0xffb963, 1.50, 14, dSq);
    }
    for (let i = 0; i < this.nightCeilingLights.length; i++) {
      const nl = this.nightCeilingLights[i];
      const isUnderground = nl.y < 16.5;
      if (!isNightLight && !isUnderground) continue;
      const dx = nl.x - px;
      const dy = nl.y - py;
      const dz = nl.z - pz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > maxRangeSq) continue;
      if (isUnderground && isVerticallyBlocked(nl.x, nl.y, nl.z)) continue;
      pushCand(nl.x, nl.y - 0.35, nl.z, isUnderground ? 0xcfe8ff : 0xffdfab, isUnderground ? 1.05 : 1.25, isUnderground ? 8.0 : 10.5, dSq);
    }

    // Insertion-sort only top maxLights closest entries in O(candCount * maxLights) without mutating pool tail
    for (let i = 0; i < Math.min(maxLights, candCount); i++) {
      let best = i;
      for (let j = i + 1; j < candCount; j++) {
        if (candidates[j].dSq < candidates[best].dSq) best = j;
      }
      if (best !== i) {
        const tmp = candidates[i];
        candidates[i] = candidates[best];
        candidates[best] = tmp;
      }
    }
    let active = 0;
    for (let i = 0; i < this.worldLightPool.length; i++) {
      const pl = this.worldLightPool[i];
      const c = i < maxLights && i < candCount ? candidates[i] : undefined;
      if (c) {
        pl.position.set(c.x, c.y, c.z);
        pl.color.setHex(c.color);
        pl.intensity = c.intensity;
        pl.distance = c.dist;
        active++;
      } else {
        pl.intensity = 0;
      }
    }
    this.activeWorldLightCount = active;
  }

  private syncCampfireMeshes(force = false, dt = 0.016): void {
    this.campfireCacheAccum += dt;
    const countChanged = this.world.campfireVoxels.length !== this.lastCampfireCount;
    if (force || this.campfireCacheAccum >= 0.5 || countChanged) {
      this.campfireCacheAccum = 0;
      this.lastCampfireCount = this.world.campfireVoxels.length;
      this.campfireCache.length = 0;
      for (let i = 0; i < this.world.campfireVoxels.length; i++) {
        const c = this.world.campfireVoxels[i];
        if (this.world.getBlock(c.vx, c.vy, c.vz) === BLOCK_IDS.CAMPFIRE_HEARTH) {
          this.campfireCache.push({
            key: `${c.vx},${c.vy},${c.vz}`,
            x: (c.vx + 0.5) * VOXEL_SIZE,
            y: c.vy * VOXEL_SIZE,
            z: (c.vz + 0.5) * VOXEL_SIZE,
          });
        }
      }
    }
    if (this.campfireCache.length > 0 || countChanged || force) {
      this.propsRenderer.syncCampfires(this.campfireCache, this.simTime);
    }
  }

  private updateToneMappingExposure(dt: number): void {
    const h = this.climate.timeOfDayHours;
    const isDarkPreset = this.climate.preset === 'night' || this.climate.preset === 'full_moon';
    const isDaytime = !isDarkPreset && h >= 7.5 && h <= 17.5;
    const target = isDaytime
      ? (this.climate.preset === 'blizzard' || this.climate.preset === 'fog' ? 1.02 : 1.10)
      : (isDarkPreset || h < 5.5 || h >= 20 ? 0.90 : 1.00);
    this.renderer.toneMappingExposure += (target - this.renderer.toneMappingExposure) * Math.min(1, dt * 2.5);
  }

  private getTileBoxGeometry(tileId: number): THREE.BoxGeometry {
    const cached = this.debrisBoxGeoCache.get(tileId);
    if (cached) return cached;
    const geo = new THREE.BoxGeometry(VOXEL_SIZE, VOXEL_SIZE, VOXEL_SIZE);
    const col = tileId % ATLAS_COLS;
    const row = Math.floor(tileId / ATLAS_COLS);
    const uStep = 1 / ATLAS_COLS;
    const vStep = 1 / ATLAS_ROWS;
    const pad = 0.0012;
    const u0 = col * uStep + pad;
    const u1 = (col + 1) * uStep - pad;
    const v0 = (ATLAS_ROWS - 1 - row) * vStep + pad;
    const v1 = (ATLAS_ROWS - row) * vStep - pad;
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const lu = uv.getX(i);
      const lv = uv.getY(i);
      uv.setXY(i, u0 + lu * (u1 - u0), v0 + lv * (v1 - v0));
    }
    uv.needsUpdate = true;
    this.debrisBoxGeoCache.set(tileId, geo);
    return geo;
  }

  private spawnDebrisMeshes(bodies: DetachedCompoundBody[]): void {
    for (const b of bodies) {
      const grp = new THREE.Group();
      const geo = buildDetachedBodyGeometry(
        b.cells.map((rel) => ({
          lx: Math.round(rel.rx / VOXEL_SIZE),
          ly: Math.round(rel.ry / VOXEL_SIZE),
          lz: Math.round(rel.rz / VOXEL_SIZE),
          blockId: rel.blockId,
        })),
      );
      if (geo) {
        const m = new THREE.Mesh(geo, this.wytexGpu.debrisMaterial);
        m.castShadow = !this.isSoftwareGl;
        m.receiveShadow = true;
        grp.add(m);
      } else {
        for (const rel of b.cells) {
          const tileId = getBlockTrait(rel.blockId)?.wytexTileId ?? 0;
          const m = new THREE.Mesh(this.getTileBoxGeometry(tileId), this.wytexGpu.debrisMaterial);
          m.position.set(rel.rx, rel.ry, rel.rz);
          grp.add(m);
        }
      }
      grp.position.set(b.cx, b.cy, b.cz);
      this.debrisGroup.add(grp);
      this.debrisMeshes.set(b.id, grp);
    }
  }

  private pushAttackIndicator(bearingDeg: number, isNearMiss: boolean): void {
    if (this.settings.showDamageIndicators === false) return;
    const maxTtl = isNearMiss ? 1.15 : 1.55;
    this.attackIndicators.push({
      id: this.nextAttackIndicatorId++,
      bearingDeg,
      alpha: isNearMiss ? 0.65 : 0.85,
      isNearMiss,
      ttl: maxTtl,
      maxTtl,
    });
    if (this.attackIndicators.length > 6) this.attackIndicators.shift();
  }

  private spawnMaterialBurst(
    x: number,
    y: number,
    z: number,
    kind: keyof typeof MATERIAL_IMPACT_SPECS,
    mode: 'bullet' | 'melee' | 'break' | 'place',
  ): void {
    const spec = MATERIAL_IMPACT_SPECS[kind];
    const count =
      mode === 'break'
        ? spec.breakParticleCount
        : mode === 'melee'
          ? spec.meleeParticleCount
          : mode === 'place'
            ? spec.placeParticleCount
            : spec.bulletParticleCount;
    const speed = mode === 'break' ? spec.particleSpeed * 1.18 : mode === 'place' ? spec.particleSpeed * 0.5 : spec.particleSpeed;
    const size = mode === 'break' ? spec.particleSize * 1.3 : mode === 'place' ? spec.particleSize * 0.85 : spec.particleSize;
    const half = Math.ceil(count * 0.6);
    this.spawnParticles(x, y, z, half, spec.primaryColor, speed, size);
    if (count - half > 0) {
      this.spawnParticles(x, y, z, count - half, spec.secondaryColor, speed * 0.85, size * 0.82);
    }
    if (spec.hasSparks && spec.sparkColor !== undefined && (mode === 'bullet' || mode === 'melee')) {
      this.spawnParticles(x, y, z, spec.sparkCount, spec.sparkColor, speed * 1.38, 0.032);
    }
  }

  private spawnWoodChipBurstAt(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    blockId: number,
    mode: 'bullet' | 'melee',
  ): void {
    const pal = resolveWoodChipPalette(blockId);
    if (!pal) {
      this.spawnMaterialBurst(x, y, z, 'wood', mode);
      return;
    }
    const chipCount = mode === 'bullet' ? 6 : 5;
    const dustCount = mode === 'bullet' ? 2 : 1;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    const ux = nx / nLen;
    const uy = ny / nLen;
    const uz = nz / nLen;
    // Flat elongated bark flakes (slightly wider) vs crisp narrow wood/plank splinters
    const speedBase = mode === 'bullet' ? 2.15 : 1.7;
    for (let i = 0; i < chipCount; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const isOuter = i < Math.ceil(chipCount * 0.55);
      const spread = 0.68;
      p.active = true;
      p.x = x + ux * 0.025 + (Math.random() - 0.5) * 0.05;
      p.y = y + uy * 0.025 + (Math.random() - 0.5) * 0.05;
      p.z = z + uz * 0.025 + (Math.random() - 0.5) * 0.05;
      const spd = speedBase * (0.72 + Math.random() * 0.65);
      p.vx = (ux + (Math.random() - 0.5) * spread * 2) * spd;
      p.vy = (uy * 0.75 + 0.42 + (Math.random() - 0.3) * 0.65) * spd;
      p.vz = (uz + (Math.random() - 0.5) * spread * 2) * spd;
      p.life = 0;
      p.maxLife = 0.42 + Math.random() * 0.34;
      p.size = pal.isBark ? 0.044 + Math.random() * 0.018 : 0.038 + Math.random() * 0.016;
      p.gravity = 10.2;
      p.colorHex = isOuter ? pal.outerColor : pal.innerColor;
      p.aspectX = pal.isBark ? 1.35 : 1.85;
      p.aspectY = pal.isBark ? 0.42 : 0.34;
      p.aspectZ = pal.isBark ? 0.78 : 0.52;
      p.rx = Math.random() * 6.28;
      p.ry = Math.random() * 6.28;
      p.rz = Math.random() * 6.28;
      p.spinX = (Math.random() - 0.5) * 14;
      p.spinY = (Math.random() - 0.5) * 12;
    }
    // Subtle tiny sawdust puff drifting off the impact spot
    for (let i = 0; i < dustCount; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      p.active = true;
      p.x = x + ux * 0.03;
      p.y = y + uy * 0.03;
      p.z = z + uz * 0.03;
      p.vx = (ux + (Math.random() - 0.5) * 0.9) * 0.95;
      p.vy = (uy * 0.5 + 0.35 + Math.random() * 0.4) * 0.85;
      p.vz = (uz + (Math.random() - 0.5) * 0.9) * 0.95;
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.16;
      p.size = 0.026;
      p.gravity = 2.6;
      p.colorHex = pal.dustColor;
      p.aspectX = 1;
      p.aspectY = 1;
      p.aspectZ = 1;
      p.spinX = 0;
      p.spinY = 0;
    }
  }

  private spawnParticles(x: number, y: number, z: number, count: number, colorHex: number, speed = 3.0, size = 0.06): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = (Math.random() - 0.5) * speed * 2;
      p.vy = Math.random() * speed * 1.1;
      p.vz = (Math.random() - 0.5) * speed * 2;
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.45;
      p.size = size;
      p.gravity = 9.5;
      p.colorHex = colorHex;
      p.aspectX = 1;
      p.aspectY = 1;
      p.aspectZ = 1;
      p.spinX = 0;
      p.spinY = 0;
    }
  }

  private scanNearbyWorkbenchesAndLights(): void {
    const pvx = Math.floor(this.player.x / VOXEL_SIZE);
    const pvy = Math.floor(this.player.y / VOXEL_SIZE);
    const pvz = Math.floor(this.player.z / VOXEL_SIZE);
    const radiusChunks = 2; // ~16m around player
    const pcx = Math.floor(pvx / 16);
    const pcz = Math.floor(pvz / 16);
    const pcy = Math.floor(pvy / 16);
    const nextBenches: PlacedWorkbench[] = [];
    const nextLights: Array<{ x: number; y: number; z: number }> = [];
    let sig = '';

    for (let cx = pcx - radiusChunks; cx <= pcx + radiusChunks; cx++) {
      for (let cz = pcz - radiusChunks; cz <= pcz + radiusChunks; cz++) {
        for (let cy = Math.max(0, pcy - 1); cy <= Math.min(7, pcy + 1); cy++) {
          const sc = this.world.getSubchunk(cx, cy, cz);
          if (!sc || sc.isHomogeneous()) continue;
          const bvx = cx * 16;
          const bvy = cy * 16;
          const bvz = cz * 16;
          for (let ly = 0; ly < 16; ly++) {
            for (let lz = 0; lz < 16; lz++) {
              for (let lx = 0; lx < 16; lx++) {
                const bid = sc.getBlock(lx, ly, lz);
                if (bid === BLOCK_IDS.AIR) continue;
                const wk = blockIdToWorkbenchKind(bid);
                if (wk) {
                  const vx = bvx + lx;
                  const vy = bvy + ly;
                  const vz = bvz + lz;
                  const facing = this.world.getBlockFacing(vx, vy, vz) ?? 1;
                  const key = `${vx},${vy},${vz}`;
                  nextBenches.push({ key, vx, vy, vz, kind: wk, facing });
                  sig += `${key}:${wk}:${facing}|`;
                } else if (bid === BLOCK_IDS.FLUORESCENT_LIGHT_BLOCK) {
                  nextLights.push({
                    x: (bvx + lx + 0.5) * VOXEL_SIZE,
                    y: (bvy + ly + 0.25) * VOXEL_SIZE,
                    z: (bvz + lz + 0.5) * VOXEL_SIZE,
                  });
                }
              }
            }
          }
        }
      }
    }

    this.nightCeilingLights = nextLights;
    if (sig !== this.lastWorkbenchSig) {
      this.lastWorkbenchSig = sig;
      this.placedWorkbenches = nextBenches;
      this.workbenchRenderer.sync(this.placedWorkbenches);
      this.syncExtraColliders();
    }
  }

  private syncExtraColliders(): void {
    const baseBoxes = buildPropAndContainerColliders(this.props, this.containers);
    if (this.placedWorkbenches.length > 0) {
      const benchBoxes = WorkbenchSceneRenderer.buildColliders(this.placedWorkbenches);
      for (let i = 0; i < benchBoxes.length; i++) baseBoxes.push(benchBoxes[i]);
    }
    this.world.setExtraColliders(baseBoxes);
    this.world.setLadderZones(buildPropLadderZones(this.props));
  }

  /**
   * Directional blood splatter burst: high-velocity droplets with varied sizes & gravity,
   * a brief dark-red mist puff, and ground + wall decals along the impact trajectory.
   */
  /** Distance-attenuated, subtly stereo-panned wet flesh "gush" impact cue. */
  private playFleshImpact(tx: number, ty: number, tz: number, volume = 1.0): void {
    const dx = tx - this.player.x;
    const dy = ty - (this.player.y + this.player.eyeHeight);
    const dz = tz - this.player.z;
    const dist = Math.hypot(dx, dy, dz);
    const rightX = Math.cos(this.player.yaw);
    const rightZ = -Math.sin(this.player.yaw);
    const pan = dist > 0.25 ? Math.max(-0.75, Math.min(0.75, ((dx * rightX + dz * rightZ) / dist) * 0.72)) : 0;
    this.audio.playImpact('flesh', volume, pan, dist);
  }

  private spawnBloodSplatterBurst(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    count = 12,
  ): void {
    const len = Math.hypot(dirX, dirY, dirZ) || 1;
    const ux = dirX / len;
    const uy = dirY / len;
    const uz = dirZ / len;
    const palette = [0x9e1614, 0x7d100e, 0x5c0a0a, 0x3f0708];

    // High-velocity forward splatter cone + slight back-spray droplets
    const total = Math.max(4, Math.min(24, count));
    for (let i = 0; i < total; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const isBackSpray = i < 2;
      const speed = isBackSpray ? 1.4 + Math.random() * 1.8 : 3.4 + Math.random() * 4.8;
      const spread = isBackSpray ? 0.85 : 0.42;
      const sign = isBackSpray ? -0.65 : 1.0;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.08;
      p.y = y + (Math.random() - 0.5) * 0.08;
      p.z = z + (Math.random() - 0.5) * 0.08;
      p.vx = (ux * sign + (Math.random() - 0.5) * spread * 2) * speed;
      p.vy = (uy * sign + 0.18 + (Math.random() - 0.35) * spread * 1.6) * speed;
      p.vz = (uz * sign + (Math.random() - 0.5) * spread * 2) * speed;
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.34;
      // Varied droplet sizes from fine mist specks to heavy arterial droplets
      p.size = i % 3 === 0 ? 0.075 + Math.random() * 0.025 : 0.032 + Math.random() * 0.032;
      p.gravity = 10.5 + Math.random() * 3.5;
      p.colorHex = palette[i % palette.length];
    }

    // Brief dark-red mist puff sprite(s) from capped pool
    const puffCount = total >= 12 ? 2 : 1;
    for (let m = 0; m < puffCount; m++) {
      const slot = this.bloodMistSlots[this.bloodMistCursor];
      this.bloodMistCursor = (this.bloodMistCursor + 1) % MAX_BLOOD_MIST;
      slot.active = true;
      slot.x = x + ux * (0.08 + m * 0.18);
      slot.y = y + uy * (0.08 + m * 0.18);
      slot.z = z + uz * (0.08 + m * 0.18);
      slot.vx = ux * (0.9 + m * 0.5) + (Math.random() - 0.5) * 0.4;
      slot.vy = 0.28 + Math.random() * 0.35;
      slot.vz = uz * (0.9 + m * 0.5) + (Math.random() - 0.5) * 0.4;
      slot.life = 0;
      slot.maxLife = 0.28 + Math.random() * 0.16;
      slot.baseScale = 0.34 + m * 0.14;
      slot.sprite.position.set(slot.x, slot.y, slot.z);
      slot.sprite.scale.setScalar(slot.baseScale);
      (slot.sprite.material as THREE.SpriteMaterial).opacity = 0.62;
      slot.sprite.visible = true;
    }

    // Wall blood splatter decal along shot vector behind target (up to 4.2m)
    const wallHit = this.world.raycast(x, y, z, ux, uy, uz, 4.2, false);
    if (wallHit && (wallHit.nx !== 0 || wallHit.ny !== 0 || wallHit.nz !== 0)) {
      this.decalManager.spawnBloodDecal(
        wallHit.hitX,
        wallHit.hitY,
        wallHit.hitZ,
        wallHit.nx,
        wallHit.ny,
        wallHit.nz,
        0.58 + Math.min(0.45, total * 0.025),
      );
    }

    // Ground blood splatter shifted forward slightly along impact vector
    const gx = x + ux * (0.35 + Math.random() * 0.55);
    const gz = z + uz * (0.35 + Math.random() * 0.55);
    const bloodFloorY = this.world.getSupportFloorY(gx, y + 0.45, gz, 0.14, 2.8);
    if (bloodFloorY !== null) {
      this.decalManager.spawnBloodDecal(gx, bloodFloorY, gz, 0, 1, 0, 0.48 + Math.random() * 0.26);
    }
  }

  private stepParticles(dt: number): void {
    let any = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      any = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _m4.makeTranslation(0, -999, 0);
        this.particleMesh.setMatrixAt(i, _m4);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const sc = p.size * (1 - p.life / p.maxLife);
      const ax = p.aspectX ?? 1;
      const ay = p.aspectY ?? 1;
      const az = p.aspectZ ?? 1;
      if (p.spinX || p.spinY) {
        p.rx = (p.rx ?? 0) + (p.spinX ?? 0) * dt;
        p.ry = (p.ry ?? 0) + (p.spinY ?? 0) * dt;
        _euler.set(p.rx, p.ry, p.rz ?? 0);
        _q.setFromEuler(_euler);
        _m4.compose(_eye.set(p.x, p.y, p.z), _q, _s.set(sc * ax, sc * ay, sc * az));
      } else {
        _m4.makeTranslation(p.x, p.y, p.z).scale(_s.set(sc * ax, sc * ay, sc * az));
      }
      this.particleMesh.setMatrixAt(i, _m4);
      this.particleMesh.setColorAt(i, _c.setHex(p.colorHex));
    }
    if (any) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    for (let i = 0; i < MAX_BLOOD_MIST; i++) {
      const slot = this.bloodMistSlots[i];
      if (!slot.active) continue;
      slot.life += dt;
      if (slot.life >= slot.maxLife) {
        slot.active = false;
        slot.sprite.visible = false;
        continue;
      }
      const t = slot.life / slot.maxLife;
      slot.x += slot.vx * dt;
      slot.y += slot.vy * dt;
      slot.z += slot.vz * dt;
      slot.vx *= 1 - Math.min(1, dt * 4.5);
      slot.vz *= 1 - Math.min(1, dt * 4.5);
      slot.sprite.position.set(slot.x, slot.y, slot.z);
      slot.sprite.scale.setScalar(slot.baseScale * (1 + t * 1.45));
      (slot.sprite.material as THREE.SpriteMaterial).opacity = 0.62 * (1 - t) * (1 - t);
    }

    for (let i = 0; i < this.splashRings.length; i++) {
      const ring = this.splashRings[i];
      if (!ring.active) continue;
      ring.life += dt;
      if (ring.life >= ring.maxLife) {
        ring.active = false;
        ring.mesh.visible = false;
        continue;
      }
      const t = ring.life / ring.maxLife;
      const scale = 0.65 + t * ring.maxRadius;
      ring.mesh.scale.setScalar(scale);
      ring.mat.opacity = 0.62 * (1 - t) * (1 - t);
    }
  }

  private spawnWaterSplash(
    x: number,
    waterY: number,
    z: number,
    intensity = 0.65,
    skipAudio = false,
    isSludge = false,
  ): void {
    const clamped = Math.max(0.18, Math.min(1.35, intensity));
    // Pixel-style cube splash burst scaled up with fall velocity/height
    const count = Math.round(5 + clamped * 14);
    const dropletSize = 0.065 + clamped * 0.06;
    const dropletSpeed = 1.9 + clamped * 3.4;
    this.spawnParticles(x, waterY + 0.06, z, count, isSludge ? 0x72db53 : 0xdff4ff, dropletSpeed, dropletSize);
    if (clamped >= 0.55) {
      // Secondary white foam spray crest for taller jumps/drops
      this.spawnParticles(x, waterY + 0.12, z, Math.round(clamped * 7), isSludge ? 0xa3ff82 : 0xffffff, dropletSpeed * 0.72, dropletSize * 0.85);
    }
    const ring = this.splashRings[this.splashRingCursor];
    this.splashRingCursor = (this.splashRingCursor + 1) % this.splashRings.length;
    ring.active = true;
    ring.life = 0;
    ring.maxLife = 0.48 + clamped * 0.42;
    ring.maxRadius = 1.0 + clamped * 3.1;
    ring.mat.color.setHex(isSludge ? 0x89ec64 : 0xdff4ff);
    ring.mat.opacity = 0.82;
    ring.mesh.position.set(x, waterY + 0.035, z);
    ring.mesh.scale.setScalar(0.55);
    ring.mesh.visible = true;
    if (!skipAudio) {
      const dist = Math.hypot(x - this.player.x, z - this.player.z);
      if (dist < 48) {
        const bearing = computeRelativeBearingDeg(x, z, this.player.x, this.player.z, this.player.yaw);
        const pan = Math.sin((bearing * Math.PI) / 180);
        this.audio.playWaterSplash(clamped, dist < 2 ? 0 : pan, dist < 1.5 ? 0 : dist);
      }
    }
  }

  private recheckAirdropsSupport(): void {
    if (this.airdrops.length === 0) return;
    const resumed = recheckAirdropSupport(this.airdrops, (x, y, z) =>
      this.world.getSupportFloorY(x, y, z, 0.35, 1.5),
    );
    if (resumed.length > 0) {
      this.pushFeed('Supply airdrop lost its support and is falling again!');
    }
  }

  private recheckWorldLootSupport(wx: number, wz: number, radiusM = 6.0): void {
    const r2 = radiusM * radiusM;
    for (let i = 0; i < this.worldLoot.length; i++) {
      const l = this.worldLoot[i];
      if (l.pickedUp) continue;
      const dx = l.x - wx;
      const dz = l.z - wz;
      if (dx * dx + dz * dz > r2) continue;
      const newGroundY = this.world.getGroundHeightAt(l.x, l.z);
      if (l.y > newGroundY + 0.06) {
        l.groundY = undefined;
        l.vy = Math.min(l.vy ?? -0.25, -0.25);
      }
    }
  }

  private stepActiveFireSim(dt: number): void {
    if (this.fireSim.getActiveCount() === 0) return;
    const res = this.fireSim.step(this.world, dt, {
      rainIntensity: this.climate.rainIntensity,
      isSkyExposed: (vx, vy, vz) => {
        for (let y = vy + 1; y < Math.min(vy + 48, 128); y++) {
          if (this.world.getBlock(vx, y, vz) !== BLOCK_IDS.AIR) return false;
        }
        return true;
      },
    });

    for (const ch of res.charUpdates) {
      const env = unpackEnvField(this.world.getEnvPacked(ch.vx, ch.vy, ch.vz));
      this.world.setEnvPacked(ch.vx, ch.vy, ch.vz, packEnvField(Math.max(env.tempK, 760), 0, ch.charProgress, 0.8, env.radiation));
    }

    this.fireParticleAccum += dt;
    if (this.fireParticleAccum >= 0.14) {
      this.fireParticleAccum = 0;
      for (const f of this.fireSim.getActiveFires()) {
        const fx = (f.vx + 0.5) * VOXEL_SIZE;
        const fy = (f.vy + 0.8) * VOXEL_SIZE;
        const fz = (f.vz + 0.5) * VOXEL_SIZE;
        if (Math.hypot(fx - this.player.x, fz - this.player.z) > 48) continue;
        this.spawnParticles(fx, fy, fz, 1, Math.random() < 0.65 ? 0xf58c2e : 0xffd25a, 1.5, 0.085);
        if (Math.random() < 0.45) {
          this.spawnParticles(fx, fy + 0.25, fz, 1, 0x3b3530, 1.1, 0.12);
        }
      }
    }

    if (res.burnedOut.length > 0) {
      let containersChanged = false;
      let lootChanged = false;
      for (const b of res.burnedOut) {
        this.decalManager.removeDecalsAtVoxel(b.vx, b.vy, b.vz);
        this.recordVoxelDelta(b.vx, b.vy, b.vz, b.replacedWith);
        this.spawnParticles(b.x, b.y, b.z, 8, 0x26211e, 2.2, 0.09);
        if (b.dropCharcoal) {
          this.dropBlockOnGround(b.x, b.y, b.z, BLOCK_IDS.CHARRED_DUFF, b.charcoalCount);
          lootChanged = true;
        }
        const collapsed = findFurnitureSupportedByBlock(this.containers, b.vx, b.vy, b.vz);
        for (const c of collapsed) {
          const idx = this.containers.indexOf(c);
          if (idx >= 0) {
            this.containers.splice(idx, 1);
            containersChanged = true;
            this.spawnParticles(c.x, c.y + 0.25, c.z, 12, 0x7c5a3c, 3.2, 0.09);
            if (Array.isArray(c.slots)) {
              for (const slotItem of c.slots) {
                if (slotItem) {
                  this.dropItemToWorld(slotItem);
                  lootChanged = true;
                }
              }
            }
            this.dropBlockOnGround(c.x, c.y + 0.15, c.z, BLOCK_IDS.PINE_FLOOR_PLANK, 1);
            lootChanged = true;
            this.pushFeed(`${c.label || 'Furniture'} collapsed as the burning floor broke underneath!`);
          }
        }
      }
      if (containersChanged) {
        this.furnitureRenderer.sync(this.containers, this.isSubchunkReadyForProps);
        this.syncExtraColliders();
        this.validateRespawnBed(true);
      }
      if (lootChanged) {
        this.lootRenderer?.sync(this.worldLoot, this.player.x, this.player.z, this.simTime, this.settings.showGroundItemRings !== false);
      }
      this.recheckAirdropsSupport();
      this.remeshAllDirtySubchunks(4.0);
    }
  }

  /** Optional helper to ignite the voxel directly under the player's crosshair (respects water & flammability). */
  igniteAimedBlock(): boolean {
    if (!this.player) return false;
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.getLeanedEyePos(_eye);
    const hit = this.world.raycast(_eye.x, _eye.y, _eye.z, _fwd.x, _fwd.y, _fwd.z, 6.0, false, false);
    if (!hit) return false;
    if (getBlockFlammability(hit.blockId) <= 0) {
      this.pushFeed('That material is non-flammable.');
      return false;
    }
    const started = this.fireSim.ignite(this.world, hit.vx, hit.vy, hit.vz, 0.85);
    if (!started) {
      this.pushFeed('Too close to water — fire extinguished instantly.');
      return false;
    }
    this.spawnParticles((hit.vx + 0.5) * VOXEL_SIZE, (hit.vy + 0.8) * VOXEL_SIZE, (hit.vz + 0.5) * VOXEL_SIZE, 6, 0xff9b38, 1.8, 0.07);
    return true;
  }

  private stepFallingLeaves(dt: number): void {
    const leafCfg = resolveLeafConfig(this.settings.leafQuality);
    if (leafCfg.maxActiveLeaves <= 0 || leafCfg.spawnInterval <= 0) {
      if (this.fallingLeafMesh.visible) this.fallingLeafMesh.visible = false;
      return;
    }
    if (!this.fallingLeafMesh.visible) this.fallingLeafMesh.visible = true;
    const activeCap = Math.min(MAX_FALLING_LEAVES, leafCfg.maxActiveLeaves);
    this.leafSpawnAccum += dt;
    if (this.leafSpawnAccum >= leafCfg.spawnInterval) {
      this.leafSpawnAccum = 0;
      const lx = this.player.x + (Math.random() - 0.5) * 20;
      const lz = this.player.z + (Math.random() - 0.5) * 20;
      const lvx = Math.floor(lx / VOXEL_SIZE);
      const lvz = Math.floor(lz / VOXEL_SIZE);
      const startVy = Math.floor((this.player.y + 3.0) / VOXEL_SIZE);
      let foundLeafId = 0;
      let foundLeafY = 0;
      for (let dy = 0; dy <= 18; dy++) {
        const bid = this.world.getBlock(lvx, startVy + dy, lvz);
        if (getBlockTrait(bid)?.isTreeLeaf) {
          foundLeafId = bid;
          foundLeafY = (startVy + dy) * VOXEL_SIZE;
          break;
        }
      }
      let leafColorDirty = false;
      if (foundLeafId !== 0) {
        const idx = this.leafCursor;
        const f = this.fallingLeaves[idx];
        this.leafCursor = (this.leafCursor + 1) % activeCap;
        f.active = true;
        f.x = lx;
        f.y = foundLeafY;
        f.z = lz;
        f.vy = -0.42 - Math.random() * 0.25;
        f.phase = Math.random() * 6.28;
        f.spinX = (Math.random() - 0.5) * 1.6;
        f.spinY = (Math.random() - 0.5) * 1.6;
        f.spinZ = (Math.random() - 0.5) * 1.6;
        f.life = 0;
        f.maxLife = 4.6;
        // Exact color matching the canopy species overhead!
        if (foundLeafId === BLOCK_IDS.QUAKING_ASPEN_LEAVES) {
          f.colorHex = Math.random() < 0.5 ? 0xd2b34e : 0xc19f3d;
        } else if (foundLeafId === BLOCK_IDS.PLAINS_COTTONWOOD_LEAVES) {
          f.colorHex = Math.random() < 0.5 ? 0x8ea04e : 0x7a8d42;
        } else if (foundLeafId === BLOCK_IDS.BLUE_SPRUCE_NEEDLES) {
          f.colorHex = 0x4b7470;
        } else if (foundLeafId === BLOCK_IDS.ENGELMANN_SPRUCE_NEEDLES) {
          f.colorHex = 0x436a60;
        } else if (foundLeafId === BLOCK_IDS.DOUGLAS_FIR_NEEDLES) {
          f.colorHex = 0x3f6142;
        } else if (foundLeafId === BLOCK_IDS.PONDEROSA_NEEDLES) {
          f.colorHex = 0x476b3b;
        } else {
          f.colorHex = 0x4f7044;
        }
        this.fallingLeafMesh.setColorAt(idx, _c.setHex(f.colorHex));
        leafColorDirty = true;
      }
      if (leafColorDirty && this.fallingLeafMesh.instanceColor) {
        this.fallingLeafMesh.instanceColor.needsUpdate = true;
      }
    }

    let anyLeafUpdated = false;
    for (let i = 0; i < MAX_FALLING_LEAVES; i++) {
      const f = this.fallingLeaves[i];
      if (!f.active) continue;
      anyLeafUpdated = true;
      f.life += dt;
      if (f.life >= f.maxLife || f.y < this.player.y - 2) {
        f.active = false;
        _m4.makeTranslation(0, -999, 0);
        this.fallingLeafMesh.setMatrixAt(i, _m4);
        continue;
      }
      f.phase += dt * 2.4;
      f.x += (this.climate.windX * 0.12 + Math.sin(f.phase) * 0.45) * dt;
      f.z += (this.climate.windZ * 0.12 + Math.cos(f.phase * 0.8) * 0.45) * dt;
      f.y += f.vy * dt;
      f.rx += f.spinX * dt;
      f.ry += f.spinY * dt;
      f.rz += f.spinZ * dt;
      _euler.set(f.rx, f.ry, f.rz);
      _q.setFromEuler(_euler);
      _m4.compose(_v1.set(f.x, f.y, f.z), _q, _s.set(1, 1, 1));
      this.fallingLeafMesh.setMatrixAt(i, _m4);
    }
    if (anyLeafUpdated) {
      this.fallingLeafMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private stepPrecipitation(dt: number): void {
    const rain = this.climate.rainIntensity;
    let snow = this.climate.snowIntensity;
    if (snow > 0.02 && this.genWorld && this.player) {
      const bId = getBiomeAt(
        Math.floor(this.player.x / VOXEL_SIZE),
        Math.floor(this.player.z / VOXEL_SIZE),
        this.genWorld.seed,
      );
      if (bId === 'red_badlands' || bId === 'alkali_salt_flats' || bId === 'scorched_timber_burn') {
        snow = 0; // Desert / badlands never snow
      } else if (bId !== 'alpine_ridge' && this.player.y < 22) {
        // Only occasional light flurries outside mountains during heavy blizzard storms
        snow = snow > 0.65 ? (snow - 0.65) * 0.55 : 0;
      }
    }
    this.precipPoints.visible = rain > 0.05 || snow > 0.05;
    if (!this.precipPoints.visible) return;

    const fallSpeed = snow > rain ? 2.6 : 13.5;
    const mat = this.precipPoints.material as THREE.PointsMaterial;
    mat.color.setHex(snow > rain ? 0xe8eff5 : 0x99aebc);
    mat.size = snow > rain ? 0.13 : 0.09;
    mat.opacity = snow > rain ? Math.min(0.62, 0.25 + snow * 0.45) : 0.55;

    const arr = this.precipPositions;
    const n = arr.length / 3;
    const cx = this.player.x;
    const cz = this.player.z;
    const windStepX = this.climate.windX * 0.25 * dt;
    const windStepZ = this.climate.windZ * 0.25 * dt;
    const fallStep = fallSpeed * dt;
    const minY = this.player.y - 2;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      let x = arr[i3] + windStepX;
      let y = arr[i3 + 1] - fallStep;
      let z = arr[i3 + 2] + windStepZ;
      if (y < minY) {
        y = this.player.y + 12 + Math.random() * 6;
        x = cx + (Math.random() - 0.5) * 44;
        z = cz + (Math.random() - 0.5) * 44;
      }
      if (x - cx > 22) x -= 44;
      if (x - cx < -22) x += 44;
      if (z - cz > 22) z -= 44;
      if (z - cz < -22) z += 44;
      arr[i3] = x;
      arr[i3 + 1] = y;
      arr[i3 + 2] = z;
    }
    this.precipPoints.geometry.attributes.position.needsUpdate = true;
  }

  private spawnLeafBurstAt(x: number, y: number, z: number, blockId: number, count = 8): void {
    const leafCfg = resolveLeafConfig(this.settings.leafQuality);
    if (leafCfg.maxActiveLeaves <= 0) return;
    const activeCap = Math.min(MAX_FALLING_LEAVES, leafCfg.maxActiveLeaves);
    const n = Math.min(activeCap, Math.max(1, count));
    for (let k = 0; k < n; k++) {
      const idx = this.leafCursor;
      const f = this.fallingLeaves[idx];
      this.leafCursor = (this.leafCursor + 1) % activeCap;
      f.active = true;
      f.x = x + (Math.random() - 0.5) * 0.9;
      f.y = y + (Math.random() - 0.25) * 0.7;
      f.z = z + (Math.random() - 0.5) * 0.9;
      f.vy = -0.38 - Math.random() * 0.45;
      f.phase = Math.random() * 6.28;
      f.spinX = (Math.random() - 0.5) * 3.8;
      f.spinY = (Math.random() - 0.5) * 3.8;
      f.spinZ = (Math.random() - 0.5) * 3.8;
      f.life = 0;
      f.maxLife = 3.2 + Math.random() * 1.8;
      if (blockId === BLOCK_IDS.QUAKING_ASPEN_LEAVES) {
        f.colorHex = Math.random() < 0.5 ? 0xd2b34e : 0xc19f3d;
      } else if (blockId === BLOCK_IDS.PLAINS_COTTONWOOD_LEAVES) {
        f.colorHex = Math.random() < 0.5 ? 0x8ea04e : 0x7a8d42;
      } else if (blockId === BLOCK_IDS.BLUE_SPRUCE_NEEDLES) {
        f.colorHex = 0x4b7470;
      } else if (blockId === BLOCK_IDS.ENGELMANN_SPRUCE_NEEDLES) {
        f.colorHex = 0x436a60;
      } else if (blockId === BLOCK_IDS.DOUGLAS_FIR_NEEDLES) {
        f.colorHex = 0x3f6142;
      } else if (blockId === BLOCK_IDS.PONDEROSA_NEEDLES) {
        f.colorHex = 0x476b3b;
      } else {
        f.colorHex = Math.random() < 0.5 ? 0x567a44 : 0x3f6338;
      }
      this.fallingLeafMesh.setColorAt(idx, _c.setHex(f.colorHex));
    }
    if (this.fallingLeafMesh.instanceColor) this.fallingLeafMesh.instanceColor.needsUpdate = true;
    this.fallingLeafMesh.visible = true;
  }

  private stepAmbientBiomeParticles(dt: number): void {
    if (!this.genWorld || !this.player) return;
    const biomeId = getBiomeAt(
      Math.floor(this.player.x / VOXEL_SIZE),
      Math.floor(this.player.z / VOXEL_SIZE),
      this.genWorld.seed,
    );
    const mode = resolveBiomeAmbientParticleMode(biomeId, this.player.y, 26);
    if (mode === 'none' || this.inCave) {
      this.ambientBiomePoints.visible = false;
      this.ambientBiomeMode = 'none';
      return;
    }
    this.ambientBiomePoints.visible = true;
    const mat = this.ambientBiomePoints.material as THREE.PointsMaterial;
    if (mode !== this.ambientBiomeMode) {
      this.ambientBiomeMode = mode;
      if (mode === 'snow') {
        mat.color.setHex(0xeef5fc);
        mat.size = 0.14;
        mat.opacity = 0.42;
      } else {
        // Subtle warm sandstorm dust motes (deliberately translucent, never blinding)
        mat.color.setHex(0xdcb98f);
        mat.size = 0.18;
        mat.opacity = 0.22;
      }
    }
    const arr = this.ambientBiomePositions;
    const n = arr.length / 3;
    const cx = this.player.x;
    const cy = this.player.y;
    const cz = this.player.z;
    const vxBase = mode === 'dust' ? (this.climate.windX || 2.8) * 1.15 : this.climate.windX * 0.42;
    const vzBase = mode === 'dust' ? (this.climate.windZ || 1.2) * 1.15 : this.climate.windZ * 0.42;
    const vyBase = mode === 'dust' ? -0.18 : -1.45;
    const isDust = mode === 'dust';
    const dxBase = vxBase * dt;
    const dyBase = vyBase * dt;
    const dzBase = vzBase * dt;
    const timeWave = this.simTime * 1.6;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      let x = arr[i3] + dxBase;
      let y = arr[i3 + 1] + dyBase;
      let z = arr[i3 + 2] + dzBase;
      if (isDust) {
        y += Math.sin(timeWave + i) * 0.16 * dt;
      }
      if (x - cx > 16) x -= 32;
      if (x - cx < -16) x += 32;
      if (z - cz > 16) z -= 32;
      if (z - cz < -16) z += 32;
      if (y < cy - 1.5 || y > cy + 9.5) {
        y = isDust ? cy + Math.random() * 5.2 : cy + 7.5 + Math.random() * 2.0;
        x = cx + (Math.random() - 0.5) * 32;
        z = cz + (Math.random() - 0.5) * 32;
      }
      arr[i3] = x;
      arr[i3 + 1] = y;
      arr[i3 + 2] = z;
    }
    this.ambientBiomePoints.geometry.attributes.position.needsUpdate = true;
  }

  // =========================================================================
  // HUD Snapshot Emission
  // =========================================================================

  private pushBanner(msg: string): void {
    this.bannerMsg = msg;
    this.bannerTimer = 4.2;
  }

  private pushFeed(msg: string, recordInChat = true): void {
    this.feedLog.unshift(msg);
    if (this.feedLog.length > 6) this.feedLog.length = 6;
    if (recordInChat) {
      this.chatLog.push({
        id: this.nextChatId++,
        kind: 'world',
        text: msg,
        timestampMs: Date.now(),
      });
      if (this.chatLog.length > 48) this.chatLog.shift();
    }
  }

  private emitHud(): void {
    if (!this.worldReady || !this.player || !this.genWorld) return;
    const activeSlot = this.hotbarWheel[this.activeHotbarIndex];
    const activeWpn = this.getActiveWeaponState();
    const biomeId = getBiomeAt(Math.floor(this.player.x / VOXEL_SIZE), Math.floor(this.player.z / VOXEL_SIZE), this.genWorld.seed);
    this.audio.setBiomeAmbience(biomeId, this.climate.rainIntensity);
    this.audio.setGasMaskMuffle(isGasMaskGearId(this.equippedGear.face?.gearId));
    if (this.camera) {
      this.camera.getWorldDirection(_fwd);
    } else {
      _fwd.set(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw));
    }
    const compassDeg = computeHeadingDegFromDir(_fwd.x, _fwd.z, this.player.yaw);

    const needPoiRebuild =
      this.cachedMapPois.length !== this.genWorld.pois.length ||
      this.lastMapPoiDiscCount !== this.discoveredPoiIds.size ||
      this.lastMapPoiTagCount !== this.taggedPoiIds.size ||
      (this.mapModalOpen && this.simTime - this.lastMapPoiTime >= 1.0) ||
      !Number.isFinite(this.lastMapPoiX) ||
      (this.player.x - this.lastMapPoiX) ** 2 + (this.player.z - this.lastMapPoiZ) ** 2 > 100;

    if (needPoiRebuild) {
      this.lastMapPoiTime = this.simTime;
      this.lastMapPoiX = this.player.x;
      this.lastMapPoiZ = this.player.z;
      this.lastMapPoiDiscCount = this.discoveredPoiIds.size;
      this.lastMapPoiTagCount = this.taggedPoiIds.size;
      let nextNearest = 'Wilderness';
      let bestPoiD = Infinity;
      this.cachedMapPois = this.genWorld.pois.map((p, idx) => {
        const pid = `poi_${idx}`;
        const isDisc = this.discoveredPoiIds.has(pid);
        const isTagged = this.taggedPoiIds.has(pid);
        const d = Math.hypot(p.x - this.player.x, p.z - this.player.z);
        if (d < bestPoiD) {
          bestPoiD = d;
          nextNearest = isDisc
            ? `${p.name} (${Math.round(d)}m)`
            : isTagged
              ? `Uncharted Site [Tagged] (${Math.round(d)}m)`
              : `Unknown Area (${Math.round(d)}m)`;
        }
        return {
          id: pid,
          name: isDisc ? p.name : '???',
          role: isDisc ? p.role : 'Uncharted Site',
          kind: p.kind,
          x: p.x,
          z: p.z,
          discovered: isDisc,
          tagged: isTagged,
          canFastTravel: isDisc && (p.kind === 'town' || p.kind === 'watchtower' || p.kind === 'crash'),
        };
      });
      this.cachedNearestPoi = nextNearest;
    }
    const mapPois = this.cachedMapPois;
    const nearestPoi = this.cachedNearestPoi;

    let waypointBearingDeg: number | null = null;
    let waypointDistM: number | null = null;
    if (this.waypoint) {
      const dx = this.waypoint.x - this.player.x;
      const dz = this.waypoint.z - this.player.z;
      waypointDistM = Math.hypot(dx, dz);
      waypointBearingDeg = (((Math.atan2(dx, -dz) * 180) / Math.PI) % 360 + 360) % 360;
    }

    let deathPackBearingDeg: number | null = null;
    let deathPackDistM: number | null = null;
    if (this.deathPack) {
      let dpCnt: WorldContainer | undefined;
      const targetDpId = this.deathPack.containerId;
      for (let i = this.containers.length - 1; i >= 0; i--) {
        if (this.containers[i].id === targetDpId) {
          dpCnt = this.containers[i];
          break;
        }
      }
      let stillHasItems = false;
      if (dpCnt?.slots) {
        for (let i = 0; i < dpCnt.slots.length; i++) {
          if (dpCnt.slots[i] !== null) {
            stillHasItems = true;
            break;
          }
        }
      }
      if (!stillHasItems) {
        this.deathPack = null;
      } else {
        const dx = this.deathPack.x - this.player.x;
        const dz = this.deathPack.z - this.player.z;
        deathPackDistM = Math.hypot(dx, dz);
        deathPackBearingDeg = (((Math.atan2(dx, -dz) * 180) / Math.PI) % 360 + 360) % 360;
      }
    }

    const nowMapMs = performance.now();
    if (this.mapModalOpen && (this.cachedDiscoveredCellsCount !== this.discoveredCells.size || nowMapMs - this.lastMapCacheRefreshMs >= 500)) {
      this.lastMapCacheRefreshMs = nowMapMs;
      if (this.cachedDiscoveredCellsCount !== this.discoveredCells.size) {
        this.cachedDiscoveredCellsCount = this.discoveredCells.size;
        this.cachedDiscoveredCells = Array.from(this.discoveredCells);
      }
      const activeQuestGivers = new Set<string>();
      for (let i = 0; i < this.quests.length; i++) {
        const q = this.quests[i];
        if (q.status !== 'completed') activeQuestGivers.add(q.giverNpcId);
      }
      this.cachedMapNpcs = this.npcs.map((n) => ({
        id: n.id,
        name: n.name,
        role: n.role,
        x: n.x,
        z: n.z,
        hasQuest: activeQuestGivers.has(n.id),
      }));
      this.cachedMapEventPings = this.pdaEventPings.map((p) => ({
        id: p.id,
        kind: p.kind,
        x: p.x,
        z: p.z,
        label: p.label,
      }));
      this.cachedMapFactionHexes = Array.from(this.factionTerritoryState.hexes.values()).map((hx) => {
        const f = getFactionDef(hx.factionId);
        const claimed = hx.teamClaim;
        return {
          q: hx.q,
          r: hx.r,
          factionId: claimed ? claimed.teamId : hx.factionId,
          factionName: claimed ? claimed.teamName : f.name,
          colorCss: claimed ? `#${(claimed.primaryHex & 0xffffff).toString(16).padStart(6, '0')}` : factionColorCss(hx.factionId),
          level: hx.level,
          contested: hx.contested,
          teamClaimed: Boolean(claimed),
        };
      });
      const counts = getFactionHexCounts(this.factionTerritoryState);
      this.cachedMapFactionLegend = FACTIONS.map((f) => ({
        id: f.id,
        name: f.name,
        colorCss: factionColorCss(f.id),
        count: counts[f.id] ?? 0,
      }));
    }
    const loadRMap = Math.max(4, Math.min(24, Math.round(this.settings.renderDistanceChunks ?? 6)));
    const activeRadiusM = Math.max(48, (loadRMap - 1) * SUBCHUNK_SIZE) * VOXEL_SIZE;
    const tierScaleMap = this.isSoftwareGl ? 0.65 : 1.0;
    const maxTierMap = this.isSoftwareGl ? 3 : LOD_TIER_SPECS.length;
    let maxOuterVoxMap = Math.max(48, (loadRMap - 1) * SUBCHUNK_SIZE);
    for (let i = 0; i < maxTierMap; i++) {
      maxOuterVoxMap += Math.round(LOD_TIER_SPECS[i].ringSpanVox * tierScaleMap);
    }
    const currentCell = getTerritoryAtWorldPos(this.factionTerritoryState, this.player.x, this.player.z);
    const worldMap: WorldMapSnapshot = {
      playerX: this.player.x,
      playerZ: this.player.z,
      playerYaw: this.player.yaw,
      discoveredCells: this.mapModalOpen ? this.cachedDiscoveredCells : [],
      pois: mapPois,
      npcs: this.mapModalOpen ? this.cachedMapNpcs : [],
      eventPings: this.mapModalOpen ? this.cachedMapEventPings : [],
      factionHexes: this.mapModalOpen ? this.cachedMapFactionHexes : [],
      factionLegend: this.mapModalOpen ? this.cachedMapFactionLegend : [],
      currentFactionName: currentCell ? getFactionDef(currentCell.factionId).name : null,
      loadedActiveRadiusM: activeRadiusM,
      loadedLodRadiusM: maxOuterVoxMap * VOXEL_SIZE,
      waypoint: this.waypoint,
    };

    const hWhole = Math.floor(this.climate.timeOfDayHours) % 24;
    const mWhole = Math.floor((this.climate.timeOfDayHours % 1) * 60);
    const timeOfDayStr = `${String(hWhole).padStart(2, '0')}:${String(mWhole).padStart(2, '0')}`;
    const selectedBlkCat = getBlockCatalogItem(this.selectedBuildBlockId);
    let usedSlots = 0;
    const invSlots = this.inventory.slots;
    for (let i = 0; i < invSlots.length; i++) {
      if (invSlots[i]) usedSlots++;
    }
    const bloom = getAccuracyBloomFactor(this.player);

    const isAimingNow = this.mouseRightDown && activeSlot?.kind === 'weapon' && !this.hasAnyModalOpen() && this.mountedBikeId === null && this.mountedKayakId === null;
    if (!this.cachedGearStatsHud || !this.cachedEquippedGearHud || this.cachedGearHudVersion !== this.gearHudVersion || this.cachedGearEnduranceLevel !== this.skills.endurance.level) {
      const eq = this.equippedGear;
      const eqKey = `${eq.head?.gearId ?? ''}:${eq.head?.durability ?? 0}|${eq.face?.gearId ?? ''}:${eq.face?.durability ?? 0}|${eq.vest?.gearId ?? ''}:${eq.vest?.durability ?? 0}|${eq.jacket?.gearId ?? ''}:${eq.jacket?.durability ?? 0}|${eq.undersuit?.gearId ?? ''}:${eq.undersuit?.durability ?? 0}|${eq.pants?.gearId ?? ''}:${eq.pants?.durability ?? 0}|${eq.boots?.gearId ?? ''}:${eq.boots?.durability ?? 0}|${eq.backpack?.gearId ?? ''}:${eq.backpack?.durability ?? 0}|${eq.watch?.gearId ?? ''}:${eq.watch?.durability ?? 0}|${eq.trinket1?.gearId ?? ''}|${eq.trinket2?.gearId ?? ''}|${eq.trinket3?.gearId ?? ''}|${eq.trinket4?.gearId ?? ''}|${this.skills.endurance.level}`;
      this.cachedGearHudVersion = this.gearHudVersion;
      this.cachedGearEnduranceLevel = this.skills.endurance.level;
      if (eqKey !== this.cachedGearHudKey || !this.cachedGearStatsHud || !this.cachedEquippedGearHud) {
        this.cachedGearHudKey = eqKey;
        this.cachedEquippedGearHud = cloneEquippedGear(this.equippedGear);
        this.cachedGearStatsHud = computeGearStats(this.equippedGear, this.skills.endurance.level);
        this.cachedActiveTrinketsHud = (['trinket1', 'trinket2', 'trinket3', 'trinket4'] as const)
          .map((ts) => {
            const inst = this.equippedGear[ts];
            const def = inst ? getGearItem(inst.gearId) : null;
            return def
              ? {
                  id: def.id,
                  shortTag: def.shortTag,
                  name: def.name,
                  color: def.tintColor,
                  summary: def.summary,
                }
              : null;
          })
          .filter((x): x is { id: string; shortTag: string; name: string; color: string; summary: string } => x !== null);
      }
    }
    const gearStatsNow = this.cachedGearStatsHud;
    const invKey = `${this.inventory.slots.length}:${usedSlots}:${this.invHudVersion}`;
    if (this.cachedInvVersion !== this.invHudVersion || this.cachedInvSlotsHud.length !== this.inventory.slots.length) {
      this.cachedInvVersion = this.invHudVersion;
      this.cachedInvSlotsHud = [...this.inventory.slots];
    } else {
      // Keep fresh array ref only when mutated; sync slot entries in case caller mutated in place
      for (let i = 0; i < this.inventory.slots.length; i++) {
        if (this.cachedInvSlotsHud[i] !== this.inventory.slots[i]) {
          this.cachedInvSlotsHud = [...this.inventory.slots];
          break;
        }
      }
    }
    void invKey;
    const activeAttRaw = activeWpn ? this.weaponAttachments[activeWpn.code] : undefined;
    const activeAttKey = activeWpn
      ? `${activeWpn.code}|${activeAttRaw?.optic ?? ''}|${activeAttRaw?.muzzle ?? ''}|${activeAttRaw?.underbarrel ?? ''}|${activeAttRaw?.mag ?? ''}|${activeAttRaw?.rail ?? ''}|${activeAttRaw?.stock ?? ''}`
      : '';
    if (activeAttKey !== this.cachedActiveAttKey) {
      this.cachedActiveAttKey = activeAttKey;
      this.cachedActiveAttHud = activeWpn ? { ...(activeAttRaw ?? {}) } : undefined;
    }
    const remotePlayersNow = this.mpClient?.getStatus() === 'connected' ? this.mpClient.getRemotePlayers() : [];
    const compassTeammates = remotePlayersNow.map((rp) => {
      const dx = rp.x - this.player.x;
      const dz = rp.z - this.player.z;
      const bearingDeg = (((Math.atan2(dx, -dz) * 180) / Math.PI) % 360 + 360) % 360;
      return {
        id: rp.id,
        name: rp.name,
        colorCss: getMarkerColorForRemotePlayer(rp.team, rp.outfitHex),
        bearingDeg,
        distM: Math.hypot(dx, dz),
      };
    });

    const compassPings: Array<{ id: string; kind: 'airdrop' | 'distress'; label: string; colorCss: string; bearingDeg: number; distM: number }> = [];
    for (const drop of this.airdrops) {
      const dx = drop.x - this.player.x;
      const dz = drop.z - this.player.z;
      compassPings.push({
        id: `cdrop_${drop.id}`,
        kind: 'airdrop',
        label: 'Supply Drop',
        colorCss: SUPPLY_DROP_MARKER_CSS,
        bearingDeg: (((Math.atan2(dx, -dz) * 180) / Math.PI) % 360 + 360) % 360,
        distM: Math.hypot(dx, dz),
      });
    }
    for (const ev of this.pdaEventPings) {
      if (ev.kind === 'airdrop') {
        let dupDrop = false;
        for (let di = 0; di < this.airdrops.length; di++) {
          const d = this.airdrops[di];
          const ddx = d.x - ev.x;
          const ddz = d.z - ev.z;
          if (ddx * ddx + ddz * ddz < 16) { dupDrop = true; break; }
        }
        if (dupDrop) continue;
        const dx = ev.x - this.player.x;
        const dz = ev.z - this.player.z;
        compassPings.push({
          id: `cev_${ev.id}`,
          kind: 'airdrop',
          label: ev.label || 'Supply Drop',
          colorCss: SUPPLY_DROP_MARKER_CSS,
          bearingDeg: (((Math.atan2(dx, -dz) * 180) / Math.PI) % 360 + 360) % 360,
          distM: Math.hypot(dx, dz),
        });
      } else if (ev.kind === 'distress_cache') {
        const dx = ev.x - this.player.x;
        const dz = ev.z - this.player.z;
        compassPings.push({
          id: `cev_${ev.id}`,
          kind: 'distress',
          label: ev.label || 'Distress',
          colorCss: DISTRESS_CACHE_MARKER_CSS,
          bearingDeg: (((Math.atan2(dx, -dz) * 180) / Math.PI) % 360 + 360) % 360,
          distM: Math.hypot(dx, dz),
        });
      }
    }

    // Project Terraria-style unified 3D world markers using true camera-local radial projection
    const worldMarkers: HudWorldMarker[] = [];
    if (this.mode === 'playing' && !this.mpStagingActive && this.camera) {
      _q.copy(this.camera.quaternion).invert();
      const projectWorldPoint = (wx: number, wy: number, wz: number) => {
        _v1.set(wx, wy, wz);
        _s.set(
          wx - this.camera.position.x,
          wy - this.camera.position.y,
          wz - this.camera.position.z,
        ).applyQuaternion(_q);
        const behind = _s.z >= 0;
        const v = _v1;
        const local = _s;
        if (!behind) {
          v.project(this.camera);
          const sx = (v.x * 0.5 + 0.5) * 100;
          const sy = (-v.y * 0.5 + 0.5) * 100;
          if (sx >= 5 && sx <= 95 && sy >= 8 && sy <= 92) {
            return {
              screenX: sx,
              screenY: sy,
              offscreen: false,
              distM: Math.hypot(wx - this.player.x, wz - this.player.z),
            };
          }
        }
        const edge = projectRadialViewportEdge(local.x, local.y, local.z, 5, 95, 8, 92);
        return {
          screenX: edge.screenX,
          screenY: edge.screenY,
          offscreen: true,
          distM: Math.hypot(wx - this.player.x, wz - this.player.z),
        };
      };

      for (const rp of remotePlayersNow) {
        const pr = projectWorldPoint(rp.x, rp.y + 2.15, rp.z);
        worldMarkers.push({
          id: `tm_${rp.id}`,
          kind: 'teammate',
          label: rp.name,
          colorCss: getMarkerColorForRemotePlayer(rp.team, rp.outfitHex),
          ...pr,
        });
      }

      if (this.waypoint) {
        const wyGround = this.world.getGroundHeightAt(this.waypoint.x, this.waypoint.z);
        const pr = projectWorldPoint(this.waypoint.x, wyGround + 2.8, this.waypoint.z);
        worldMarkers.push({
          id: 'waypoint',
          kind: 'waypoint',
          label: this.waypoint.label || 'Waypoint',
          colorCss: WAYPOINT_MARKER_CSS,
          ...pr,
        });
      }

      if (this.deathPack) {
        const pr = projectWorldPoint(this.deathPack.x, this.deathPack.y + 1.35, this.deathPack.z);
        worldMarkers.push({
          id: 'death_pack',
          kind: 'death',
          label: 'Lost Pack',
          colorCss: '#ff4d4d',
          ...pr,
        });
      }

      for (const drop of this.airdrops) {
        const pr = projectWorldPoint(drop.x, drop.y + 2.4, drop.z);
        worldMarkers.push({
          id: `drop_${drop.id}`,
          kind: 'airdrop',
          label: 'Supply Drop',
          colorCss: SUPPLY_DROP_MARKER_CSS,
          ...pr,
        });
      }

      for (const ev of this.pdaEventPings) {
        if (ev.kind === 'airdrop') {
          const alreadyTracked = this.airdrops.some((d) => Math.hypot(d.x - ev.x, d.z - ev.z) < 4);
          if (alreadyTracked) continue;
          const ey = this.world.getGroundHeightAt(ev.x, ev.z) + 2.4;
          const pr = projectWorldPoint(ev.x, ey, ev.z);
          worldMarkers.push({
            id: `ev_${ev.id}`,
            kind: 'airdrop',
            label: ev.label || 'Supply Drop',
            colorCss: SUPPLY_DROP_MARKER_CSS,
            ...pr,
          });
        } else if (ev.kind === 'distress_cache') {
          const ey = this.world.getGroundHeightAt(ev.x, ev.z) + 2.0;
          const pr = projectWorldPoint(ev.x, ey, ev.z);
          worldMarkers.push({
            id: `ev_${ev.id}`,
            kind: 'distress',
            label: ev.label || 'Distress',
            colorCss: DISTRESS_CACHE_MARKER_CSS,
            ...pr,
          });
        }
      }
    }

    const activeEffHud = activeWpn ? this.getEffectiveFirearmStats(activeWpn.code) : null;
    const snap: HudSnapshot = {
      mode: this.mode,
      playMode: this.playMode,
      difficulty: this.difficulty,
      combatDifficulty: this.difficulty,
      lootDifficulty: this.lootDifficulty,
      fps: Math.round(this.fpsAvg),
      pointerLocked: this.pointerLocked,
      isFullscreen: isElectronRuntime() ? this.electronFullscreen : Boolean(document.fullscreenElement),
      bio: this.player.bio,
      skills: this.skills,
      equipables: this.equipables,
      equippedGear: this.cachedEquippedGearHud,
      gearStats: gearStatsNow,
      playerOutfitHex: this.playerOutfitHex,
      playerAppearance: this.playerAppearance,
      playerTeam: this.playerTeam,
      worldMarkers,
      moonPhase: getMoonPhase(this.climate.dayCount),
      inventorySlots: this.cachedInvSlotsHud,
      inventoryCapacity: this.inventory.capacity,
      inventoryUsed: usedSlots,
      hotbar: this.hotbarWheel,
      activeHotbarIndex: this.activeHotbarIndex,
      weaponCode: activeWpn?.code ?? '',
      weaponName: activeSlot?.label ?? 'Empty Hands',
      activeMeleeId: this.getActiveMeleeId(),
      scopeType: this.getActiveScopeType(),
      scopeVisual: activeEffHud?.scopeVisual ?? 'none',
      pipScopeActive: this.pipScopeActive,
      binocularsActive: this.binocularsActive && !this.hasAnyModalOpen() && !this.mpPauseOpen,
      binocularsZoom: this.binocularsZoom,
      scopeSwayX: this.scopeSwayX,
      scopeSwayY: this.scopeSwayY,
      activeAttachments: this.cachedActiveAttHud,
      hasRangefinder: Boolean(activeEffHud?.hasRangefinder),
      rangefinderDistM: this.rangefinderDistM,
      hasNightVision: Boolean(activeEffHud?.hasNightVision),
      hasWeaponLight: Boolean(activeEffHud?.hasFlashlight),
      weaponLightOn: this.weaponLightOn,
      swayFactor: this.activeSwayFactor,
      ammoInMag: activeWpn?.ammoInMag ?? 0,
      magCapacity: activeWpn?.magCapacity ?? 0,
      ammoReserve: activeWpn ? (this.ammoReserves[getWeaponAmmoKey(activeWpn.code)] ?? 0) : 0,
      reloadProgress: activeWpn && activeWpn.reloadTimer > 0 ? Math.min(1, Math.max(0, 1 - activeWpn.reloadTimer / Math.max(0.1, this.activeReloadTotal))) : 0,
      bowDrawPct: this.isDrawingBow ? Math.min(1, this.bowDrawTime / 0.65) : 0,
      chargeCleavePct: this.isChargingMelee ? Math.min(1, this.meleeChargeTime / 0.42) : 0,
      isAiming: isAimingNow,
      accuracyBloomPx: 8 + bloom * 22,
      miningProgress: this.miningTargetKey ? Math.min(1, this.miningElapsed / Math.max(0.05, this.miningTotalSec)) : 0,
      miningBlockName: this.miningBlockName,
      searchProgress: this.activeSearch ? Math.min(1, this.activeSearch.elapsedSec / Math.max(0.1, this.activeSearch.durationSec)) : 0,
      searchLabel: this.activeSearch?.label ?? null,
      eatProgress: this.eatElapsedSec > 0 ? Math.min(1, this.eatElapsedSec / Math.max(0.4, this.eatDurationSec)) : 0,
      eatLabel:
        this.eatElapsedSec > 0 && activeSlot?.kind === 'food'
          ? `${getConsumableActionVerb(resolveConsumableVisualKey(activeSlot.foodSlotIndex !== undefined ? this.inventory.slots[activeSlot.foodSlotIndex] : null))} ${activeSlot.label.toUpperCase()}`
          : null,
      creativeFlying: this.player.creativeFlying,
      creativeNoclip: this.player.creativeNoclip,
      buildMode: activeSlot?.kind === 'block',
      buildUndoCount: this.buildHistory.undoStack.length,
      buildRedoCount: this.buildHistory.redoStack.length,
      selectedBlockId: this.selectedBuildBlockId,
      selectedBlockName: selectedBlkCat?.name ?? 'Block',
      selectedBlockTileId: selectedBlkCat?.voxelBlock?.wytexTileId ?? 0,
      holdingGeiger: Boolean(activeSlot?.id === 'item_geiger_counter' || activeSlot?.weaponCode === 'geiger'),
      dosimeterActive: gearStatsNow.dosimeterEquipped,
      compassAssistActive: gearStatsNow.compassAssistEquipped,
      activeTrinkets: this.cachedActiveTrinketsHud,
      radiationRateMsvH: this.player.bio.currentRadRateMsvH,
      weatherPreset: this.climate.preset,
      weatherLabel: this.climate.preset.replace(/_/g, ' ').toUpperCase(),
      timeOfDayStr,
      dayCount: this.climate.dayCount,
      ambientTempC: this.climate.ambientTempC,
      windSpeedMs: this.climate.windSpeedMs,
      biomeId,
      biomeLabel: BIOME_LABELS[biomeId],
      nearestPoi,
      compassDeg,
      compassPois: computeVisibleCompassPois(mapPois, this.player.x, this.player.z),
      discoveryBanner: this.discoveryBannerState
        ? {
            title: this.discoveryBannerState.title,
            role: this.discoveryBannerState.role,
            kind: this.discoveryBannerState.kind,
            alpha: Math.max(
              0,
              Math.min(
                1,
                this.discoveryBannerState.timer > this.discoveryBannerState.maxTimer - 0.55
                  ? (this.discoveryBannerState.maxTimer - this.discoveryBannerState.timer) / 0.55
                  : this.discoveryBannerState.timer < 0.85
                    ? this.discoveryBannerState.timer / 0.85
                    : 1,
              ),
            ),
          }
        : null,
      buildWallScale: this.buildWallScale,
      waypointBearingDeg,
      waypointDistM,
      deathPackBearingDeg,
      deathPackDistM,
      raiderDetection: this.raiderDetection,
      raiderAlerted: this.raiderAlerted,
      detectionArcs: this.detectionArcs,
      attackIndicators: this.attackIndicators.map((a) => ({
        id: a.id,
        bearingDeg: a.bearingDeg,
        alpha: a.alpha,
        isNearMiss: a.isNearMiss,
      })),
      chatterLines: this.chatterLines.map((c) => ({
        id: c.id,
        speaker: c.speaker,
        text: c.text,
        distanceM: c.distanceM,
        bearingDeg: c.bearingDeg,
        alpha: c.alpha,
      })),
      inCave: this.inCave,
      sleepFadeAlpha: this.sleepFadeAlpha,
      deathFadeAlpha: !this.player.bio.alive ? computeDeathCameraPose(this.deathAnimTimer).fadeAlpha : 0,
      onBicycle: this.mountedBikeId !== null,
      vehicleKind:
        this.mountedBikeId !== null
          ? (this.bicycles.find((b) => b.id === this.mountedBikeId)?.kind === 'moped' ? 'moped' : 'bike')
          : this.mountedKayakId !== null
            ? 'kayak'
            : this.seatedOnCouch ? 'couch' : 'none',
      vehicleSeat: this.mountedVehicleSeat,
      wearingGasMask: isGasMaskGearId(this.equippedGear.face?.gearId),
      gasMaskKind: this.equippedGear.face?.gearId ?? null,
      nvgEquipped: this.isNvgEquipped(),
      nvgOn: this.isNvgEquipped() && this.nvgOn,
      ambientLux: this.getAmbientLux(),
      infectedAlive: this.infected.filter((i) => i.alive).length,
      infectedEliminated: this.kills,
      raidersAlive: this.raiders.filter((r) => r.alive).length,
      wildlifeAlive: this.wildlife.filter((w) => w.alive).length,
      playerX: this.player.x,
      playerY: this.player.y,
      playerZ: this.player.z,
      playerInWater: this.player.inWater,
      isUnderwater: this.player.isUnderwater,
      oxygenPct: this.player.oxygenPct,
      onLadder: this.player.onLadder,
      isCrouching: this.player.stance !== 'stand',
      isSprinting: this.player.isSprinting,
      stealthLevel: this.player.stealthVisibility,
      stealthLabel:
        this.player.stealthVisibility < 0.35
          ? 'HIDDEN'
          : this.player.stealthVisibility < 0.7
            ? 'CONCEALED'
            : 'EXPOSED',
      psilocybinActive: this.player.psilocybinTimer > 0,
      psilocybinSec: this.player.psilocybinTimer,
      jointActive: (this.player.jointTimer ?? 0) > 0,
      jointSec: this.player.jointTimer ?? 0,
      hempCalmSec: this.player.hempCalmTimer,
      painkillerSec: this.player.painkillerTimer,
      cbdHealSec: this.player.cbdHealTimer,
      foodPoisoning: this.player.bio.foodPoisoning ?? 0,
      infection: this.player.bio.infection ?? 0,
      hotMealBuffSec: this.player.bio.staminaBoostTimer ?? 0,
      nearCraftingBench: this.nearBench,
      preferredDrawerTab: this.preferredDrawerTab,
      pouch: { ...this.pouch },
      hitMarkerTimer: this.hitMarkerTimer,
      hitMarkerKind: this.hitMarkerKind,
      damageFlashTimer: this.damageFlashTimer,
      shotVignetteTimer: this.shotVignetteTimer,
      shotVignetteIntensity: this.shotVignetteIntensity,
      adsFireVignette: this.adsFireVignette,
      fireMode: activeWpn ? resolveFireMode(activeWpn.code, this.fireModeByWeapon[activeWpn.code]) : undefined,
      canSwitchFireMode: activeWpn ? getWeaponFireModes(activeWpn.code).length > 1 : false,
      cameraMode: this.cameraMode,
      chromaticAberration:
        this.chromaticAberrationTimer > 0
          ? this.chromaticAberrationPeak * Math.max(0, this.chromaticAberrationTimer / Math.max(0.1, this.chromaticAberrationDuration))
          : 0,
      crosshairOffsetX: this.cameraMode === 'third' ? this.thirdCrosshairOffX : 0,
      crosshairOffsetY: this.cameraMode === 'third' ? this.thirdCrosshairOffY : 0,
      mpStagingActive: this.mpStagingActive,
      mpPauseOpen: this.mpPauseOpen,
      mpWorldName: this.mpStagingWorldName,
      interactPrompt: this.collidesWithLootPrompt,
      activeBanner: this.bannerMsg,
      feedLog: [...this.feedLog],
      chatLog: [...this.chatLog],
      activeQuestsCount: this.quests.filter((q) => q.status === 'active').length,
      quests: this.quests.map((q) => ({ ...q })),
      openLootTarget: this.openLootTarget,
      activeNpcDialogue: this.activeNpcDialogue,
      worldMap,
      characterName: this.characterName,
      worldName: this.worldName,
      worldSeed: this.genWorld.seed,
      hudMinimalF1: this.hudMinimalF1,
      compassTeammates,
      compassPings,
      mpConnected: this.mpClient?.getStatus() === 'connected',
      mpIsOwner: this.mpClient?.getStatus() === 'connected' ? this.mpClient.getIsOwner() : false,
      mpPingMs: this.mpClient?.getStatus() === 'connected' ? this.mpClient.getPingMs() : undefined,
      mpPlayerCount: this.mpClient?.getStatus() === 'connected' ? this.mpClient.getPlayerCount() : undefined,
      mpJoinAddress: this.mpClient?.getStatus() === 'connected' ? this.mpClient.getJoinLabel() : undefined,
      mpSleepStatus: this.mpClient?.getStatus() === 'connected' ? this.mpClient.getSleepStatus() : null,
      hasRespawnBed: isRespawnBedValid(this.respawnBed, this.containers),
      respawnBedLabel: this.respawnBed?.label ?? null,
      respawnBedDestroyed: this.respawnBedDestroyed,
      activeCookingStationKey: this.activeCookingStationKey,
      weaponCustomizerOpen: this.weaponCustomizerOpen,
      townReputation: this.townReputation,
      scripWallet: this.scripWallet,
      townDefense:
        this.activeTownDefense && this.activeTownDefense.status === 'active'
          ? {
              townName: this.activeTownDefense.townName,
              threatKind: this.activeTownDefense.threatKind,
              remaining: this.activeTownDefense.remainingZombies + this.activeTownDefense.remainingRaiders,
              npcsAlive: this.activeTownDefense.npcsAlive,
              repReward: this.activeTownDefense.repReward,
            }
          : null,
      deathMessage: this.deathMessage,
      customTeams: this.customTeams,
      activeCustomTeamId: this.activeCustomTeamId,
    };

    this.onHudUpdate(snap);
  }

  getInspectedNote(): WallDecalPlacement | null {
    return this.inspectedNote;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    if (this.softwareGlPacingTimer) clearTimeout(this.softwareGlPacingTimer);
    if (this.idlePacingTimer) clearTimeout(this.idlePacingTimer);
    this.cleanupListeners();
    this.audio.stopTitleMusic();
    this.audio.dispose();
    this.clearMeshes();
    this.skyAndClouds.dispose();
    this.furnitureRenderer.dispose();
    this.propsRenderer.dispose();
    this.pixelSplashTex?.dispose();
    this.raiderRenderer.dispose();
    this.npcRenderer.dispose();
    this.infectedRenderer.dispose();
    this.wildlifeRenderer.dispose();
    this.lootRenderer.dispose();
    this.doorRenderer.dispose();
    this.workbenchRenderer.dispose();
    this.wytexGpu?.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.fallingLeafMesh.geometry.dispose();
    const leafMat = this.fallingLeafMesh.material as THREE.MeshBasicMaterial;
    leafMat.map?.dispose();
    leafMat.dispose();
    this.precipPoints.geometry.dispose();
    (this.precipPoints.material as THREE.Material).dispose();
    this.ambientBiomePoints.geometry.dispose();
    (this.ambientBiomePoints.material as THREE.Material).dispose();
    this.disconnectMultiplayer(false);
    this.bicycleRenderer.dispose();
    this.kayakRenderer.dispose();
    this.tumbleweedRenderer.dispose();
    this.remotePlayerRenderer.dispose();
    this.localPlayerRig.dispose();
    this.firstPersonLegs.dispose();
    this.pipScope?.dispose();
    this.pipScope = null;
    this.viewmodel.dispose();
    while (this.lodGroup.children.length > 0) {
      const m = this.lodGroup.children[0] as THREE.Mesh;
      this.lodGroup.remove(m);
      m.geometry.dispose();
    }
    this.lodTierMeshes.length = 0;
    this.lodPendingCtx = null;
    for (const g of this.debrisBoxGeoCache.values()) g.dispose();
    this.debrisBoxGeoCache.clear();
    this.crackOverlayMesh.geometry.dispose();
    this.crackOverlayMat.dispose();
    this.underwaterOverlayMesh.geometry.dispose();
    this.underwaterShaderMat.dispose();
    for (const t of this.crackOverlayTextures) t.dispose();
    this.crackOverlayTextures.length = 0;
    this.decalManager.dispose();
    this.stuckArrows.dispose();
    for (const slot of this.bloodMistSlots) {
      (slot.sprite.material as THREE.SpriteMaterial).dispose();
      this.scene.remove(slot.sprite);
    }
    this.bloodMistSlots.length = 0;
    this.bloodMistTex.dispose();
    for (const r of this.splashRings) {
      this.scene.remove(r.mesh);
      r.mat.dispose();
    }
    this.splashRings.length = 0;
    this.splashRingGeo.dispose();
    this.buildWireframe.geometry.dispose();
    (this.buildWireframe.material as THREE.Material).dispose();
    this.buildGhostMatValid.dispose();
    this.buildGhostMatBlocked.dispose();
    this.buildGhostInstanceMat.dispose();
    if (this.tracerSegments) {
      this.scene.remove(this.tracerSegments);
      this.tracerSegments.geometry.dispose();
      (this.tracerSegments.material as THREE.Material).dispose();
      this.tracerSegments = null;
    }
    for (const g of this.activeGoreGibs) this.scene.remove(g.mesh);
    this.activeGoreGibs.length = 0;
    for (const key of ['head', 'arm', 'leg'] as const) {
      this.goreGibPool[key].length = 0;
    }
    this.goreHeadGeo.dispose();
    this.goreArmGeo.dispose();
    this.goreLegGeo.dispose();
    this.goreGibMat.dispose();
    this.goreBoneMat.dispose();
    this.goreFleshTex?.dispose();
    this.goreBoneTex?.dispose();
    this.airdropCrateGeo?.dispose();
    this.airdropStrapGeo?.dispose();
    this.airdropChuteGeo?.dispose();
    if (this.airdropCrateMat) disposePbrMaterial(this.airdropCrateMat);
    if (this.airdropStrapMat) disposePbrMaterial(this.airdropStrapMat);
    if (this.airdropChuteMat) disposePbrMaterial(this.airdropChuteMat);
    if (this.airdropSteelMat) disposePbrMaterial(this.airdropSteelMat);
    if (this.airdropWoodMat) disposePbrMaterial(this.airdropWoodMat);
    if (this.airdropFlareMat) disposePbrMaterial(this.airdropFlareMat);
    for (const entry of this.airdropMeshes.values()) {
      this.scene.remove(entry.grp);
      this.disposeWorldEventVisual(entry.grp, entry.beaconMat);
    }
    this.airdropMeshes.clear();
    for (const entry of this.distressCacheMeshes.values()) {
      this.scene.remove(entry.grp);
      this.disposeWorldEventVisual(entry.grp, entry.beaconMat);
    }
    this.distressCacheMeshes.clear();
    if (this.cleanupElectronFullscreen) {
      this.cleanupElectronFullscreen();
      this.cleanupElectronFullscreen = null;
    }
    if (this.frameLimitTimer) {
      window.clearTimeout(this.frameLimitTimer);
      this.frameLimitTimer = 0;
    }
    if (this.rainPuddles) {
      this.rainPuddles.dispose();
      this.rainPuddles = null;
    }
    if (this.fxaaComposer) {
      this.disposeFxaaComposer();
    }
    this.unsubUpscalerProgress?.();
    this.unsubUpscalerProgress = undefined;
    if (this.fsrUpscaler) {
      this.fsrUpscaler.dispose();
      this.fsrUpscaler = null;
    }
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}