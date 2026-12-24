/**
 * Frontier Townsfolk NPCs, Quests & Native Plants/Fungi Field Guide
 *
 * - Named quest-giving survivors in Frontier Towns:
 *   1. Randy (Botanist & Outfitter): Wild Hemp & Yarrow harvest + Frontier Botany notes.
 *   2. Carol (Clinic Medic): Roadside Ambulance Trauma Medcase + Hemp CBD relief.
 *   3. Dale (Gun Shop & Rancher): Clear Outlaw Raiders / Bring Frontier Venison.
 * - Non-quest ordinary townsfolk (Harlan, Marge) adding lived-in frontier dialogue.
 * - Comprehensive Native Wyoming Plants & Fungi Guide rendered inside the [J] Notepad.
 */

import { BLOCK_IDS } from './catalog';
import { InfectedEntity, applyInfectedBallisticHit } from './infected';
import { RaiderEntity, applyRaiderHit, pickRaiderWeaponForRole, type RaiderRole } from './raiders';
import { HalfVoxelWorld, VOXEL_SIZE, findSafeTerrainSpawnY } from './voxelWorld';
import { sharedNpcTrappedRegister } from './aiTrappedRegister';
import { sharedNpcPathCache, resolveEntityVerticalMove } from './aiPathfinding';
import { getWeaponFireRateStats } from './combatRules';
import { computeStuckBlockJump } from './tacticsRules';
import { evaluateTownRescueState } from './townLayout';
import {
  createAiMind,
  provokeAiMind,
  stepAiMindMemory,
  selectAiTactic,
  computeHeadBodyAngles,
  selectHumanTacticalMode,
  getHumanTacticalPosture,
  type AiMindState,
  type HumanTacticalMode,
} from './aiMind';
import {
  classifyStealthLineOfSight,
  shouldInvestigatorDiscoverPlayer,
  type StealthCoverKind,
} from './stealthRules';

export type QuestStatus = 'available' | 'active' | 'completed';

const NPC_COMBAT_STEER_ANGLES = [0, 0.55, -0.55, 1.15, -1.15] as const;
const NPC_WALK_STEER_OFFSETS = [0, 0.48, -0.48, 0.98, -0.98, 1.5, -1.5] as const;

export interface FrontierQuest {
  id: string;
  giverNpcId: string;
  giverName: string;
  title: string;
  summary: string;
  objectiveText: string;
  status: QuestStatus;
  kind: 'gather_hemp_yarrow' | 'ambulance_medcase' | 'clear_raiders' | 'bring_venison';
  targetCount: number;
  currentCount: number;
  rewardText: string;
}

export interface FrontierNpc {
  id: string;
  name: string;
  role: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  shirtHex: number;
  pantsHex: number;
  hatHex?: number;
  questIds: string[];
  greeting: string;
  idleLines: string[];
  homeX: number;
  homeZ: number;
  townCenterX?: number;
  townCenterZ?: number;
  streetY?: number;
  vy?: number;
  tacticalMode?: HumanTacticalMode;
  inCover?: boolean;
  routineState?: 'stroll' | 'pause' | 'chat' | 'visit_house' | 'indoors' | 'exit_house';
  chatPartnerId?: string;
  chatCooldown?: number;
  chatReplyPending?: { partnerId: string; text: string; delay: number };
  indoorTimer?: number;
  houseVisitCooldown?: number;
  activeDoor?: {
    vx: number;
    vy: number;
    vz: number;
    outX: number;
    outZ: number;
    inX: number;
    inZ: number;
    opened?: boolean;
  };
  pendingDoorClose?: { vx: number; vy: number; vz: number; timer: number };
  targetX: number;
  targetZ: number;
  patrolTimer: number;
  stridePhase: number;
  moveSpeed: number;
  isAiming: boolean;
  fireCooldown: number;
  muzzleFlashTimer: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  hitFlashTimer: number;
  isSwimming?: boolean;
  isShopkeeper?: boolean;
  isDoctor?: boolean;
  isSeated?: boolean;
  weaponCode?: string;
  isWanderer?: boolean;
  groupId?: string;
  isLeader?: boolean;
  hostileToPlayer?: boolean;
  backpackHex?: number;
  gearVariant?: number;
  /** True for traveling merchant survivors walking town-to-town wearing heavy backpacks. */
  isTrader?: boolean;
  /** Town-to-town route waypoints for traveling traders. */
  tradeRoute?: Array<{ x: number; z: number }>;
  tradeRouteIdx?: number;
  /** True when the player is looking at this town/neutral NPC so they lower their weapon. */
  gunLowered?: boolean;
  /** Seconds since death (for corpse cleanup TTL). */
  deadAgeSec?: number;
  /** Modular AI mind decoupled from appearance/model/texture/weapon. */
  mind?: AiMindState;
  /** Relative head yaw in radians (clamped inside dead-zone solver). */
  headYaw?: number;
  /** World-space torso yaw in radians. */
  bodyYaw?: number;
  /** Subtle damage recoil twitch timer (seconds). */
  hitTwitchTimer?: number;
  /** Town identifier so all townsfolk in the same town react together. */
  townId?: string;
  /** Last suspected shooter / disturbance position when investigating stealth attacks or trees. */
  investigateX?: number;
  investigateZ?: number;
  investigateTimer?: number;
  investigateReason?: 'witness_kill' | 'foliage_spot' | 'sound' | 'last_known';
  /** Remaining duration of active melee swing animation (seconds). */
  meleeSwingTimer?: number;
  /** Remaining duration of active melee-only guard/block stance (seconds). */
  blockingTimer?: number;
  /** Severed gore limbs (hidden on rig & excluded from raycasts). */
  severedLimbs?: {
    head?: boolean;
    leftArm?: boolean;
    rightArm?: boolean;
    leftLeg?: boolean;
    rightLeg?: boolean;
  };
  /** Accumulated gore-capable hits per limb (living/town NPCs are tougher to dismember than zombies). */
  goreLimbHits?: Partial<Record<'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg', number>>;
  deathImpulseX?: number;
  deathImpulseZ?: number;
  /** Remaining duration of directional hit/shot stumble reaction (seconds). */
  stumbleTimer?: number;
  stumbleMaxTimer?: number;
  stumbleDirX?: number;
  stumbleDirZ?: number;
  stumbleZone?: 'head' | 'torso' | 'limbs';
  stumbleVariant?: number;
  woundedArm?: 'none' | 'left' | 'right';
  woundedLeg?: 'none' | 'left' | 'right';
  stowedWeapon?: string;
  disarmedFlee?: boolean;
  adsClose?: boolean;
}

export interface PlantGuideEntry {
  id: string;
  name: string;
  latinName: string;
  habitat: string;
  uses: string;
  caution: string;
  accentHex: string;
}

export const FRONTIER_PLANT_GUIDE: readonly PlantGuideEntry[] = [
  {
    id: 'wild_hemp',
    name: 'Wild Basin Hemp',
    latinName: 'Cannabis ruderalis',
    habitat: 'Abandoned ranch weed farms, sunlit creek bottoms, and dry meadows.',
    uses: 'Weave into Hemp Cloth, Hemp Tunic, and 20-slot Hemp Rucksack; roll calming Joints or distill CBD Tincture Oil at a Cooking & Herbal Bench.',
    caution: 'Highly flammable — torches and explosive blasts turn standing hemp fields into smoldering burnt ash.',
    accentHex: '#6fa458',
  },
  {
    id: 'psilocybin_cap',
    name: 'Psilocybin Meadow Cap',
    latinName: 'Psilocybe alpina',
    habitat: 'Sprouts organically beside fresh Cow Patties left by grazing pasture cattle.',
    uses: 'Heightens Perception & focus (+permanent Perception bonus), sharpens terrain contrast, and shifts depth-of-field.',
    caution: 'Strong sensory distortion for 75 seconds; harvest carefully in open daylight.',
    accentHex: '#a982d8',
  },
  {
    id: 'mountain_yarrow',
    name: 'Mountain Yarrow',
    latinName: 'Achillea millefolium',
    habitat: 'Sage plains, cabin clearings, and rocky foothills across the basin.',
    uses: 'Core clotting herb for Yarrow Field Bandages, Willow Painkillers, and CBD infusions.',
    caution: 'Safe raw in poultices; pair with clean cloth to halt heavy bleeding.',
    accentHex: '#d8c868',
  },
  {
    id: 'alpine_huckleberry',
    name: 'Wild Mountain Huckleberry',
    latinName: 'Vaccinium membranaceum',
    habitat: 'Understory of Old-Growth Ponderosa Pines, Blue Spruce, and Red Cedar groves.',
    uses: 'Immediate hydration and trail calories; key ingredient in Venison Pemmican.',
    caution: 'Gathering noise can startle nearby mule deer or elk.',
    accentHex: '#7e6ec4',
  },
  {
    id: 'old_growth_ponderosa',
    name: 'Old-Growth Ponderosa Pine',
    latinName: 'Pinus ponderosa',
    habitat: 'Deep conifer forests and ridge lines — massive 2×2 trunks towering over the valley.',
    uses: 'Cut with an Axe for Timber Logs or saw with a Carpenter Handsaw for bonus Milled Lumber.',
    caution: 'Felling the trunk collapses the full canopy cleanly — watch for falling needles.',
    accentHex: '#648a54',
  },
];

export function createInitialQuests(): FrontierQuest[] {
  return [
    {
      id: 'q_randy_botany',
      giverNpcId: 'npc_randy',
      giverName: 'Randy',
      title: 'Frontier Botany & Hemp Harvest',
      summary: 'Randy needs wild hemp and mountain yarrow to restock the town apothecary and mend canvas packs.',
      objectiveText: 'Harvest or hold 4 Wild Hemp & 2 Yarrow Herbs, then report to Randy.',
      status: 'available',
      kind: 'gather_hemp_yarrow',
      targetCount: 4,
      currentCount: 0,
      rewardText: 'Canvas Trail Daypack (18 slots) + Field Wristwatch + 120 Crafting XP',
    },
    {
      id: 'q_carol_ambulance',
      giverNpcId: 'npc_carol',
      giverName: 'Carol',
      title: 'Roadside Ambulance Medcase',
      summary: 'A county ambulance broke down along the valley road. Carol needs the Sealed Trauma Medcase inside its cabinet.',
      objectiveText: 'Loot the Sealed Trauma Medcase from the Roadside Ambulance and return to Carol.',
      status: 'available',
      kind: 'ambulance_medcase',
      targetCount: 1,
      currentCount: 0,
      rewardText: '3× CBD Tincture Oil + 3× Painkillers + 2× KI Tablets + 140 XP',
    },
    {
      id: 'q_dale_raiders',
      giverNpcId: 'npc_dale',
      giverName: 'Dale',
      title: 'Push Back the Outlaw Raiders',
      summary: 'Bandits moved into the nearby silo and crop farm. Dale is offering ammunition and a sidearm to whoever clears 2 raiders.',
      objectiveText: 'Defeat 2 Frontier Raiders and check back with Dale at the Gun Shop.',
      status: 'available',
      kind: 'clear_raiders',
      targetCount: 2,
      currentCount: 0,
      rewardText: 'Saddleline .30-30 Lever + 24 Rifle Rounds + 160 Combat XP',
    },
    {
      id: 'q_dale_venison',
      giverNpcId: 'npc_dale',
      giverName: 'Dale',
      title: 'Winter Smokehouse Rations',
      summary: 'The town larder is running thin before the next squall. Bring Dale 3 cuts of Raw Venison or Frontier Beef.',
      objectiveText: 'Hunt game for 3 Raw Venison and deliver them to Dale.',
      status: 'available',
      kind: 'bring_venison',
      targetCount: 3,
      currentCount: 0,
      rewardText: 'Compound Hunting Bow + 16 Broadhead Arrows + 150 Hunting XP',
    },
  ];
}

export function spawnFrontierTownNpcs(
  world: HalfVoxelWorld,
  townCenterX: number,
  townCenterZ: number,
): FrontierNpc[] {
  const specs: Array<{
    id: string;
    name: string;
    role: string;
    ox: number;
    oz: number;
    yaw: number;
    shirtHex: number;
    pantsHex: number;
    hatHex?: number;
    questIds: string[];
    greeting: string;
    idleLines: string[];
  }> = [
    {
      id: 'npc_randy',
      name: 'Randy',
      role: 'Botanist & Outfitter',
      ox: -5.5,
      oz: 3.5,
      yaw: 0.7,
      shirtHex: 0x5c754c,
      pantsHex: 0x453d34,
      hatHex: 0x735b3d,
      questIds: ['q_randy_botany'],
      greeting: "You walked away from that bush plane? Press [J] anytime for my plant notes — bring me Wild Hemp and Yarrow and I'll set you up with a real pack and wristwatch.",
      idleLines: [
        'Watch the pasture cows — meadow caps sprout right beside their patties.',
        'Torch fire will burn a dry hemp crop straight down to black ash.',
      ],
    },
    {
      id: 'npc_carol',
      name: 'Dr. Carol',
      role: 'Town Doctor',
      ox: 4.5,
      oz: 4.2,
      yaw: -0.9,
      shirtHex: 0xdce6e8,
      pantsHex: 0x3b4e5a,
      questIds: ['q_carol_ambulance'],
      greeting: "Sit still a second — that scar across your face still pulls tight when the weather shifts. I run the medical center; if you've got scrip, I'll stitch you back together.",
      idleLines: [
        "That scar's a clean story compared to the bites I've been sewing shut all week.",
        'Keep KI tablets handy if you go down into the subterranean Continuity Vault reactor shelters.',
        'Hemp CBD oil steadies your pulse better than whiskey ever did.',
      ],
    },
    {
      id: 'npc_dale',
      name: 'Dale',
      role: 'Gunsmith & Rancher',
      ox: 7.2,
      oz: -4.8,
      yaw: -2.2,
      shirtHex: 0x854c38,
      pantsHex: 0x333c4a,
      hatHex: 0x4a3b2c,
      questIds: ['q_dale_raiders', 'q_dale_venison'],
      greeting: "Outlaws have been skulking around the silos and farms. Stay low in tall grass — they don't spot you unless you step in their sights or fire loud within thirty blocks.",
      idleLines: [
        'Full Moon nights make the dead twice as stubborn and bring timber wolves close.',
        'A handsaw on pine logs gives you clean milled lumber for stairs and ladders.',
      ],
    },
    {
      id: 'npc_harlan',
      name: 'Harlan',
      role: 'Townsfolk Mechanic',
      ox: -9.0,
      oz: -5.5,
      yaw: 1.4,
      shirtHex: 0x625a4e,
      pantsHex: 0x383a40,
      questIds: [],
      greeting: "Heard there's an old doomsday vault tucked under a backyard shed somewhere out past the timberline. Heavy blast door and a long ladder drop.",
      idleLines: [
        'Red fuel barrels around the old wrecks will blow sky-high if a bullet clips them.',
        'Never swim deep until your endurance lungs build up.',
      ],
    },
    {
      id: 'npc_marge',
      name: 'Marge',
      role: 'General Store Keeper',
      ox: -1.2,
      oz: -7.0,
      yaw: 0.1,
      shirtHex: 0x7d5d63,
      pantsHex: 0x3f3c3a,
      questIds: [],
      greeting: "Grocery shelves are picked over, but you'll still find canned stew and huckleberries if you search the back rooms.",
      idleLines: [
        'Keep a watch on your wrist so you know when nightfall is rolling in.',
        'Stay warm when the chinook drops out.',
      ],
    },
    {
      id: 'npc_jed',
      name: 'Jed',
      role: 'Town Sheriff',
      ox: 2.8,
      oz: -1.8,
      yaw: 2.4,
      shirtHex: 0x3f4c59,
      pantsHex: 0x262d36,
      hatHex: 0x3d3326,
      questIds: [],
      greeting: "Keep your holster buttoned inside town limits. Raiders have been sending shotgun breathers and SMG flankers straight down the highway.",
      idleLines: [
        'Hear a sharp ping on your PDA? Check your map right away — could be a supply drop or an ambush.',
        'Watch for wolf packs after dusk; listen for their snarl before they lunge.',
      ],
    },
    {
      id: 'npc_tessa',
      name: 'Tessa',
      role: 'Town Blacksmith',
      ox: -11.5,
      oz: 1.5,
      yaw: 1.1,
      shirtHex: 0x5c3c2e,
      pantsHex: 0x2c2926,
      questIds: [],
      greeting: "The hotter your forge and the sharper your crafting skill, the better alloys and scrap you'll spot buried in the ore veins.",
      idleLines: [
        'Steel salvaged out past the mine adit holds an edge twice as long as iron.',
        'Keep a crowbar or pickaxe handy — bare hands won’t crack a heavy log or vein fast.',
      ],
    },
    {
      id: 'npc_otis',
      name: 'Otis',
      role: 'Homestead Cook',
      ox: 8.6,
      oz: 5.5,
      yaw: -1.5,
      shirtHex: 0xb8ad9c,
      pantsHex: 0x423e39,
      questIds: [],
      greeting: "Bring Lion's Mane or Reishi back from the conifers and I'll boil a broth that steadies your nerves better than canned beans.",
      idleLines: [
        'Avoid red-spotted Amanita caps unless you want a rough night.',
        'Cook your venison over open coals or it’ll turn your stomach.',
      ],
    },
    {
      id: 'npc_vera',
      name: 'Vera',
      role: 'Ridge Scout',
      ox: -3.2,
      oz: 9.8,
      yaw: 0.2,
      shirtHex: 0x4d5e42,
      pantsHex: 0x3b352c,
      hatHex: 0x594a38,
      questIds: [],
      greeting: "Every survivor gets a field PDA at the crash. Hit [M] to check fog-of-war routes, landmarks, and live radio event pings.",
      idleLines: [
        'Airdrops draw outlaw squads like flies — let the dead thin them out first.',
        'Kayaks sit moored along the riverbanks if you want to paddle quiet.',
      ],
    },
    {
      id: 'npc_buck',
      name: 'Buck',
      role: 'Radio Operator',
      ox: 11.0,
      oz: -2.0,
      yaw: -2.5,
      shirtHex: 0x52616e,
      pantsHex: 0x33383e,
      questIds: [],
      greeting: "My relay picks up supply drop beacons and bandit chatter across the basin. Your PDA pings automatically whenever a drop hits the sky.",
      idleLines: [
        'A slingshot and pocket rocks from the creek bed stay dead quiet near town.',
        'Fireflies drift closer if you hold still in the meadow at night.',
      ],
    },
  ];

  const isValidStreetSpawn = (wx: number, wz: number, centerStreetY: number): { ok: boolean; y: number } => {
    world.ensureColumn(Math.floor(wx / 8), Math.floor(wz / 8));
    const gy = world.getStandableTerrainHeightAt(wx, wz);
    const vx = Math.floor(wx / VOXEL_SIZE);
    const vz = Math.floor(wz / VOXEL_SIZE);
    const vy = Math.floor((gy - 0.08) / VOXEL_SIZE);
    const floorBlk = world.getBlock(vx, vy, vz);
    // Reject roof tiles, shingles, roof stairs, water, leaves, or elevated walls (only spawn on street/plaza/natural ground!)
    const isStreetOrGround =
      floorBlk === BLOCK_IDS.ASPHALT_HIGHWAY ||
      floorBlk === BLOCK_IDS.CRACKED_ASPHALT ||
      floorBlk === BLOCK_IDS.PACKED_RANCH_DIRT ||
      floorBlk === BLOCK_IDS.POURED_CONCRETE ||
      world.isNaturalTerrainBlock(floorBlk);
    if (!isStreetOrGround) return { ok: false, y: gy };
    // Verify clear headroom and no solid blocks directly above (prevents spawning inside roofs or clipped in walls)
    if (world.collidesBox(wx, gy + 0.06, wz, 0.34, 1.75)) return { ok: false, y: gy };
    // Ensure not perched high above street level (> 1.4m above town center street height)
    if (gy > centerStreetY + 1.4) return { ok: false, y: gy };
    return { ok: true, y: gy };
  };

  // Compute safe street elevation once (never catches roofs/canopies/signs)
  world.ensureColumn(Math.floor(townCenterX / 8), Math.floor(townCenterZ / 8));
  const rawCenterGround = world.getStandableTerrainHeightAt(townCenterX, townCenterZ);
  const centerSafe = findSafeTerrainSpawnY(world, townCenterX, townCenterZ, 0.34, 1.75, rawCenterGround + 2.0);
  const centerStreetY = centerSafe.ok ? Math.min(rawCenterGround, centerSafe.y) : rawCenterGround;

  return specs.map((s, idx) => {
    let x = townCenterX + s.ox;
    let z = townCenterZ + s.oz;
    let check = isValidStreetSpawn(x, z, centerStreetY);
    if (!check.ok) {
      // Spiral search along Main Street & town plaza (z near townCenterZ ± 3m) for clean ground
      outer: for (let r = 1; r <= 14; r++) {
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2 + idx * 0.5;
          const cx = townCenterX + Math.cos(ang) * r * 1.4;
          const cz = townCenterZ + Math.sin(ang) * Math.min(3.0, r * 0.5);
          const candidate = isValidStreetSpawn(cx, cz, centerStreetY);
          if (candidate.ok) {
            x = cx;
            z = cz;
            check = candidate;
            break outer;
          }
        }
      }
    }
    const fallback = findSafeTerrainSpawnY(world, x, z, 0.32, 1.75, centerStreetY + 1.2);
    const y = check.ok ? check.y : (fallback.ok ? Math.min(fallback.y, centerStreetY + 1.4) : centerStreetY);
    return {
      id: s.id,
      name: s.name,
      role: s.role,
      x,
      y,
      z,
      yaw: s.yaw,
      shirtHex: s.shirtHex,
      pantsHex: s.pantsHex,
      hatHex: s.hatHex,
      questIds: s.questIds,
      greeting: s.greeting,
      idleLines: s.idleLines,
      homeX: x,
      homeZ: z,
      townCenterX,
      townCenterZ,
      townId: `town_${Math.round(townCenterX)}_${Math.round(townCenterZ)}`,
      streetY: y,
      vy: 0,
      routineState: idx % 2 === 0 ? 'stroll' : 'pause',
      targetX: x,
      targetZ: z,
      patrolTimer: 2.5 + (s.name.length % 4),
      stridePhase: 0,
      moveSpeed: 0,
      isAiming: false,
      fireCooldown: 0.4,
      muzzleFlashTimer: 0,
      hp: 120,
      maxHp: 120,
      alive: true,
      hitFlashTimer: 0,
      isShopkeeper: s.id === 'npc_marge' || s.id === 'npc_carol' || s.id === 'npc_dale' || s.id === 'npc_tessa',
      isDoctor: s.id === 'npc_carol' || s.role.toLowerCase().includes('doctor'),
      isSeated: s.id === 'npc_carol',
      weaponCode:
        s.id === 'npc_jed'
          ? 'wpn_trench_1897'
          : s.id === 'npc_dale'
            ? 'wpn_3030_lever'
            : s.id === 'npc_buck'
              ? 'wpn_mp5_smg'
              : s.id === 'npc_vera'
                ? 'wpn_ar15_556'
                : s.id === 'npc_carol'
                  ? 'wpn_9mm_pistol'
                  : s.id === 'npc_marge'
                    ? 'wpn_dbl_12ga'
                    : s.id === 'npc_tessa'
                      ? 'melee_axe'
                      : s.id === 'npc_harlan'
                        ? 'melee_pipe'
                        : s.id === 'npc_otis'
                          ? 'melee_machete'
                          : 'melee_bat',
    };
  });
}

export interface TownNpcShotEvent {
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  hitInfectedId?: number;
  killedInfectedId?: number;
  hitRaiderId?: number;
  killedRaiderId?: number;
  hitPlayer?: boolean;
  playerDamage?: number;
  isMelee?: boolean;
  npcName: string;
}

export interface TownNpcDoorEvent {
  vx: number;
  vy: number;
  vz: number;
  open: boolean;
  npcName: string;
}

export interface TownNpcSpeechEvent {
  npcId: string;
  speaker: string;
  text: string;
  x: number;
  y: number;
  z: number;
}

export interface TownNpcOutEvents {
  doorEvents: TownNpcDoorEvent[];
  speechEvents: TownNpcSpeechEvent[];
  discoveredPlayerEvents?: Array<{
    npcId: string;
    npcName: string;
    townId?: string;
    reason: string;
    newlyHostileCount: number;
  }>;
}

interface TownDoorwayEntry {
  vx: number;
  vy: number;
  vz: number;
  outX: number;
  outZ: number;
  inX: number;
  inZ: number;
}

const TOWN_NPC_CHAT_EXCHANGES: ReadonlyArray<[string, string]> = [
  ['Quiet morning so far.', 'Too quiet. Keep your rifle handy by dusk.'],
  ['Saw smoke past the north ridge last night.', 'Could be raiders, or another stray camp.'],
  ['Storehouse is low on clean bandages.', 'Marge mentioned trading extra herbs for brass.'],
  ['Heard wolves down by the creek bend.', 'Good thing the lanterns stay lit till dawn.'],
  ['Did you patch that porch shutter yet?', 'Got timber stacked inside. Doing it after watch.'],
  ['Any word on the supply road?', 'Still washed out near the timber bridge.'],
  ['Smells like rain rolling off the valley.', 'Fine by me—keeps the dust down on Main Street.'],
  ['Someone spotted a stranger near the crash site.', 'If they keep their barrel down, they’re welcome here.'],
  ['Drifters camped east of the pine line.', 'As long as they keep raiders off the bridge, I don’t mind.'],
  ['Those old vault hatches go deep.', 'Nobody comes back up from down there smiling.'],
  ['Elk ran straight across the meadow at dawn.', 'Something hungry must’ve spooked the whole herd.'],
  ['Keep your ears open near the water.', 'Big splashes mean someone slipped off the bank—or worse.'],
];

const WANDERER_NAMES = [
  'Keller', 'Tessa', 'Boone', 'Nadia', 'Calloway', 'Hollis', 'Mara', 'Gideon', 'Sera', 'Vance', 'Juno', 'Mercer',
];
const WANDERER_ROLES = [
  'Trail Scavenger', 'Scout', 'Drifter', 'Field Medic', 'Trapper', 'Courier',
];
const WANDERER_SHIRTS = [0x4c5d47, 0x6b5642, 0x3e525c, 0x734538, 0x5c5c52, 0x4b4439];
const WANDERER_PANTS = [0x3b444f, 0x423e36, 0x343832, 0x4c3f34];
const WANDERER_PACKS = [0x594a34, 0x46523d, 0x6c5138, 0x3d4147];
const WANDERER_WEAPONS = ['wpn_3030_lever', 'wpn_9mm_pistol', 'wpn_22lr_trail', 'wpn_trench_1897'];

let nextWandererSeq = 1;

/**
 * Spawns a neutral wandering Survivor NPC or small group (1 leader + followers) with distinct gear/backpacks.
 * Neutral until attacked by the player; actively fights nearby zombies and raiders!
 */
export function spawnWanderingSurvivorGroup(
  world: HalfVoxelWorld,
  cx: number,
  cz: number,
  count: number,
): FrontierNpc[] {
  const groupId = `surv_grp_${nextWandererSeq}`;
  const out: FrontierNpc[] = [];
  for (let i = 0; i < count; i++) {
    const seq = nextWandererSeq++;
    const ang = (i / Math.max(1, count)) * Math.PI * 2;
    const sx = cx + (i === 0 ? 0 : Math.cos(ang) * 1.9);
    const sz = cz + (i === 0 ? 0 : Math.sin(ang) * 1.9);
    world.ensureColumn(Math.floor(sx / 8), Math.floor(sz / 8));
    const grounded = findSafeTerrainSpawnY(world, sx, sz, 0.24, 1.72);
    const name = WANDERER_NAMES[seq % WANDERER_NAMES.length];
    const role = WANDERER_ROLES[seq % WANDERER_ROLES.length];
    // Dynamic rarity-weighted weapon assignment (common gear frequent, top-tier rare!)
    const roleClasses: RaiderRole[] = ['pistol', 'lever', 'shotgunner', 'rifle', 'smg', 'sniper', 'bat', 'axe'];
    const pickedRole = roleClasses[seq % roleClasses.length];
    const dynWeapon = pickRaiderWeaponForRole(pickedRole);
    const spawnY = grounded.ok ? grounded.y : world.getStandableTerrainHeightAt(grounded.x, grounded.z);
    out.push({
      id: `wanderer_${seq}`,
      name,
      role: i === 0 && count > 1 ? `${role} (Leader)` : role,
      x: grounded.x,
      y: spawnY,
      z: grounded.z,
      streetY: spawnY,
      vy: 0,
      yaw: ang,
      shirtHex: WANDERER_SHIRTS[seq % WANDERER_SHIRTS.length],
      pantsHex: WANDERER_PANTS[seq % WANDERER_PANTS.length],
      hatHex: seq % 2 === 0 ? 0x3b352d : 0x5c4f3e,
      backpackHex: WANDERER_PACKS[seq % WANDERER_PACKS.length],
      gearVariant: seq % 4,
      questIds: [],
      greeting:
        i === 0 && count > 1
          ? `Easy there, traveler. Keep your weapon low and my group stays friendly.`
          : `Don’t shoot — just passing through. Watch out for raiders and the dead.`,
      idleLines: [
        'Stay low if you see torn tarps or spikes ahead.',
        'Found an old stairwell hatch earlier. Glowing green down there.',
        'Keep your pack light and ammo dry.',
      ],
      homeX: cx,
      homeZ: cz,
      targetX: grounded.x,
      targetZ: grounded.z,
      patrolTimer: 2 + (seq % 5),
      stridePhase: 0,
      moveSpeed: 1.55,
      isAiming: false,
      fireCooldown: 0.6,
      muzzleFlashTimer: 0,
      hp: 95,
      maxHp: 95,
      alive: true,
      hitFlashTimer: 0,
      weaponCode: dynWeapon,
      isWanderer: true,
      groupId,
      isLeader: i === 0,
      hostileToPlayer: false,
    });
  }
  return out;
}

/**
 * Spawns a roaming faction exploration squad (2-3 armed scouts in matching faction colors).
 * Uses the existing FrontierNpc renderer & modular AI mind.
 */
export function spawnFactionExplorationSquad(
  world: HalfVoxelWorld,
  cx: number,
  cz: number,
  factionId: string,
  factionName: string,
  paletteHex: number,
  count = 3,
): FrontierNpc[] {
  const out: FrontierNpc[] = [];
  const groupId = `faction_squad_${factionId}_${nextWandererSeq}`;
  const clampedCount = Math.max(2, Math.min(4, count));
  const darkPants = 0x2c3035;
  for (let i = 0; i < clampedCount; i++) {
    const seq = nextWandererSeq++;
    const ang = (i / clampedCount) * Math.PI * 2;
    const sx = cx + (i === 0 ? 0 : Math.cos(ang) * 2.1);
    const sz = cz + (i === 0 ? 0 : Math.sin(ang) * 2.1);
    world.ensureColumn(Math.floor(sx / 8), Math.floor(sz / 8));
    const grounded = findSafeTerrainSpawnY(world, sx, sz, 0.24, 1.72);
    const name = WANDERER_NAMES[seq % WANDERER_NAMES.length];
    const roleClasses: RaiderRole[] = ['pistol', 'lever', 'shotgunner', 'rifle', 'smg'];
    const pickedRole = roleClasses[(seq + i) % roleClasses.length];
    const dynWeapon = pickRaiderWeaponForRole(pickedRole);
    const isCinder = factionId === 'cinder_pact';
    out.push({
      id: `squad_${factionId}_${seq}`,
      name,
      role: i === 0 ? `${factionName} Scout Lead` : `${factionName} Patrol`,
      x: grounded.x,
      y: grounded.y,
      z: grounded.z,
      streetY: grounded.y,
      vy: 0,
      yaw: ang,
      shirtHex: paletteHex,
      pantsHex: darkPants,
      hatHex: paletteHex,
      backpackHex: 0x3b3830,
      gearVariant: (seq + i) % 4,
      questIds: [],
      greeting: isCinder
        ? `Cinder Pact holds this sector. Keep moving.`
        : `${factionName} survey squad — watching the borders.`,
      idleLines: [
        `Mapping frontier ground for ${factionName}.`,
        'Border hexes shift every couple days out here.',
        'Watch for raiders crossing into claimed turf.',
      ],
      homeX: cx,
      homeZ: cz,
      targetX: grounded.x,
      targetZ: grounded.z,
      patrolTimer: 1.5 + (seq % 4),
      stridePhase: 0,
      moveSpeed: 1.75,
      isAiming: false,
      fireCooldown: 0.55,
      muzzleFlashTimer: 0,
      hp: 105,
      maxHp: 105,
      alive: true,
      hitFlashTimer: 0,
      weaponCode: dynWeapon,
      isWanderer: true,
      groupId,
      isLeader: i === 0,
      hostileToPlayer: false,
      mind: createAiMind(isCinder ? 'hostile_raider' : 'neutral_guard'),
    });
  }
  return out;
}

const TRADER_NAMES = ['Silas', 'Mae', 'Cal', 'June', 'Hector', 'Nell'];

/**
 * Pure helper to advance a traveling trader's route waypoint when reached.
 */
export function advanceTraderRouteWaypoint(
  npc: Pick<FrontierNpc, 'x' | 'z' | 'tradeRoute' | 'tradeRouteIdx' | 'targetX' | 'targetZ'>,
  reachDistM = 4.5,
): boolean {
  const route = npc.tradeRoute;
  if (!route || route.length === 0) return false;
  const idx = Math.max(0, Math.min(route.length - 1, npc.tradeRouteIdx ?? 0));
  const wp = route[idx];
  const dist = Math.hypot(wp.x - npc.x, wp.z - npc.z);
  if (dist <= reachDistM) {
    const nextIdx = (idx + 1) % route.length;
    npc.tradeRouteIdx = nextIdx;
    npc.targetX = route[nextIdx].x;
    npc.targetZ = route[nextIdx].z;
    return true;
  }
  npc.targetX = wp.x;
  npc.targetZ = wp.z;
  return false;
}

/**
 * Spawns a neutral traveling trader survivor wearing a heavy expedition backpack
 * who walks between frontier town centers and offers shop trade.
 */
export function spawnTravelingTraderSurvivor(
  world: HalfVoxelWorld,
  routeWaypoints: Array<{ x: number; z: number }>,
  startIndex = 0,
): FrontierNpc {
  const seq = nextWandererSeq++;
  const safeRoute = routeWaypoints.length > 0 ? routeWaypoints : [{ x: 0, z: 0 }];
  const sIdx = Math.max(0, startIndex % safeRoute.length);
  const start = safeRoute[sIdx];
  const nextIdx = (sIdx + 1) % safeRoute.length;
  world.ensureColumn(Math.floor(start.x / 8), Math.floor(start.z / 8));
  const grounded = findSafeTerrainSpawnY(world, start.x, start.z, 0.24, 1.72);
  const name = TRADER_NAMES[seq % TRADER_NAMES.length];
  const dynWeapon = pickRaiderWeaponForRole(seq % 3 === 0 ? 'shotgunner' : seq % 2 === 0 ? 'lever' : 'pistol');
  return {
    id: `trader_${seq}`,
    name: `${name} (Caravan)`,
    role: 'Traveling Trader',
    x: grounded.x,
    y: grounded.y,
    z: grounded.z,
    streetY: grounded.y,
    vy: 0,
    yaw: 0,
    shirtHex: 0x6f5538,
    pantsHex: 0x3c4348,
    hatHex: 0x4b3824,
    backpackHex: 0x7b5630,
    gearVariant: 3,
    questIds: [],
    greeting: 'Hauling supplies between towns. Need ammo, meds, or trail rations?',
    idleLines: [
      'Road between towns gets rougher after dusk.',
      'Got fresh cartridges and canned goods in the pack.',
      'Keep your iron holstered and we can trade fair.',
    ],
    homeX: start.x,
    homeZ: start.z,
    targetX: safeRoute[nextIdx].x,
    targetZ: safeRoute[nextIdx].z,
    patrolTimer: 12,
    stridePhase: 0,
    moveSpeed: 1.45,
    isAiming: false,
    gunLowered: true,
    fireCooldown: 0.7,
    muzzleFlashTimer: 0,
    hp: 115,
    maxHp: 115,
    alive: true,
    hitFlashTimer: 0,
    isShopkeeper: true,
    isWanderer: true,
    isTrader: true,
    tradeRoute: safeRoute,
    tradeRouteIdx: nextIdx,
    weaponCode: dynWeapon,
    hostileToPlayer: false,
  };
}

/**
 * Returns true when two NPCs belong to the same settlement town (excludes wanderers & traveling traders).
 */
export function areNpcsSameTown(a: FrontierNpc, b: FrontierNpc): boolean {
  if (a.isWanderer || b.isWanderer || a.isTrader || b.isTrader) return false;
  if (a.townId && b.townId) return a.townId === b.townId;
  if (
    a.townCenterX !== undefined &&
    a.townCenterZ !== undefined &&
    b.townCenterX !== undefined &&
    b.townCenterZ !== undefined
  ) {
    return Math.hypot(a.townCenterX - b.townCenterX, a.townCenterZ - b.townCenterZ) <= 96;
  }
  return false;
}

/**
 * Computes stealth cover kind between two 3D points using world voxel raycasts.
 * Solid blocks ('solid') completely conceal the player for stealth assassination;
 * tree leaves/bushes ('foliage') conceal at range but draw AI to walk over and inspect!
 */
export function getNpcStealthCover(
  world: HalfVoxelWorld,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): StealthCoverKind {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.25) return 'open';
  const ndx = dx / dist;
  const ndy = dy / dist;
  const ndz = dz / dist;
  const solidHit = world.raycast(ax, ay, az, ndx, ndy, ndz, dist, false);
  const foliageHit = world.raycast(ax, ay, az, ndx, ndy, ndz, dist, true);
  return classifyStealthLineOfSight(
    solidHit ? solidHit.distanceM : null,
    foliageHit ? foliageHit.distanceM : null,
    dist,
  );
}

/**
 * Turns ALL living NPCs in the same town (and same squad groupId) hostile toward `(targetX, targetZ)`.
 */
export function turnTownHostile(
  anchorNpc: FrontierNpc,
  allNpcs: FrontierNpc[],
  targetX: number,
  targetZ: number,
): FrontierNpc[] {
  const newlyHostile: FrontierNpc[] = [];
  const ensureMind = (target: FrontierNpc): AiMindState => {
    if (!target.mind) {
      const hasRanged = !target.weaponCode || !target.weaponCode.startsWith('melee_');
      target.mind = createAiMind(target.isShopkeeper ? 'neutral_guard' : 'defensive_survivor', {
        hostileToPlayer: Boolean(target.hostileToPlayer),
        hasRangedWeapon: hasRanged,
        bodyYaw: target.bodyYaw ?? target.yaw,
      });
    }
    return target.mind;
  };
  for (const other of allNpcs) {
    if (!other.alive) continue;
    const sameTown = areNpcsSameTown(anchorNpc, other);
    const sameGroup = Boolean(anchorNpc.groupId && other.groupId === anchorNpc.groupId);
    if (other.id !== anchorNpc.id && !sameTown && !sameGroup) continue;
    const wasHostile = Boolean(other.hostileToPlayer || other.mind?.hostileToPlayer);
    other.hostileToPlayer = true;
    other.investigateTimer = 0;
    other.investigateX = undefined;
    other.investigateZ = undefined;
    other.investigateReason = undefined;
    provokeAiMind(ensureMind(other), targetX, targetZ);
    if (!wasHostile) newlyHostile.push(other);
  }
  return newlyHostile;
}

/**
 * Applies damage to a Frontier/Wandering NPC.
 * - If attacked loudly / seen (`!opts?.stealthAssassination`), ALL living NPCs in the same town AND groupmates turn hostile!
 * - If executed via unseen stealth assassination (`opts?.stealthAssassination === true`), the rest of the town stays calm unless they discover you.
 */
export function applyNpcHit(
  npc: FrontierNpc,
  damage: number,
  allNpcs?: FrontierNpc[],
  fromPlayer = false,
  attackerX?: number,
  attackerZ?: number,
  opts?: { stealthAssassination?: boolean; zone?: 'head' | 'torso' | 'limbs'; goreLimb?: 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg' },
): { killed: boolean; provoked: FrontierNpc[] } {
  const provoked: FrontierNpc[] = [];
  if (!npc.alive) return { killed: false, provoked };
  const zone = opts?.zone ?? 'torso';
  npc.hp = Math.max(0, npc.hp - Math.max(1, damage));
  npc.hitFlashTimer = 0.14;
  // Persistent limb wounds: leg -> limp slower, support arm on 2H -> pistol, shooting arm -> stow & flee
  const hitLimb = opts?.goreLimb;
  if (npc.hp > 0 && (zone === 'limbs' || hitLimb)) {
    if (hitLimb === 'leftLeg' || hitLimb === 'rightLeg') {
      npc.woundedLeg = hitLimb === 'leftLeg' ? 'left' : 'right';
    } else if (hitLimb === 'leftArm' || hitLimb === 'rightArm') {
      npc.woundedArm = hitLimb === 'leftArm' ? 'left' : 'right';
      const wCode = npc.weaponCode ?? '';
      const isMeleeWpn = wCode.startsWith('melee_');
      const isPistol =
        wCode === 'wpn_9mm_pistol' ||
        wCode === 'wpn_1911_45_acp' ||
        wCode === 'wpn_357_revolver' ||
        wCode === 'wpn_22lr_trail' ||
        wCode === 'wpn_deagle_50_ae';
      const isUnarmed = wCode === '' || wCode === 'none';
      if (!isUnarmed && !isMeleeWpn) {
        if (hitLimb === 'leftArm' && !isPistol) {
          npc.stowedWeapon = wCode;
          npc.weaponCode = 'wpn_9mm_pistol';
        } else {
          npc.stowedWeapon = wCode;
          npc.weaponCode = 'none';
          npc.disarmedFlee = true;
        }
      } else if (hitLimb === 'rightArm') {
        npc.disarmedFlee = true;
      }
    }
  }
  const stumbleDur = zone === 'head' ? 0.56 : zone === 'limbs' ? 0.46 : 0.36;
  npc.hitTwitchTimer = stumbleDur;
  npc.stumbleTimer = stumbleDur;
  npc.stumbleMaxTimer = stumbleDur;
  npc.stumbleZone = zone;
  npc.stumbleVariant = ((npc.stumbleVariant ?? Math.abs(Math.floor(npc.x * 11 + npc.z * 7))) + 1 + (zone === 'head' ? 2 : zone === 'limbs' ? 1 : 0)) & 3;
  if (attackerX !== undefined && attackerZ !== undefined) {
    const dx = npc.x - attackerX;
    const dz = npc.z - attackerZ;
    const dLen = Math.hypot(dx, dz) || 1;
    npc.stumbleDirX = dx / dLen;
    npc.stumbleDirZ = dz / dLen;
  } else {
    npc.stumbleDirX = -Math.sin(npc.yaw);
    npc.stumbleDirZ = -Math.cos(npc.yaw);
  }
  const ensureMind = (target: FrontierNpc): AiMindState => {
    if (!target.mind) {
      const hasRanged = !target.weaponCode || !target.weaponCode.startsWith('melee_');
      target.mind = createAiMind(target.isShopkeeper ? 'neutral_guard' : 'defensive_survivor', {
        hostileToPlayer: Boolean(target.hostileToPlayer),
        hasRangedWeapon: hasRanged,
        bodyYaw: target.bodyYaw ?? target.yaw,
      });
    }
    return target.mind;
  };
  if (fromPlayer) {
    const tx = attackerX ?? npc.x;
    const tz = attackerZ ?? npc.z;
    const isStealth = Boolean(opts?.stealthAssassination);
    const wasHostile = Boolean(npc.hostileToPlayer || npc.mind?.hostileToPlayer);
    if (!isStealth || npc.hp > 0) {
      npc.hostileToPlayer = true;
      provokeAiMind(ensureMind(npc), tx, tz);
      if (!wasHostile) provoked.push(npc);
    }
    if (!isStealth && allNpcs) {
      const mates = turnTownHostile(npc, allNpcs, tx, tz);
      for (const m of mates) {
        if (!provoked.some((p) => p.id === m.id)) provoked.push(m);
      }
    }
  }
  if (npc.hp <= 0) {
    npc.alive = false;
    npc.deathImpulseX = (npc.stumbleDirX ?? 0) * (zone === 'head' ? 3.0 : 2.3);
    npc.deathImpulseZ = (npc.stumbleDirZ ?? 0) * (zone === 'head' ? 3.0 : 2.3);
    return { killed: true, provoked };
  }
  return { killed: false, provoked };
}

/**
 * Grounded Frontier Townsfolk plaza patrol, house visits with doors,
 * ambient town conversations & mutual carbine defense against zombies or raiders.
 */
let npcAiTick = 0;
let globalNpcChatCooldown = 0;
const npcThreatCache = new Map<string, { kind: 'none' | 'infected' | 'raider' | 'player'; infId?: number; raiderId?: number; dist: number }>();
const townDoorwayCache = new Map<string, { lastScanTick: number; doors: TownDoorwayEntry[] }>();
const npcGroundCache = new Map<string, { floorY: number; wSurf: number }>();
const _npcRaiderById = new Map<number, RaiderEntity>();
const _npcInfectedById = new Map<number, InfectedEntity>();

export function resetNpcAiCaches(): void {
  npcAiTick = 0;
  globalNpcChatCooldown = 0;
  npcThreatCache.clear();
  townDoorwayCache.clear();
  npcGroundCache.clear();
  _npcRaiderById.clear();
  _npcInfectedById.clear();
  sharedNpcTrappedRegister.resetAll();
  sharedNpcPathCache.resetAll();
}

export function invalidateNpcGroundCache(npcId?: string): void {
  if (npcId !== undefined) npcGroundCache.delete(npcId);
  else npcGroundCache.clear();
}

function isPineDoorBlock(id: number): boolean {
  return id === BLOCK_IDS.PINE_DOOR_PANEL || id === BLOCK_IDS.PINE_DOOR_OPEN;
}

function hasRoofOverhead(world: HalfVoxelWorld, vx: number, startVy: number, vz: number): boolean {
  const maxVy = Math.min(world.sizeY - 1, startVy + 14);
  for (let y = startVy + 3; y <= maxVy; y++) {
    const id = world.getBlock(vx, y, vz);
    if (id !== BLOCK_IDS.AIR && id !== BLOCK_IDS.SNOWMELT_WATER && world.isSolid(vx, y, vz)) {
      return true;
    }
  }
  return false;
}

function getTownDoorways(world: HalfVoxelWorld, centerX: number, centerZ: number, refY: number): TownDoorwayEntry[] {
  const key = `${Math.round(centerX)},${Math.round(centerZ)}`;
  const cached = townDoorwayCache.get(key);
  if (cached && npcAiTick - cached.lastScanTick < 900) {
    return cached.doors;
  }
  const doors: TownDoorwayEntry[] = [];
  const cvx = Math.floor(centerX / VOXEL_SIZE);
  const cvz = Math.floor(centerZ / VOXEL_SIZE);
  const baseVy = Math.max(2, Math.floor(refY / VOXEL_SIZE));
  const minVy = Math.max(1, baseVy - 3);
  const maxVy = Math.min(world.sizeY - 3, baseVy + 4);
  const scanRadVox = 144; // 72m radius covers expanded procedural town footprint
  const isDoorAny = (bid: number) =>
    isPineDoorBlock(bid) || bid === BLOCK_IDS.IRON_DOOR_CLOSED || bid === BLOCK_IDS.IRON_DOOR_OPEN;

  for (let vz = cvz - scanRadVox; vz <= cvz + scanRadVox; vz += 1) {
    for (let vx = cvx - scanRadVox; vx <= cvx + scanRadVox; vx += 1) {
      for (let vy = minVy; vy <= maxVy; vy++) {
        const id = world.getBlock(vx, vy, vz);
        if (!isDoorAny(id)) continue;
        // Anchor only at the bottom voxel of a contiguous doorway column
        if (isDoorAny(world.getBlock(vx, vy - 1, vz))) continue;
        // Determine perpendicular axis (open air on both sides vs solid wall jambs)
        const wSolid = world.isSolid(vx - 1, vy, vz) && !isDoorAny(world.getBlock(vx - 1, vy, vz));
        const eSolid = world.isSolid(vx + 1, vy, vz) && !isDoorAny(world.getBlock(vx + 1, vy, vz));
        const nSolid = world.isSolid(vx, vy, vz - 1) && !isDoorAny(world.getBlock(vx, vy, vz - 1));
        const sSolid = world.isSolid(vx, vy, vz + 1) && !isDoorAny(world.getBlock(vx, vy, vz + 1));

        let dx = 0;
        let dz = 0;
        if (wSolid && eSolid && !nSolid && !sSolid) {
          dz = 1;
        } else if (nSolid && sSolid && !wSolid && !eSolid) {
          dx = 1;
        } else if (!nSolid && !sSolid) {
          dz = 1;
        } else if (!wSolid && !eSolid) {
          dx = 1;
        } else {
          continue;
        }

        const roofPos =
          hasRoofOverhead(world, vx + dx * 2, vy, vz + dz * 2) ||
          hasRoofOverhead(world, vx + dx * 4, vy, vz + dz * 4);
        const roofNeg =
          hasRoofOverhead(world, vx - dx * 2, vy, vz - dz * 2) ||
          hasRoofOverhead(world, vx - dx * 4, vy, vz - dz * 4);
        if (roofPos === roofNeg && !roofPos) continue; // Skip free-standing doors with no roof

        const inSign = roofPos && !roofNeg ? 1 : roofNeg && !roofPos ? -1 : 1;
        const outSign = -inSign;
        const cxM = (vx + 0.5) * VOXEL_SIZE;
        const czM = (vz + 0.5) * VOXEL_SIZE;
        doors.push({
          vx,
          vy,
          vz,
          inX: cxM + dx * inSign * 2.6,
          inZ: czM + dz * inSign * 2.6,
          outX: cxM + dx * outSign * 1.65,
          outZ: czM + dz * outSign * 1.65,
        });
        if (doors.length >= 96) break;
      }
      if (doors.length >= 96) break;
    }
    if (doors.length >= 96) break;
  }

  townDoorwayCache.set(key, { lastScanTick: npcAiTick, doors });
  return doors;
}

function findClosedDoorBetween(
  world: HalfVoxelWorld,
  x: number,
  y: number,
  z: number,
  ang: number,
): { vx: number; vy: number; vz: number } | null {
  const feetVy = Math.max(0, Math.floor((y + 0.25) / VOXEL_SIZE));
  const sinA = Math.sin(ang);
  const cosA = Math.cos(ang);
  for (const distM of [0.68, 1.15]) {
    const checkX = x + sinA * distM;
    const checkZ = z + cosA * distM;
    const vx = Math.floor(checkX / VOXEL_SIZE);
    const vz = Math.floor(checkZ / VOXEL_SIZE);
    for (let dy = 0; dy <= 2; dy++) {
      const bid = world.getBlock(vx, feetVy + dy, vz);
      if (bid === BLOCK_IDS.PINE_DOOR_PANEL) {
        let botVy = feetVy + dy;
        while (botVy > 0 && world.getBlock(vx, botVy - 1, vz) === BLOCK_IDS.PINE_DOOR_PANEL) {
          botVy--;
        }
        return { vx, vy: botVy, vz };
      }
    }
  }
  return null;
}

export function stepTownNpcsCombat(
  npcs: FrontierNpc[],
  infected: InfectedEntity[],
  raiders: RaiderEntity[],
  world: HalfVoxelWorld,
  dt: number,
  playerX?: number,
  playerZ?: number,
  outEvents?: TownNpcOutEvents,
  playerYaw?: number,
  playerY?: number,
  playerStance: 'stand' | 'crouch' | 'prone' = 'stand',
  playerVulnerable = true,
): TownNpcShotEvent[] {
  npcAiTick = (npcAiTick + 1) | 0;
  if (globalNpcChatCooldown > 0) globalNpcChatCooldown = Math.max(0, globalNpcChatCooldown - dt);
  const shots: TownNpcShotEvent[] = [];

  _npcRaiderById.clear();
  const raiderById = _npcRaiderById;
  for (let i = 0; i < raiders.length; i++) raiderById.set(raiders[i].id, raiders[i]);
  _npcInfectedById.clear();
  const infectedById = _npcInfectedById;
  for (let i = 0; i < infected.length; i++) infectedById.set(infected[i].id, infected[i]);

  const npcRadius = 0.21;
  const applyNpcGravity = (npc: FrontierNpc) => {
    const colX = Math.floor(npc.x / 8);
    const colZ = Math.floor(npc.z / 8);
    if (world.hasColumnGenerator && !world.isColumnGenerated(colX, colZ)) {
      // Never hover in sky or fall through void when column is unloaded; keep pinned to streetY & clear stale cache
      npcGroundCache.delete(npc.id);
      if (npc.streetY !== undefined && Number.isFinite(npc.streetY)) {
        npc.y = npc.streetY;
      }
      npc.vy = 0;
      return;
    }
    const pDx = playerX !== undefined ? npc.x - playerX : 0;
    const pDz = playerZ !== undefined ? npc.z - playerZ : 0;
    const far = pDx * pDx + pDz * pDz > 1600;
    let cached = npcGroundCache.get(npc.id);
    const justLoaded = !cached;
    const maybeAirborne = !cached || npc.y - cached.floorY > 0.35;
    if (!cached || !far || maybeAirborne || ((npcAiTick + npc.id.length) & 3) === 0) {
      let floorY = world.getSupportFloorY(npc.x, npc.y + 0.06, npc.z, npcRadius * 0.75, 0.58, true);
      if (!Number.isFinite(floorY) || floorY <= 0) {
        floorY = world.getStandableTerrainHeightAt(npc.x, npc.z);
      }
      const wSurf = world.getWaterSurfaceY(npc.x, npc.y + 0.45, npc.z, 2.8, true);
      cached = { floorY, wSurf };
      npcGroundCache.set(npc.id, cached);
    }
    const inWater = cached.wSurf > 0 && cached.wSurf - cached.floorY > 0.62;
    npc.isSwimming = inWater;
    // If an NPC just entered a newly streamed chunk far above solid ground with zero downward momentum, snap directly to ground instead of sky-dropping
    if (justLoaded && !inWater && (npc.vy ?? 0) === 0 && cached.floorY > 0 && Math.abs(npc.y - cached.floorY) > 0.6) {
      npc.y = cached.floorY;
      npc.streetY = cached.floorY;
      npc.vy = 0;
      return;
    }
    if (!inWater || (npc.vy ?? 0) <= 0.25) {
      resolveEntityVerticalMove(npc, inWater ? Math.max(cached.floorY, cached.wSurf - 0.94) : cached.floorY, 0.58, inWater, dt);
    } else {
      resolveEntityVerticalMove(npc, cached.floorY + 0.5, 0.58, false, dt);
    }
    // Keep streetY synced to live grounded surface so unloading a column never pulls the NPC back to a stale unstamped elevation
    if (!inWater && cached.floorY > 0 && Math.abs(npc.y - cached.floorY) <= 0.08 && (npc.vy ?? 0) === 0) {
      npc.streetY = cached.floorY;
    }
  };

  const isWalkableTownSurface = (wx: number, wy: number, wz: number, streetBaseY: number): boolean => {
    if (wy > streetBaseY + 1.65) return false; // Never climb roofs or upper stories
    const vx = Math.floor(wx / VOXEL_SIZE);
    const vz = Math.floor(wz / VOXEL_SIZE);
    const vy = Math.max(0, Math.floor((wy - 0.06) / VOXEL_SIZE));
    const blk = world.getBlock(vx, vy, vz);
    if (
      blk === BLOCK_IDS.CEDAR_SHINGLE_ROOF ||
      blk === BLOCK_IDS.SLATE_ROOF_TILE ||
      blk === BLOCK_IDS.CEDAR_ROOF_STAIRS ||
      blk === BLOCK_IDS.SLATE_ROOF_STAIRS ||
      blk === BLOCK_IDS.CORRUGATED_TIN_SHEET ||
      blk === BLOCK_IDS.SNOWMELT_WATER ||
      blk === BLOCK_IDS.NUCLEAR_SLUDGE ||
      blk === 177 ||
      blk === 178 ||
      blk === 179
    ) {
      return false;
    }
    const above = world.getBlock(vx, vy + 1, vz);
    if (above === BLOCK_IDS.SNOWMELT_WATER || above === BLOCK_IDS.NUCLEAR_SLUDGE) return false;
    return true;
  };

  // Pre-compute per-town rescue assist targets so free townsfolk rush to save comrades trapped indoors by zombies.
  const townAssistTargets = new Map<string, { x: number; z: number }>();
  const npcsByTown = new Map<string, FrontierNpc[]>();
  for (let i = 0; i < npcs.length; i++) {
    const n = npcs[i];
    if (!n.alive || n.isWanderer || n.isTrader || !n.townId) continue;
    let bucket = npcsByTown.get(n.townId);
    if (!bucket) {
      bucket = [];
      npcsByTown.set(n.townId, bucket);
    }
    bucket.push(n);
  }
  let anyIndoorNpc = false;
  for (const bucket of npcsByTown.values()) {
    for (let bi = 0; bi < bucket.length; bi++) {
      if (bucket[bi].routineState === 'indoors') {
        anyIndoorNpc = true;
        break;
      }
    }
    if (anyIndoorNpc) break;
  }
  const zombieRescueSnaps = anyIndoorNpc
    ? infected
        .filter((z) => z.alive)
        .map((z) => ({
          id: String(z.id),
          alive: z.alive,
          x: z.x,
          z: z.z,
          bangingDoor: Boolean(z.bangingDoor),
        }))
    : [];
  if (anyIndoorNpc) for (const [tid, bucket] of npcsByTown.entries()) {
    const npcSnaps = bucket.map((n) => {
      const doorX = n.activeDoor ? (n.activeDoor.vx + 0.5) * VOXEL_SIZE : n.x;
      const doorZ = n.activeDoor ? (n.activeDoor.vz + 0.5) * VOXEL_SIZE : n.z;
      let trappedInside = false;
      if (n.routineState === 'indoors') {
        for (let zi = 0; zi < zombieRescueSnaps.length; zi++) {
          const z = zombieRescueSnaps[zi];
          const dx = z.x - doorX;
          const dz = z.z - doorZ;
          if (dx * dx + dz * dz <= 182.25) {
            trappedInside = true;
            break;
          }
        }
      }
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
    const rescueEval = evaluateTownRescueState(npcSnaps, zombieRescueSnaps, false, 14);
    if (rescueEval.assistTarget) {
      townAssistTargets.set(tid, rescueEval.assistTarget);
    }
  }

  for (let nIdx = 0; nIdx < npcs.length; nIdx++) {
    const npc = npcs[nIdx];
    if (npc.hitFlashTimer > 0) npc.hitFlashTimer = Math.max(0, npc.hitFlashTimer - dt);
    if (npc.stumbleTimer && npc.stumbleTimer > 0) {
      npc.stumbleTimer = Math.max(0, npc.stumbleTimer - dt);
    }
    if (npc.hitTwitchTimer && npc.hitTwitchTimer > 0) {
      npc.hitTwitchTimer = Math.max(0, npc.hitTwitchTimer - dt);
    }
    if (!npc.alive) {
      npc.moveSpeed = 0;
      npc.isAiming = false;
      npc.deadAgeSec = (npc.deadAgeSec ?? 0) + dt;
      npcThreatCache.delete(npc.id);
      sharedNpcTrappedRegister.clear(npc.id);
      sharedNpcPathCache.clear(npc.id);
      continue;
    }
    // Town & neutral NPCs lower their weapon when the player looks directly at them
    if (playerX !== undefined && playerZ !== undefined && playerYaw !== undefined && !npc.hostileToPlayer) {
      const dxp = npc.x - playerX;
      const dzp = npc.z - playerZ;
      const d2p = dxp * dxp + dzp * dzp;
      if (d2p > 0.2 && d2p < 225) {
        const dp = Math.sqrt(d2p);
        const fxp = -Math.sin(playerYaw);
        const fzp = -Math.cos(playerYaw);
        const dot = (dxp * fxp + dzp * fzp) / dp;
        npc.gunLowered = dot >= 0.9;
      } else {
        npc.gunLowered = false;
      }
    } else if (!npc.hostileToPlayer) {
      npc.gunLowered = false;
    }
    if (npc.muzzleFlashTimer > 0) npc.muzzleFlashTimer = Math.max(0, npc.muzzleFlashTimer - dt);
    if (npc.fireCooldown > 0) npc.fireCooldown = Math.max(0, npc.fireCooldown - dt);
    if (npc.chatCooldown && npc.chatCooldown > 0) npc.chatCooldown = Math.max(0, npc.chatCooldown - dt);
    if (npc.houseVisitCooldown && npc.houseVisitCooldown > 0) npc.houseVisitCooldown = Math.max(0, npc.houseVisitCooldown - dt);

    // Handle delayed auto-close of a door the NPC just walked through
    if (npc.pendingDoorClose) {
      npc.pendingDoorClose.timer -= dt;
      if (npc.pendingDoorClose.timer <= 0) {
        const dc = npc.pendingDoorClose;
        npc.pendingDoorClose = undefined;
        if (world.getBlock(dc.vx, dc.vy, dc.vz) === BLOCK_IDS.PINE_DOOR_OPEN) {
          outEvents?.doorEvents.push({ vx: dc.vx, vy: dc.vy, vz: dc.vz, open: false, npcName: npc.name });
        }
      }
    }

    // Handle pending 2nd-line conversational reply to a fellow townsperson
    if (npc.chatReplyPending) {
      npc.chatReplyPending.delay -= dt;
      if (npc.chatReplyPending.delay <= 0) {
        const rep = npc.chatReplyPending;
        npc.chatReplyPending = undefined;
        if (npc.routineState === 'chat') {
          outEvents?.speechEvents.push({
            npcId: npc.id,
            speaker: npc.name,
            text: rep.text,
            x: npc.x,
            y: npc.y,
            z: npc.z,
          });
        }
      }
    }

    // Ensure modular AI mind is initialized without touching model/texture/weapon
    if (!npc.mind) {
      const hasRanged = !npc.weaponCode || !npc.weaponCode.startsWith('melee_');
      npc.mind = createAiMind(npc.isShopkeeper ? 'neutral_guard' : 'defensive_survivor', {
        hostileToPlayer: Boolean(npc.hostileToPlayer),
        hasRangedWeapon: hasRanged,
        bodyYaw: npc.bodyYaw ?? npc.yaw,
      });
    }
    if (npc.hitTwitchTimer && npc.hitTwitchTimer > 0) {
      npc.hitTwitchTimer = Math.max(0, npc.hitTwitchTimer - dt);
    }
    if ((npc.meleeSwingTimer ?? 0) > 0) npc.meleeSwingTimer = Math.max(0, (npc.meleeSwingTimer ?? 0) - dt);
    if ((npc.blockingTimer ?? 0) > 0) npc.blockingTimer = Math.max(0, (npc.blockingTimer ?? 0) - dt);
    const isHostileToPlayer = Boolean(npc.hostileToPlayer || npc.mind.hostileToPlayer);

    // Throttled closest threat scan within 22m (or 30m for a provoked player target)
    let threatKind: 'none' | 'infected' | 'raider' | 'player' = 'none';
    let targetInf: InfectedEntity | null = null;
    let targetRaider: RaiderEntity | null = null;
    let bestD = isHostileToPlayer ? 30.0 : 22.0;
    const eyeY = npc.y + 1.48;
    const cached = npcThreatCache.get(npc.id);
    const shouldRescan = !cached || ((nIdx + npcAiTick) % 3 === 0);

    // Provoked NPCs target the player respecting crouch/prone + solid walls & tree concealment!
    if (isHostileToPlayer && playerVulnerable && playerX !== undefined && playerZ !== undefined) {
      const pTargetY = (playerY ?? npc.y) + (playerStance === 'prone' ? 0.38 : playerStance === 'crouch' ? 0.92 : 1.25);
      const pd = Math.hypot(playerX - npc.x, playerZ - npc.z);
      const cover = pd < 30.0 ? getNpcStealthCover(world, npc.x, eyeY, npc.z, playerX, pTargetY, playerZ) : 'solid';
      const canSeePlayer =
        pd < 30.0 &&
        (cover === 'open' || (cover === 'foliage' && pd < (playerStance === 'stand' ? 9.5 : 5.5)));
      stepAiMindMemory(npc.mind, dt, canSeePlayer, playerX, playerZ, false);
      if (canSeePlayer) {
        threatKind = 'player';
        bestD = pd;
      } else if ((cover === 'foliage' || (cover === 'solid' && npc.mind.threatMemorySec > 0)) && pd < 24) {
        // Walk toward the tree/foliage or last known cover spot where the player ducked!
        npc.investigateX = playerX;
        npc.investigateZ = playerZ;
        npc.investigateTimer = Math.max(npc.investigateTimer ?? 0, 5.5);
        npc.investigateReason = cover === 'foliage' ? 'foliage_spot' : 'last_known';
      }
    }

    // Update smart tactical mode across wander / aggro / stealth / defend
    const npcNearAnchor = Math.hypot(npc.x - npc.homeX, npc.z - npc.homeZ) < 20;
    let npcAlliesNearby = 0;
    for (let oi = 0; oi < npcs.length; oi++) {
      const other = npcs[oi];
      if (other !== npc && other.alive !== false && Math.hypot(other.x - npc.x, other.z - npc.z) < 22) npcAlliesNearby++;
    }
    const npcRoleLower = (npc.role || '').toLowerCase();
    const isNpcGuard = npcRoleLower.includes('guard') || npcRoleLower.includes('sheriff') || npcRoleLower.includes('marshal') || npcRoleLower.includes('watch') || npcRoleLower.includes('milit');
    const hpRatioNpc = (npc.maxHp ?? 100) > 0 ? (npc.hp ?? 100) / (npc.maxHp ?? 100) : 1;
    npc.tacticalMode = selectHumanTacticalMode({
      hpRatio: hpRatioNpc,
      hasThreat: threatKind !== 'none' || isHostileToPlayer,
      canSeeThreat: threatKind !== 'none',
      alertLevel: npc.mind.alertLevel,
      threatMemorySec: npc.mind.threatMemorySec,
      distToThreatM: bestD,
      preferredRangeM: npc.mind.preferredRangeM,
      aggression: npc.mind.aggression,
      hasRangedWeapon: npc.mind.hasRangedWeapon,
      alliesNearby: npcAlliesNearby,
      enemiesNearby: threatKind !== 'none' ? 1 : 0,
      nearDefendAnchor: npcNearAnchor,
      isGuardRole: isNpcGuard,
      hasSoundSuspicion: Boolean(npc.investigateTimer && npc.investigateTimer > 0),
      inCover: Boolean(npc.inCover),
    });
    const npcPosture = getHumanTacticalPosture(npc.tacticalMode, Boolean(npc.inCover));
    npc.inCover = npcPosture.crouch && !npc.isSwimming;

    // Non-hostile investigating town NPCs walk toward witnessed kills / trees to discover the shooter!
    if (!isHostileToPlayer && npc.investigateTimer && npc.investigateTimer > 0 && npc.investigateX !== undefined && npc.investigateZ !== undefined) {
      npc.investigateTimer = Math.max(0, npc.investigateTimer - dt);
      if (playerX !== undefined && playerZ !== undefined) {
        const pTargetY = (playerY ?? npc.y) + (playerStance === 'prone' ? 0.38 : playerStance === 'crouch' ? 0.92 : 1.25);
        const pd = Math.hypot(playerX - npc.x, playerZ - npc.z);
        const cover = getNpcStealthCover(world, npc.x, eyeY, npc.z, playerX, pTargetY, playerZ);
        if (shouldInvestigatorDiscoverPlayer(pd, cover, playerStance)) {
          const newlyHostile = turnTownHostile(npc, npcs, playerX, playerZ);
          if (outEvents) {
            (outEvents.discoveredPlayerEvents ??= []).push({
              npcId: npc.id,
              npcName: npc.name,
              townId: npc.townId,
              reason: npc.investigateReason ?? 'witness_kill',
              newlyHostileCount: newlyHostile.length,
            });
          }
          threatKind = 'player';
          bestD = pd;
        }
      }
      if (threatKind === 'none') {
        const idx = npc.investigateX - npc.x;
        const idz = npc.investigateZ - npc.z;
        const iDist = Math.hypot(idx, idz);
        if (iDist > 1.65) {
          const baseAng = Math.atan2(idx, idz);
          const invSpeed = 2.65;
          const streetBaseY = npc.streetY ?? npc.y;
          let movedInv = false;
          for (const off of [0, 0.52, -0.52, 1.05, -1.05]) {
            const ang = baseAng + off;
            const nx = npc.x + Math.sin(ang) * invSpeed * dt;
            const nz = npc.z + Math.cos(ang) * invSpeed * dt;
            if (!world.isColumnGenerated(Math.floor(nx / 8), Math.floor(nz / 8))) continue;
            const floorY = world.getSupportFloorY(nx, npc.y + 0.06, nz, npcRadius * 0.75, 0.58, true);
            if (
              floorY - npc.y <= 0.58 &&
              npc.y - floorY <= 2.2 &&
              isWalkableTownSurface(nx, floorY, nz, streetBaseY + 3.0) &&
              !world.collidesBox(nx, Math.max(npc.y, floorY) + 0.03, nz, npcRadius, 1.72)
            ) {
              npc.x = nx;
              npc.z = nz;
              resolveEntityVerticalMove(npc, floorY, 0.58, false, dt);
              npc.yaw = ang;
              npc.moveSpeed = invSpeed;
              npc.stridePhase += invSpeed * dt * 2.4;
              npc.isAiming = true;
              movedInv = true;
              break;
            }
          }
          if (!movedInv) applyNpcGravity(npc);
        } else {
          // Arrived at suspected spot — look around carefully!
          npc.moveSpeed = 0;
          npc.yaw += Math.sin(npcAiTick * 0.08 + nIdx) * dt * 1.4;
          applyNpcGravity(npc);
        }
        let immediateDanger = false;
        for (let ii = 0; ii < infected.length; ii++) {
          const z = infected[ii];
          if (!z.alive) continue;
          const dxz = z.x - npc.x;
          const dzz = z.z - npc.z;
          if (dxz * dxz + dzz * dzz < 36) {
            immediateDanger = true;
            break;
          }
        }
        if (!immediateDanger) continue;
      }
    }

    if (threatKind === 'none' && !shouldRescan && cached && cached.kind !== 'none' && cached.kind !== 'player') {
      if (cached.kind === 'raider' && cached.raiderId !== undefined) {
        const r = raiderById.get(cached.raiderId);
        if (r && r.alive) {
          const d = Math.hypot(r.x - npc.x, r.z - npc.z);
          if (d < 22) {
            threatKind = 'raider';
            targetRaider = r;
            bestD = d;
          }
        }
      } else if (cached.kind === 'infected' && cached.infId !== undefined) {
        const inf = infectedById.get(cached.infId);
        if (inf && inf.alive) {
          const d = Math.hypot(inf.x - npc.x, inf.z - npc.z);
          if (d < 22) {
            threatKind = 'infected';
            targetInf = inf;
            bestD = d;
          }
        }
      }
    }

    if (threatKind === 'none' && shouldRescan) {
      let c1Kind: 'none' | 'raider' | 'infected' = 'none';
      let c1Dist = 22.0;
      let c1R: RaiderEntity | null = null;
      let c1I: InfectedEntity | null = null;
      let c2Kind: 'none' | 'raider' | 'infected' = 'none';
      let c2Dist = 22.0;
      let c2R: RaiderEntity | null = null;
      let c2I: InfectedEntity | null = null;

      for (let ri = 0; ri < raiders.length; ri++) {
        const r = raiders[ri];
        if (!r.alive) continue;
        const dSq = (r.x - npc.x) ** 2 + (r.z - npc.z) ** 2;
        if (dSq >= 484) continue;
        const d = Math.sqrt(dSq);
        if (d < c1Dist) {
          c2Kind = c1Kind; c2Dist = c1Dist; c2R = c1R; c2I = c1I;
          c1Kind = 'raider'; c1Dist = d; c1R = r; c1I = null;
        } else if (d < c2Dist) {
          c2Kind = 'raider'; c2Dist = d; c2R = r; c2I = null;
        }
      }
      for (let ii = 0; ii < infected.length; ii++) {
        const inf = infected[ii];
        if (!inf.alive) continue;
        const dSq = (inf.x - npc.x) ** 2 + (inf.z - npc.z) ** 2;
        if (dSq >= 484) continue;
        const d = Math.sqrt(dSq);
        if (d < c1Dist) {
          c2Kind = c1Kind; c2Dist = c1Dist; c2R = c1R; c2I = c1I;
          c1Kind = 'infected'; c1Dist = d; c1I = inf; c1R = null;
        } else if (d < c2Dist) {
          c2Kind = 'infected'; c2Dist = d; c2I = inf; c2R = null;
        }
      }

      const testLos = (kind: 'none' | 'raider' | 'infected', d: number, r: RaiderEntity | null, inf: InfectedEntity | null): boolean => {
        if (kind === 'raider' && r) {
          const dx = r.x - npc.x;
          const dy = r.y + 1.25 - eyeY;
          const dz = r.z - npc.z;
          const len = Math.hypot(dx, dy, dz) || 1;
          if (!world.raycast(npc.x, eyeY, npc.z, dx / len, dy / len, dz / len, Math.max(0.2, d - 0.35), true)) {
            bestD = d; threatKind = 'raider'; targetRaider = r; targetInf = null;
            return true;
          }
        } else if (kind === 'infected' && inf) {
          const dx = inf.x - npc.x;
          const dy = inf.y + (inf.archetype === 'crawler' ? 0.35 : 1.2) - eyeY;
          const dz = inf.z - npc.z;
          const len = Math.hypot(dx, dy, dz) || 1;
          if (!world.raycast(npc.x, eyeY, npc.z, dx / len, dy / len, dz / len, Math.max(0.2, d - 0.35), true)) {
            bestD = d; threatKind = 'infected'; targetInf = inf; targetRaider = null;
            return true;
          }
        }
        return false;
      };

      if (!testLos(c1Kind, c1Dist, c1R, c1I)) {
        testLos(c2Kind, c2Dist, c2R, c2I);
      }
      npcThreatCache.set(npc.id, {
        kind: threatKind,
        infId: targetInf?.id,
        raiderId: targetRaider?.id,
        dist: bestD,
      });
    }

    if (threatKind !== 'none') {
      npc.isAiming = true;
      npc.gunLowered = false;
      npc.moveSpeed = 0;
      npc.chatPartnerId = undefined;
      npc.chatReplyPending = undefined;
      const tx = threatKind === 'player' ? playerX! : threatKind === 'raider' ? targetRaider!.x : targetInf!.x;
      const ty =
        threatKind === 'player'
          ? (playerY ?? npc.y) + 1.2
          : threatKind === 'raider'
            ? targetRaider!.y + 1.2
            : targetInf!.y + (targetInf!.archetype === 'crawler' ? 0.35 : 1.2);
      const tz = threatKind === 'player' ? playerZ! : threatKind === 'raider' ? targetRaider!.z : targetInf!.z;

      const hpRatio = npc.hp / Math.max(1, npc.maxHp);
      const isDisarmedNpc = Boolean(npc.disarmedFlee) || npc.weaponCode === 'none';
      const isMeleeNpc = !isDisarmedNpc && Boolean(npc.weaponCode && npc.weaponCode.startsWith('melee_'));
      const tactic = isDisarmedNpc ? 'flee' : selectAiTactic(npc.mind, hpRatio, bestD, true, true);
      npc.adsClose = !isDisarmedNpc && !isMeleeNpc && bestD > 3.5 && bestD < 32 && tactic !== 'flee';
      // Disarmed or critically hurt NPCs flee intelligently; melee NPCs press in aggressively.
      const shouldRetreat =
        isDisarmedNpc || (!isMeleeNpc && (tactic === 'flee' || (tactic === 'retreat' && hpRatio < 0.35)));
      const shouldAdvance =
        !isDisarmedNpc &&
        ((isMeleeNpc && bestD > 1.65) ||
          (!isMeleeNpc && tactic === 'engage_ranged' && bestD > 16.5 && threatKind === 'player'));
      // Tick melee swing & guard/block timers moved to top of loop so they don't stall without LOS
      if (isMeleeNpc && bestD <= 2.6 && npc.fireCooldown > 0.25 && (npc.blockingTimer ?? 0) <= 0 && Math.random() < dt * 1.4) {
        npc.blockingTimer = 0.52 + Math.random() * 0.35;
      } else if (!isMeleeNpc && bestD <= 2.4 && (npc.blockingTimer ?? 0) <= 0 && Math.random() < dt * 1.1) {
        npc.blockingTimer = 0.42 + Math.random() * 0.25;
      }

      if (shouldRetreat || shouldAdvance) {
        const streetBaseY = npc.streetY ?? npc.y;
        const moveYaw = shouldRetreat ? Math.atan2(npc.x - tx, npc.z - tz) : Math.atan2(tx - npc.x, tz - npc.z);
        const goalX = npc.x + Math.sin(moveYaw) * 6.0;
        const goalZ = npc.z + Math.cos(moveYaw) * 6.0;
        const wp = sharedNpcPathCache.getNextWaypoint(npc.id, world, npc.x, npc.y, npc.z, goalX, goalZ, dt, {
          radius: npcRadius,
          height: 1.72,
          maxStepM: 0.58,
          maxJumpM: 0.58,
          maxDropM: 1.8,
          allowWater: false,
          avoidSludge: true,
          avoidRoofs: true,
          maxExpansions: 80,
          maxRadiusM: 10,
        });
        const rBaseYaw = Math.atan2(wp.x - npc.x, wp.z - npc.z);
        // Open closed pine doors seamlessly during combat advances and retreats too.
        const combatDoor = findClosedDoorBetween(world, npc.x, npc.y, npc.z, rBaseYaw);
        if (combatDoor) {
          const samePending =
            npc.pendingDoorClose &&
            npc.pendingDoorClose.vx === combatDoor.vx &&
            npc.pendingDoorClose.vy === combatDoor.vy &&
            npc.pendingDoorClose.vz === combatDoor.vz;
          if (!samePending) {
            outEvents?.doorEvents.push({ vx: combatDoor.vx, vy: combatDoor.vy, vz: combatDoor.vz, open: true, npcName: npc.name });
            npc.pendingDoorClose = { vx: combatDoor.vx, vy: combatDoor.vy, vz: combatDoor.vz, timer: 3.2 };
          }
        }
        // Alert nearby friendly town NPCs so the settlement reacts cohesively to threats.
        if (((npcAiTick + nIdx) & 15) === 0) {
          for (let oi = 0; oi < npcs.length; oi++) {
            const ally = npcs[oi];
            if (!ally.alive || ally.id === npc.id) continue;
            const adx = ally.x - npc.x;
            const adz = ally.z - npc.z;
            if (adx * adx + adz * adz < 256) {
              ally.investigateX = tx;
              ally.investigateZ = tz;
              ally.investigateTimer = Math.max(ally.investigateTimer ?? 0, 6.0);
            }
          }
        }
        const npcLegMult = npc.woundedLeg === 'left' || npc.woundedLeg === 'right' ? 0.54 : 1.0;
        const combatMoveSpeed = (tactic === 'flee' ? 3.55 : shouldAdvance ? 2.85 : 2.15) * npcLegMult;
        let moved = false;
        for (const off of NPC_COMBAT_STEER_ANGLES) {
          const ang = rBaseYaw + off;
          const nx = npc.x + Math.sin(ang) * combatMoveSpeed * dt;
          const nz = npc.z + Math.cos(ang) * combatMoveSpeed * dt;
          if (!world.isColumnGenerated(Math.floor(nx / 8), Math.floor(nz / 8))) continue;
          const floorY = world.getSupportFloorY(nx, npc.y + 0.06, nz, npcRadius * 0.75, 0.58, true);
          if (
            floorY - npc.y <= 0.58 &&
            npc.y - floorY <= 1.8 &&
            isWalkableTownSurface(nx, floorY, nz, streetBaseY) &&
            !world.collidesBox(nx, Math.max(npc.y, floorY) + 0.03, nz, npcRadius, 1.72)
          ) {
            npc.x = nx;
            npc.z = nz;
            resolveEntityVerticalMove(npc, floorY, 0.58, false, dt);
            npc.moveSpeed = combatMoveSpeed;
            npc.stridePhase += combatMoveSpeed * dt * 2.5;
            moved = true;
            break;
          }
        }
        if (!moved) applyNpcGravity(npc);
      } else {
        applyNpcGravity(npc);
      }

      const aimYaw = Math.atan2(tx - npc.x, tz - npc.z);
      const rawDyaw = aimYaw - npc.yaw;
      const dyaw = Number.isFinite(rawDyaw) ? Math.atan2(Math.sin(rawDyaw), Math.cos(rawDyaw)) : 0;
      const hb = computeHeadBodyAngles({
        aimYaw,
        aimPitch: 0,
        currentBodyYaw: npc.bodyYaw ?? npc.yaw,
        moving: npc.moveSpeed > 0.25,
        dt,
      });
      npc.bodyYaw = hb.bodyYaw;
      npc.headYaw = hb.headYaw;
      npc.yaw = (Number.isFinite(npc.yaw) ? npc.yaw : 0) + dyaw * Math.min(1, dt * 7.2);

      const maxAttackDist = isMeleeNpc ? 2.25 : 28;

      if (npc.isSwimming) {
        npc.muzzleFlashTimer = 0;
      }

      if (!npc.isSwimming && npc.fireCooldown <= 0 && Math.abs(dyaw) < 0.42 && bestD <= maxAttackDist) {
        // Re-verify LOS right before attacking
        const sdx = tx - npc.x;
        const sdy = ty - eyeY;
        const sdz = tz - npc.z;
        const sLen = Math.hypot(sdx, sdy, sdz) || 1;
        if (!world.raycast(npc.x, eyeY, npc.z, sdx / sLen, sdy / sLen, sdz / sLen, Math.max(0.2, bestD - 0.35), false)) {
          if (isMeleeNpc) {
            npc.fireCooldown = 0.78 + Math.random() * 0.24;
            npc.muzzleFlashTimer = 0;
            npc.meleeSwingTimer = 0.42;
            npc.blockingTimer = 0;
          } else {
            const wStats = getWeaponFireRateStats(npc.weaponCode || 'wpn_akm_762');
            npc.fireCooldown = Math.max(0.18, wStats.shotIntervalSec * (0.95 + Math.random() * 0.35));
            npc.muzzleFlashTimer = 0.08;
          }
          const hitRoll = isMeleeNpc ? Math.abs(sdy) <= 1.7 : Math.random() < (threatKind === 'player' ? 0.48 : 0.62);
          const shot: TownNpcShotEvent = {
            fromX: npc.x,
            fromY: eyeY,
            fromZ: npc.z,
            toX: tx + (hitRoll ? 0 : (Math.random() - 0.5) * 1.4),
            toY: ty + (hitRoll ? 0 : (Math.random() - 0.5) * 0.5),
            toZ: tz + (hitRoll ? 0 : (Math.random() - 0.5) * 1.4),
            isMelee: isMeleeNpc,
            npcName: npc.name,
          };
          if (hitRoll) {
            const dx = sdx / Math.max(0.1, bestD);
            const dz = sdz / Math.max(0.1, bestD);
            if (threatKind === 'player') {
              shot.hitPlayer = true;
              shot.playerDamage = isMeleeNpc ? 14 : 11;
            } else if (threatKind === 'infected' && targetInf) {
              const hit = applyInfectedBallisticHit(
                targetInf,
                Math.random() < 0.25 ? 'head' : 'torso',
                isMeleeNpc ? 750 : 1550,
                isMeleeNpc ? 0 : 2,
                dx,
                dz,
                npc.x,
                npc.z,
                infected,
              );
              shot.hitInfectedId = targetInf.id;
              if (hit.killed) shot.killedInfectedId = targetInf.id;
            } else if (threatKind === 'raider' && targetRaider) {
              const hit = applyRaiderHit(
                targetRaider,
                Math.random() < 0.25 ? 'head' : 'torso',
                isMeleeNpc ? 680 : 1350,
                dx,
                dz,
                world,
              );
              shot.hitRaiderId = targetRaider.id;
              if (hit.killed) shot.killedRaiderId = targetRaider.id;
            }
          }
          if (!isMeleeNpc || threatKind === 'player') shots.push(shot);
        }
      }
      continue;
    }

    npc.isAiming = false;
    npc.patrolTimer -= dt;
    const centerX = npc.townCenterX ?? npc.homeX;
    const centerZ = npc.townCenterZ ?? npc.homeZ;
    const streetBaseY = npc.streetY ?? npc.y;

    const isShopkeeper = npc.id === 'npc_marge' || npc.id === 'npc_carol' || npc.id === 'npc_dale' || npc.id === 'npc_tessa';
    npc.isShopkeeper = isShopkeeper;

    // Only pause and turn politely when a player walks right up close (< 2.2m), never creeping the whole town!
    const distToPlayer =
      playerX !== undefined && playerZ !== undefined
        ? Math.hypot(playerX - npc.x, playerZ - npc.z)
        : Infinity;
    const busyWithHouse = npc.routineState === 'visit_house' || npc.routineState === 'indoors' || npc.routineState === 'exit_house';
    const nearPlayer =
      !busyWithHouse &&
      distToPlayer < (isShopkeeper ? 3.2 : 2.1) &&
      (isShopkeeper || (npc.routineState !== 'stroll' && npc.routineState !== 'chat'));

    if (nearPlayer && playerX !== undefined && playerZ !== undefined) {
      npc.moveSpeed = 0;
      applyNpcGravity(npc);
      const lookYaw = Math.atan2(playerX - npc.x, playerZ - npc.z);
      let dyaw = lookYaw - npc.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      npc.yaw += dyaw * Math.min(1, dt * 4.4);
      continue;
    }

    // Natural NPC-to-NPC conversation pairing when strolling townsfolk pass within 4.5m!
    if (
      !isShopkeeper &&
      !busyWithHouse &&
      npc.routineState !== 'chat' &&
      (!npc.chatCooldown || npc.chatCooldown <= 0) &&
      globalNpcChatCooldown <= 0
    ) {
      for (let j = nIdx + 1; j < npcs.length; j++) {
        const other = npcs[j];
        if (!other.alive || other.isAiming || other.routineState === 'chat') continue;
        if (other.id === 'npc_marge' || other.id === 'npc_carol' || other.id === 'npc_dale' || other.id === 'npc_tessa') continue;
        if (other.routineState === 'visit_house' || other.routineState === 'indoors' || other.routineState === 'exit_house') continue;
        if (other.chatCooldown && other.chatCooldown > 0) continue;
        const dMate = Math.hypot(other.x - npc.x, other.z - npc.z);
        if (dMate >= 1.1 && dMate <= 4.5) {
          const ex = TOWN_NPC_CHAT_EXCHANGES[Math.floor(Math.random() * TOWN_NPC_CHAT_EXCHANGES.length)];
          const chatDur = 6.2 + Math.random() * 2.5;
          npc.routineState = 'chat';
          npc.chatPartnerId = other.id;
          npc.patrolTimer = chatDur;
          npc.chatCooldown = 28 + Math.random() * 18;
          other.routineState = 'chat';
          other.chatPartnerId = npc.id;
          other.patrolTimer = chatDur;
          other.chatCooldown = 28 + Math.random() * 18;
          other.chatReplyPending = { partnerId: npc.id, text: ex[1], delay: 2.6 + Math.random() * 0.8 };
          globalNpcChatCooldown = 14 + Math.random() * 10;
          outEvents?.speechEvents.push({
            npcId: npc.id,
            speaker: npc.name,
            text: ex[0],
            x: npc.x,
            y: npc.y,
            z: npc.z,
          });
          break;
        }
      }
    }

    // Shopkeepers stay inside/near their shop post so players can always walk in and barter!
    if (isShopkeeper) {
      const distHome = Math.hypot(npc.homeX - npc.x, npc.homeZ - npc.z);
      if (distHome > 2.2) {
        npc.targetX = npc.homeX;
        npc.targetZ = npc.homeZ;
        npc.routineState = 'stroll';
      } else if (npc.patrolTimer <= 0) {
        if (npc.routineState === 'stroll') {
          npc.routineState = 'pause';
          npc.patrolTimer = 4.5 + Math.random() * 5.0;
        } else {
          npc.routineState = 'stroll';
          npc.patrolTimer = 3.0 + Math.random() * 3.0;
          const ang = Math.random() * Math.PI * 2;
          npc.targetX = npc.homeX + Math.cos(ang) * 1.4;
          npc.targetZ = npc.homeZ + Math.sin(ang) * 1.4;
        }
      }
    } else if (npc.routineState === 'indoors') {
      npc.indoorTimer = (npc.indoorTimer ?? 0) - dt;
      npc.moveSpeed = 0;
      applyNpcGravity(npc);
      // Stay safely hidden indoors while zombies are banging on the door or lurking right outside!
      const doorCheckX = npc.activeDoor ? (npc.activeDoor.vx + 0.5) * VOXEL_SIZE : npc.x;
      const doorCheckZ = npc.activeDoor ? (npc.activeDoor.vz + 0.5) * VOXEL_SIZE : npc.z;
      let zombieRightOutside = false;
      for (let zi = 0; zi < infected.length; zi++) {
        const z = infected[zi];
        if (!z.alive) continue;
        const dx = z.x - doorCheckX;
        const dz = z.z - doorCheckZ;
        if (dx * dx + dz * dz <= 110.25) {
          zombieRightOutside = true;
          break;
        }
      }
      if (zombieRightOutside) {
        npc.indoorTimer = Math.max(npc.indoorTimer ?? 0, 2.5);
      } else if (npc.indoorTimer <= 0) {
        if (npc.activeDoor) {
          // Step back out through the doorway and close it behind us!
          npc.routineState = 'exit_house';
          npc.targetX = npc.activeDoor.outX;
          npc.targetZ = npc.activeDoor.outZ;
          npc.activeDoor.opened = false;
          npc.patrolTimer = 9.0;
        } else {
          npc.routineState = 'stroll';
          npc.patrolTimer = 5.0;
        }
      }
      continue;
    } else if (
      !npc.isWanderer &&
      !npc.isTrader &&
      npc.routineState !== 'visit_house' &&
      npc.routineState !== 'exit_house' &&
      (npc.hp / Math.max(1, npc.maxHp) < 0.72 ||
        (() => {
          let nearZ = 0;
          for (let zi = 0; zi < infected.length; zi++) {
            const z = infected[zi];
            if (!z.alive) continue;
            const dx = z.x - npc.x;
            const dz = z.z - npc.z;
            if (dx * dx + dz * dz <= 196 && ++nearZ >= 2) return true;
          }
          return false;
        })())
    ) {
      // Take shelter inside the nearest unlocked building (police/medical/grocery/essential/house) when outnumbered or hurt!
      const doorways = getTownDoorways(world, centerX, centerZ, streetBaseY);
      if (doorways.length > 0) {
        let bestDoor = doorways[0];
        let bestDoorDistSq = Infinity;
        for (const d of doorways) {
          const dx = d.outX - npc.x;
          const dz = d.outZ - npc.z;
          const ddSq = dx * dx + dz * dz;
          if (ddSq < bestDoorDistSq) {
            bestDoorDistSq = ddSq;
            bestDoor = d;
          }
        }
        npc.activeDoor = { ...bestDoor, opened: false };
        npc.routineState = 'visit_house';
        npc.targetX = bestDoor.outX;
        npc.targetZ = bestDoor.outZ;
        npc.patrolTimer = 18.0;
        npc.houseVisitCooldown = 12 + Math.random() * 10;
      }
    } else if (
      !npc.isWanderer &&
      !npc.isTrader &&
      npc.townId &&
      townAssistTargets.has(npc.townId) &&
      npc.routineState !== 'visit_house' &&
      npc.routineState !== 'exit_house'
    ) {
      // Free townsfolk rally to kill zombies trapping indoor comrades!
      const assist = townAssistTargets.get(npc.townId)!;
      npc.routineState = 'stroll';
      npc.targetX = assist.x;
      npc.targetZ = assist.z;
      npc.patrolTimer = Math.max(npc.patrolTimer, 3.0);
    } else if (npc.patrolTimer <= 0) {
      const prev = npc.routineState;
      npc.chatPartnerId = undefined;
      npc.activeDoor = undefined;
      const roll = Math.random();
      if (prev === 'stroll' && roll < 0.24) {
        npc.routineState = 'pause';
        npc.patrolTimer = 2.0 + Math.random() * 3.2;
      } else if (npc.isTrader && npc.tradeRoute && npc.tradeRoute.length > 0) {
        advanceTraderRouteWaypoint(npc, 5.5);
        npc.routineState = 'stroll';
        npc.patrolTimer = 10.0;
      } else if (
        prev !== 'visit_house' &&
        (!npc.houseVisitCooldown || npc.houseVisitCooldown <= 0) &&
        roll < 0.78
      ) {
        const doorways = getTownDoorways(world, centerX, centerZ, streetBaseY);
        if (doorways.length > 0) {
          const picked = doorways[Math.floor(Math.random() * doorways.length)];
          npc.activeDoor = { ...picked, opened: false };
          npc.routineState = 'visit_house';
          npc.targetX = picked.outX;
          npc.targetZ = picked.outZ;
          npc.patrolTimer = 22.0;
          npc.houseVisitCooldown = 12 + Math.random() * 12;
        } else {
          npc.routineState = 'stroll';
          npc.patrolTimer = 6.0 + Math.random() * 6.5;
          npc.targetX = centerX + (Math.random() * 2 - 1) * 32.0;
          npc.targetZ = centerZ + (Math.random() * 2 - 1) * 20.0;
        }
      } else {
        npc.routineState = 'stroll';
        npc.patrolTimer = 6.0 + Math.random() * 7.5;
        if (Math.random() < 0.72) {
          npc.targetX = centerX + (Math.random() * 2 - 1) * 32.0;
          npc.targetZ = centerZ + (Math.random() * 2 - 1) * 20.0;
        } else {
          const ang = Math.random() * Math.PI * 2;
          const rad = 2.5 + Math.random() * 10.0;
          npc.targetX = npc.homeX + Math.cos(ang) * rad;
          npc.targetZ = npc.homeZ + Math.sin(ang) * rad;
        }
      }
    }

    if (npc.routineState === 'pause' || npc.routineState === 'chat') {
      npc.moveSpeed = 0;
      applyNpcGravity(npc);
      if (npc.routineState === 'chat') {
        let mate: FrontierNpc | null = null;
        if (npc.chatPartnerId) {
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (o.id === npc.chatPartnerId && o.alive) {
              mate = o;
              break;
            }
          }
        }
        if (!mate) {
          let bestMateD2 = 36.0;
          for (let i = 0; i < npcs.length; i++) {
            const other = npcs[i];
            if (other.id === npc.id || !other.alive) continue;
            const dx = other.x - npc.x;
            const dz = other.z - npc.z;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestMateD2) {
              bestMateD2 = d2;
              mate = other;
            }
          }
        }
        if (mate) {
          const chatYaw = Math.atan2(mate.x - npc.x, mate.z - npc.z);
          let dyaw = chatYaw - npc.yaw;
          while (dyaw > Math.PI) dyaw -= Math.PI * 2;
          while (dyaw < -Math.PI) dyaw += Math.PI * 2;
          npc.yaw += dyaw * Math.min(1, dt * 4.2);
        }
      }
      continue;
    }

    // Open house door when approaching threshold during visit_house or exit_house!
    if ((npc.routineState === 'visit_house' || npc.routineState === 'exit_house') && npc.activeDoor) {
      const door = npc.activeDoor;
      const dDoor = Math.hypot((door.vx + 0.5) * VOXEL_SIZE - npc.x, (door.vz + 0.5) * VOXEL_SIZE - npc.z);
      if (dDoor < 2.25 && !door.opened) {
        door.opened = true;
        if (world.getBlock(door.vx, door.vy, door.vz) === BLOCK_IDS.PINE_DOOR_PANEL) {
          outEvents?.doorEvents.push({ vx: door.vx, vy: door.vy, vz: door.vz, open: true, npcName: npc.name });
        }
        if (npc.routineState === 'visit_house') {
          npc.targetX = door.inX;
          npc.targetZ = door.inZ;
        } else {
          npc.targetX = door.outX;
          npc.targetZ = door.outZ;
        }
      }
    }

    const dx = npc.targetX - npc.x;
    const dz = npc.targetZ - npc.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.55) {
      const trapState = sharedNpcTrappedRegister.get(npc.id);
      if (trapState?.trapped && trapState.relaxTimerSec > 0) {
        sharedNpcTrappedRegister.update(npc.id, npc.x, npc.z, false, false, dt, 1.3);
        npc.moveSpeed = 0;
        npc.routineState = 'pause';
        npc.patrolTimer = Math.min(Math.max(0.25, npc.patrolTimer), Math.max(0.25, trapState.relaxTimerSec));
        npc.activeDoor = undefined;
        applyNpcGravity(npc);
        continue;
      }
      const wp =
        trapState?.trapped
          ? { x: npc.targetX, z: npc.targetZ }
          : sharedNpcPathCache.getNextWaypoint(npc.id, world, npc.x, npc.y, npc.z, npc.targetX, npc.targetZ, dt, {
              radius: npcRadius,
              height: 1.72,
              maxStepM: 0.58,
              maxJumpM: 0.58,
              maxDropM: 1.8,
              allowWater: true,
              avoidSludge: true,
              avoidRoofs: true,
              maxExpansions: 90,
              maxRadiusM: 14,
            });
      const baseAng = trapState?.trapped ? trapState.paceAngleRad : Math.atan2(wp.x - npc.x, wp.z - npc.z);

      // Automatically open any closed pine house door directly in the NPC's walking path!
      const aheadDoor = findClosedDoorBetween(world, npc.x, npc.y, npc.z, baseAng);
      if (aheadDoor) {
        const samePending =
          npc.pendingDoorClose &&
          npc.pendingDoorClose.vx === aheadDoor.vx &&
          npc.pendingDoorClose.vy === aheadDoor.vy &&
          npc.pendingDoorClose.vz === aheadDoor.vz;
        if (!samePending) {
          outEvents?.doorEvents.push({ vx: aheadDoor.vx, vy: aheadDoor.vy, vz: aheadDoor.vz, open: true, npcName: npc.name });
          npc.pendingDoorClose = { vx: aheadDoor.vx, vy: aheadDoor.vy, vz: aheadDoor.vz, timer: 2.6 };
        }
      }

      const speed = trapState?.trapped ? 0.65 : isShopkeeper ? 0.85 : 1.24;
      let moved = false;
      const curWaterY = world.getWaterSurfaceY(npc.x, npc.y + 0.45, npc.z, 2.8, true);
      const curInWater = Boolean(npc.isSwimming) || (curWaterY > 0 && curWaterY - npc.y > -0.25);
      const isRisingFromWater = curInWater && (npc.vy ?? 0) > 0.15;
      for (const off of NPC_WALK_STEER_OFFSETS) {
        const ang = baseAng + off;
        const sinA = Math.sin(ang);
        const cosA = Math.cos(ang);
        const nx = npc.x + sinA * speed * dt;
        const nz = npc.z + cosA * speed * dt;
        if (world.hasColumnGenerator && !world.isColumnGenerated(Math.floor(nx / 8), Math.floor(nz / 8))) continue;
        const solidFloor = world.getSupportFloorY(nx, npc.y + 0.06, nz, npcRadius * 0.75, (curInWater || isRisingFromWater) ? 1.72 : 0.58, true);
        const waterY = world.getWaterSurfaceY(nx, npc.y + 0.45, nz, 2.8, true);
        const inWater = waterY > 0 && waterY - solidFloor > 0.62;
        const floorY = inWater ? Math.max(solidFloor, waterY - 0.94) : solidFloor;
        const climb = floorY - npc.y;
        const drop = npc.y - floorY;
        const exitingWater = (curInWater || isRisingFromWater) && !inWater;
        const maxAllowedClimb = exitingWater ? 1.72 : 0.58;
        const destCheckY = climb > 0.58 ? floorY + 0.03 : Math.max(npc.y, floorY) + 0.03;
        if (
          climb <= maxAllowedClimb &&
          (drop <= 1.8 || inWater) &&
          (inWater || npc.isWanderer || isWalkableTownSurface(nx, floorY, nz, streetBaseY)) &&
          !world.collidesBox(nx, destCheckY, nz, npcRadius, 1.72)
        ) {
          const effSpeed = inWater ? speed * 0.64 : speed;
          const vRes = resolveEntityVerticalMove(npc, floorY, 0.58, exitingWater ? true : inWater, dt);
          if (exitingWater && vRes.jumping) {
            npc.isSwimming = npc.y < floorY - 0.18;
          } else {
            npc.isSwimming = inWater;
          }
          if (vRes.horizontalAllowed) {
            npc.x = npc.x + sinA * effSpeed * dt;
            npc.z = npc.z + cosA * effSpeed * dt;
            npc.moveSpeed = effSpeed;
          } else {
            npc.moveSpeed = 0;
          }
          let dyaw = ang - npc.yaw;
          while (dyaw > Math.PI) dyaw -= Math.PI * 2;
          while (dyaw < -Math.PI) dyaw += Math.PI * 2;
          npc.yaw += dyaw * Math.min(1, dt * 5.2);
          npc.stridePhase += (vRes.horizontalAllowed ? effSpeed : effSpeed * 0.3) * dt * (inWater ? 3.5 : 2.5);
          moved = vRes.horizontalAllowed || Boolean(vRes.jumping);
          break;
        }
      }
      const trRes = sharedNpcTrappedRegister.update(npc.id, npc.x, npc.z, true, moved, dt, 1.3);
      if (!moved || (trRes.trapped && trRes.relax)) {
        npc.moveSpeed = 0;
        npc.routineState = 'pause';
        if (npc.activeDoor?.opened && world.getBlock(npc.activeDoor.vx, npc.activeDoor.vy, npc.activeDoor.vz) === BLOCK_IDS.PINE_DOOR_OPEN) {
          outEvents?.doorEvents.push({
            vx: npc.activeDoor.vx,
            vy: npc.activeDoor.vy,
            vz: npc.activeDoor.vz,
            open: false,
            npcName: npc.name,
          });
        }
        npc.activeDoor = undefined;
        sharedNpcPathCache.clear(npc.id);
        applyNpcGravity(npc);
        if (!trRes.trapped) npc.patrolTimer = 1.4;
      }
    } else {
      sharedNpcTrappedRegister.update(npc.id, npc.x, npc.z, false, false, dt, 1.3);
      applyNpcGravity(npc);
      npc.moveSpeed = 0;
      if (npc.routineState === 'visit_house' && npc.activeDoor) {
        if (!npc.activeDoor.opened) {
          npc.activeDoor.opened = true;
          npc.patrolTimer = Math.max(npc.patrolTimer, 6.0);
          if (world.getBlock(npc.activeDoor.vx, npc.activeDoor.vy, npc.activeDoor.vz) === BLOCK_IDS.PINE_DOOR_PANEL) {
            outEvents?.doorEvents.push({
              vx: npc.activeDoor.vx,
              vy: npc.activeDoor.vy,
              vz: npc.activeDoor.vz,
              open: true,
              npcName: npc.name,
            });
          }
          npc.targetX = npc.activeDoor.inX;
          npc.targetZ = npc.activeDoor.inZ;
        } else {
          // Arrived inside the house — close the door behind us and browse indoors!
          if (world.getBlock(npc.activeDoor.vx, npc.activeDoor.vy, npc.activeDoor.vz) === BLOCK_IDS.PINE_DOOR_OPEN) {
            outEvents?.doorEvents.push({
              vx: npc.activeDoor.vx,
              vy: npc.activeDoor.vy,
              vz: npc.activeDoor.vz,
              open: false,
              npcName: npc.name,
            });
          }
          npc.routineState = 'indoors';
          npc.indoorTimer = 5.0 + Math.random() * 5.0;
        }
      } else if (npc.routineState === 'exit_house' && npc.activeDoor) {
        // Stepped back outside — close door behind us and resume town stroll!
        if (world.getBlock(npc.activeDoor.vx, npc.activeDoor.vy, npc.activeDoor.vz) === BLOCK_IDS.PINE_DOOR_OPEN) {
          outEvents?.doorEvents.push({
            vx: npc.activeDoor.vx,
            vy: npc.activeDoor.vy,
            vz: npc.activeDoor.vz,
            open: false,
            npcName: npc.name,
          });
        }
        npc.activeDoor = undefined;
        npc.routineState = 'pause';
        npc.patrolTimer = 2.0 + Math.random() * 2.5;
      } else {
        npc.routineState = 'pause';
        npc.patrolTimer = 2.2 + Math.random() * 3.0;
      }
    }
  }

  return shots;
}

export const SCAR_DIALOGUE_LINES: ReadonlyArray<string> = [
  "Whoa — that scar across your face looks like it almost took your eye. You really walked off the wreck?",
  "Folks around here whisper about the survivor with the scar. Glad you're on our side of the fence.",
  "Rough scar you're carrying. Dr. Carol at the medical center says old wounds ache right before a blizzard.",
  "Half the raiders out by the silos would recognize that scar from fifty yards. Keep your hood up if you can.",
  "That mark on your face? Mine's on my shoulder from a timber wolf. Makes us both hard to kill, I guess.",
  "Saw your scar catch the lantern light — didn't know if you were a bounty hunter or a ghost.",
  "Every town's got a story about the scarred stranger who won't stay down. Guess that's you.",
];

export interface DoctorTreatmentOption {
  id: 'full_heal' | 'suture_bleed' | 'splint_fracture' | 'detox_cure';
  label: string;
  desc: string;
  costScrip: number;
}

export const DOCTOR_TREATMENTS: ReadonlyArray<DoctorTreatmentOption> = [
  { id: 'full_heal', label: 'Full Trauma Patch', desc: 'Restore HP to 100%, stop bleeds & pain', costScrip: 18 },
  { id: 'suture_bleed', label: 'Suture & Bandage', desc: 'Stop all heavy bleeding & +45 HP', costScrip: 10 },
  { id: 'splint_fracture', label: 'Set & Splint Bone', desc: 'Clear fractures & restore mobility', costScrip: 14 },
  { id: 'detox_cure', label: 'Antibiotic & Detox', desc: 'Cure illness, infection & poison', costScrip: 22 },
];


