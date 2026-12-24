/**
 * Crisp 32×32 Pixel-Art Raster Item Icon Generator & Cache
 *
 * Generates distinct, dark-outlined 32×32 PNG sprites (via HTMLCanvasElement in browser,
 * with crisp SVG data-URI fallback when running headless in Node.js tests) for every firearm,
 * melee tool, hand slot, ammo box, medical item, food, material, equipable, and quest item.
 */

export type ItemIconKey =
  | 'empty_hand'
  | 'crowbar'
  | 'hatchet'
  | 'fire_axe'
  | 'spiked_bat'
  | 'machete'
  | 'pickaxe'
  | 'shovel'
  | 'handsaw'
  | 'stone_knife'
  | 'stone_hatchet'
  | 'stone_pickaxe'
  | 'wooden_spear'
  | 'wpn_ranch_3006_bolt'
  | 'wpn_300blk_suppressed'
  | 'wpn_12ga_pump'
  | 'wpn_3030_lever'
  | 'wpn_357_revolver'
  | 'wpn_ar15_556'
  | 'wpn_9mm_pistol'
  | 'wpn_mp5_smg'
  | 'wpn_dbl_12ga'
  | 'wpn_22lr_trail'
  | 'wpn_trench_1897'
  | 'wpn_akm_762'
  | 'wpn_hunting_bow'
  | 'ammo_rifle3006'
  | 'ammo_carbine300blk'
  | 'ammo_shotgun12ga'
  | 'ammo_pistol9mm'
  | 'ammo_rimfire22'
  | 'ammo_arrows'
  | 'med_bandage'
  | 'med_splint'
  | 'med_ki_tablet'
  | 'med_painkillers'
  | 'med_cbd_oil'
  | 'med_rolled_joint'
  | 'food_psilocybin'
  | 'food_lions_mane'
  | 'food_reishi'
  | 'food_amanita'
  | 'food_ration'
  | 'food_huckleberries'
  | 'food_cooked_meat'
  | 'food_roast_elk_steak'
  | 'food_bear_medallion'
  | 'food_smoked_rabbit'
  | 'food_venison_stew'
  | 'food_water_bottle'
  | 'kayak_paddle'
  | 'pda_device'
  | 'wpn_slingshot'
  | 'ammo_rocks'
  | 'eq_watch'
  | 'eq_pack_day'
  | 'eq_pack_hemp'
  | 'eq_pack_tactical'
  | 'eq_pack_alpine'
  | 'eq_armor_flannel'
  | 'eq_armor_duster'
  | 'eq_armor_kevlar'
  | 'eq_armor_plate'
  | 'eq_armor_hazmat'
  | 'eq_light_flashlight'
  | 'eq_light_torch'
  | 'eq_light_glow_green'
  | 'eq_light_glow_amber'
  | 'mat_wood'
  | 'mat_lumber'
  | 'mat_stone'
  | 'mat_iron'
  | 'mat_coal'
  | 'mat_lead'
  | 'mat_brass'
  | 'mat_cloth'
  | 'mat_hemp'
  | 'mat_herb'
  | 'mat_hide'
  | 'mat_feathers'
  | 'mat_glass'
  | 'eq_bedroll'
  | 'eq_head_beanie'
  | 'eq_head_hardhat'
  | 'eq_head_helmet'
  | 'eq_face_bandana'
  | 'eq_face_respirator'
  | 'eq_face_nvg'
  | 'eq_pants_jeans'
  | 'eq_pants_cargo'
  | 'eq_boots_trail'
  | 'eq_boots_combat'
  | 'eq_undersuit_hazmat'
  | 'eq_undersuit_lead'
  | 'eq_undersuit_thermal'
  | 'eq_undersuit_biomesh'
  | 'eq_undersuit_kevlar'
  | 'eq_undersuit_neoprene'
  | 'eq_undersuit_fleece'
  | 'eq_undersuit_nomex'
  | 'eq_undersuit_hemp'
  | 'eq_undersuit_scrub'
  | 'trinket_compass'
  | 'trinket_elk'
  | 'trinket_pouch'
  | 'trinket_locket'
  | 'trinket_rabbit'
  | 'trinket_whistle'
  | 'trinket_copper'
  | 'trinket_dogtag'
  | 'trinket_striker'
  | 'trinket_loupe'
  | 'food_raw_venison'
  | 'food_raw_poultry'
  | 'food_burnt_meat'
  | 'food_murky_water'
  | 'food_apple_red'
  | 'food_apple_green'
  | 'food_apple_gold'
  | 'food_apple_spoiled'
  | 'food_raw_elk'
  | 'food_raw_rabbit'
  | 'food_raw_boar'
  | 'food_raw_fish'
  | 'food_jerky'
  | 'food_salted_meat'
  | 'food_bone_broth'
  | 'food_stew'
  | 'food_dried_berries'
  | 'food_boiled_water'
  | 'food_filtered_water'
  | 'food_flatbread'
  | 'food_canned_goods'
  | 'food_ration_brick'
  | 'food_empty_can'
  | 'food_empty_bottle'
  | 'tool_campfire_kit'
  | 'cw_cooking_pot'
  | 'cw_frying_pan'
  | 'cw_tin_can_pot'
  | 'cw_canteen'
  | 'att_optic'
  | 'att_muzzle'
  | 'att_underbarrel'
  | 'att_rail'
  | 'att_mag'
  | 'att_stock'
  | 'med_charcoal'
  | 'med_antibiotics'
  | 'med_antiseptic'
  | 'med_electrolytes'
  | 'med_herbal_tea'
  | 'med_suture_kit'
  | 'med_stim_injector'
  | 'throw_dynamite'
  | 'throw_frag_grenade'
  | 'mat_bone'
  | 'mat_fat'
  | 'mat_copper'
  | 'mat_uranium'
  | 'mat_sticks'
  | 'mat_sulfur'
  | 'quest_case'
  | 'generic_crate';

export interface ItemIconTarget {
  kind?: string;
  code?: string;
  category?: string;
  weaponCode?: string;
  meleeId?: string;
  ammoKey?: string;
  equipKind?: string;
  equipValue?: string;
  effectKind?: string;
  resourceKey?: string;
  gearId?: string;
  attachmentId?: string;
  cookwareId?: string;
  foodDoneness?: string;
  expansionItemId?: string;
  id?: string;
}

const SIZE = 32;
const iconUrlCache = new Map<string, string>();

class PixelGrid {
  readonly buf = new Uint32Array(SIZE * SIZE); // 0xAABBGGRR or 0 for empty; stored as #RRGGBB string map or int
  readonly colors: Array<string | null> = new Array(SIZE * SIZE).fill(null);

  px(x: number, y: number, color: string): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= SIZE || iy < 0 || iy >= SIZE) return;
    this.colors[iy * SIZE + ix] = color;
  }

  rect(x: number, y: number, w: number, h: number, color: string): void {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    const rw = Math.round(w);
    const rh = Math.round(h);
    for (let dy = 0; dy < rh; dy++) {
      for (let dx = 0; dx < rw; dx++) {
        this.px(x0 + dx, y0 + dy, color);
      }
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, color: string, thickness = 1): void {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1) * 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      if (thickness <= 1) {
        this.px(cx, cy, color);
      } else {
        this.rect(cx - (thickness - 1) * 0.5, cy - (thickness - 1) * 0.5, thickness, thickness, color);
      }
    }
  }

  circle(cx: number, cy: number, r: number, color: string): void {
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) this.px(x, y, color);
      }
    }
  }

  /** Adds a crisp 1px dark silhouette outline around all filled pixels. */
  applyOutline(outlineColor = '#111418'): void {
    const snapshot = this.colors.slice();
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (snapshot[y * SIZE + x] !== null) continue;
        for (const [dx, dy] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < SIZE && ny >= 0 && ny < SIZE && snapshot[ny * SIZE + nx] !== null) {
            this.colors[y * SIZE + x] = outlineColor;
            break;
          }
        }
      }
    }
  }

  toDataUrl(): string {
    if (typeof document !== 'undefined') {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = SIZE;
        canvas.height = SIZE;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          for (let y = 0; y < SIZE; y++) {
            for (let x = 0; x < SIZE; x++) {
              const col = this.colors[y * SIZE + x];
              if (!col) continue;
              ctx.fillStyle = col;
              ctx.fillRect(x, y, 1, 1);
            }
          }
          return canvas.toDataURL('image/png');
        }
      } catch {
        // fallback to SVG below
      }
    }
    const rects: string[] = [];
    for (let y = 0; y < SIZE; y++) {
      let x = 0;
      while (x < SIZE) {
        const col = this.colors[y * SIZE + x];
        if (!col) {
          x++;
          continue;
        }
        let w = 1;
        while (x + w < SIZE && this.colors[y * SIZE + x + w] === col) w++;
        rects.push(`<rect x="${x}" y="${y}" width="${w}" height="1" fill="${col}"/>`);
        x += w;
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }
}

function drawSpritePixels(key: ItemIconKey): PixelGrid {
  const g = new PixelGrid();

  switch (key) {
    case 'empty_hand': {
      g.rect(11, 21, 9, 6, '#3f4a56'); // sleeve cuff
      g.rect(12, 22, 7, 1, '#586675');
      g.rect(10, 13, 10, 9, '#d6a47c'); // palm
      g.rect(12, 14, 6, 6, '#e5b790');
      g.rect(7, 14, 3, 5, '#cc9870'); // thumb
      g.rect(7, 14, 2, 2, '#e5b790');
      g.rect(10, 7, 2, 7, '#e5b790'); // fingers
      g.rect(13, 5, 2, 9, '#ebbf99');
      g.rect(16, 6, 2, 8, '#e5b790');
      g.rect(19, 9, 2, 6, '#d6a47c');
      break;
    }

    case 'mat_glass': {
      g.rect(7, 7, 18, 18, '#88a8b8');
      g.rect(8, 8, 16, 16, '#b8d8e6');
      g.line(9, 19, 19, 9, '#eef8ff', 2);
      g.line(13, 21, 21, 13, '#d6eef8', 1);
      g.rect(7, 7, 18, 2, '#5c7280');
      g.rect(7, 23, 18, 2, '#5c7280');
      break;
    }

    case 'crowbar': {
      g.line(7, 25, 22, 10, '#a83c32', 3); // shaft
      g.line(7, 25, 21, 11, '#cb5246', 1); // highlight
      g.line(21, 10, 24, 6, '#9098a2', 3); // curved claw
      g.line(24, 6, 20, 5, '#c8d1da', 2);
      g.line(5, 27, 8, 24, '#b8c2cc', 2); // chisel end
      break;
    }

    case 'hatchet': {
      g.line(8, 25, 21, 11, '#7a5233', 2); // hickory handle
      g.line(9, 24, 20, 12, '#9c6c46', 1);
      g.rect(17, 7, 7, 7, '#58626b'); // head
      g.rect(22, 8, 3, 7, '#8e9aa6');
      g.line(25, 8, 25, 15, '#dce4ec', 1); // honed edge
      break;
    }

    case 'fire_axe': {
      g.line(6, 27, 22, 10, '#b33d32', 2); // long red handle
      g.line(7, 26, 12, 21, '#2f353b', 2); // grip wrap
      g.rect(16, 6, 8, 7, '#b53a2e'); // painted head poll
      g.rect(21, 7, 5, 8, '#95a1ad'); // blade
      g.line(26, 7, 26, 15, '#e2e9f0', 1); // edge
      g.line(16, 7, 13, 5, '#b8c2cc', 2); // rear spike
      break;
    }

    case 'spiked_bat': {
      g.line(6, 26, 24, 8, '#8a623c', 2);
      g.line(15, 17, 25, 7, '#a87b4e', 3);
      g.line(16, 16, 24, 8, '#c29666', 1);
      g.px(19, 10, '#dce4ed');
      g.px(23, 13, '#dce4ed');
      g.px(22, 6, '#dce4ed');
      g.px(26, 10, '#dce4ed');
      break;
    }

    case 'machete': {
      g.line(6, 25, 10, 21, '#4f3827', 3); // walnut handle
      g.px(7, 24, '#c4a468'); // brass rivet
      g.line(10, 21, 25, 6, '#76828d', 3); // blade
      g.line(11, 22, 26, 8, '#c8d2dc', 2); // bright cutting edge
      g.rect(22, 6, 4, 3, '#a9b5c2');
      break;
    }

    case 'pickaxe': {
      g.line(7, 25, 22, 10, '#7c5534', 2);
      g.rect(19, 8, 4, 4, '#5a636b'); // eye socket
      g.line(13, 7, 21, 9, '#6e7984', 2); // left arm
      g.line(21, 9, 25, 17, '#6e7984', 2); // right arm
      g.px(12, 7, '#dce4ec');
      g.px(25, 18, '#dce4ec');
      break;
    }

    case 'shovel': {
      g.rect(6, 23, 4, 4, '#6e492c'); // D grip
      g.line(9, 23, 19, 13, '#8c613e', 2);
      g.line(18, 12, 26, 6, '#6f7982', 4); // spade blade
      g.line(22, 10, 27, 5, '#b6c1cc', 2);
      break;
    }

    case 'handsaw': {
      g.rect(5, 14, 6, 7, '#754b2c'); // wood grip
      g.rect(7, 16, 2, 3, '#1e2429'); // finger cutout
      g.rect(11, 13, 16, 5, '#9eaab5'); // saw steel plate
      g.line(11, 13, 27, 14, '#ced8e2', 1);
      for (let x = 12; x <= 26; x += 2) {
        g.px(x, 18, '#d4dde6'); // serrated teeth
      }
      break;
    }

    case 'stone_knife': {
      g.line(6, 25, 12, 19, '#7a5735', 3); // lashed stick handle
      g.line(11, 20, 14, 17, '#a89c6a', 2); // fiber lashing
      g.line(13, 18, 24, 7, '#6f7470', 3); // knapped flint blade
      g.line(14, 19, 25, 9, '#b5bab2', 1); // sharp edge
      break;
    }

    case 'stone_hatchet': {
      g.line(7, 25, 21, 11, '#7a5634', 2);
      g.rect(18, 7, 7, 6, '#767a75'); // river stone head
      g.line(23, 8, 24, 13, '#aeb4ad', 1); // chipped cutting edge
      g.line(17, 13, 21, 9, '#9f9462', 2); // plant fiber binding
      break;
    }

    case 'stone_pickaxe': {
      g.line(7, 25, 21, 11, '#7a5634', 2);
      g.line(13, 7, 21, 9, '#767973', 3); // stone head left
      g.line(21, 9, 25, 17, '#767973', 3); // stone head right
      g.px(12, 7, '#c2c6be');
      g.px(25, 18, '#c2c6be');
      g.line(18, 12, 22, 8, '#a39765', 2); // fiber lashing
      break;
    }

    case 'wooden_spear': {
      g.line(5, 26, 24, 7, '#8f6439', 2); // long sharpened shaft
      g.line(22, 9, 27, 4, '#c29c6a', 2); // fire-hardened tip
      g.px(27, 4, '#e0c7a0');
      g.line(20, 11, 22, 9, '#a39765', 1); // sinew wrap
      break;
    }

    // --- FIREARMS ---
    case 'wpn_ranch_3006_bolt':
    case 'wpn_22lr_trail': {
      const hasScope = key === 'wpn_ranch_3006_bolt';
      const stockCol = key === 'wpn_22lr_trail' ? '#7b5030' : '#8b5732';
      g.line(4, 21, 14, 15, stockCol, 3); // buttstock & forend
      g.rect(12, 14, 9, 3, stockCol);
      g.rect(13, 13, 15, 2, '#414a52'); // long barrel
      g.rect(14, 12, 6, 2, '#5a6670'); // receiver
      g.px(16, 15, '#c4ccd4'); // bolt handle
      if (hasScope) {
        g.rect(13, 9, 9, 2, '#2a3036'); // 4x hunting scope
        g.px(12, 9, '#5e88a3'); // glass lens
        g.px(22, 9, '#5e88a3');
      }
      break;
    }

    case 'wpn_3030_lever': {
      g.line(4, 21, 13, 15, '#7e4827', 3); // walnut stock
      g.rect(12, 14, 6, 3, '#b88f4c'); // brass/blued receiver
      g.rect(17, 13, 11, 2, '#3d464f'); // octagon barrel
      g.rect(17, 15, 9, 1, '#58646e'); // mag tube
      g.rect(11, 17, 4, 2, '#626f7a'); // lever loop
      break;
    }

    case 'wpn_300blk_suppressed':
    case 'wpn_ar15_556': {
      const sup = key === 'wpn_300blk_suppressed';
      g.rect(4, 14, 6, 4, '#2d333a'); // collapsible stock
      g.rect(10, 13, 9, 3, '#465059'); // upper/lower receiver
      g.rect(12, 16, 3, 5, '#353d45'); // pistol grip
      g.line(15, 16, 17, 22, '#282f36', 3); // 30rd curved magazine
      g.rect(18, 13, 6, 3, '#3b434b'); // handguard
      g.rect(24, 13, sup ? 5 : 4, sup ? 3 : 2, sup ? '#23282e' : '#57636e'); // barrel / suppressor can
      g.rect(13, 11, 4, 2, '#5c6670'); // optic/sight
      break;
    }

    case 'wpn_akm_762': {
      g.line(4, 19, 11, 14, '#8b4e27', 3); // wood buttstock
      g.rect(11, 13, 8, 3, '#454e57'); // stamped receiver
      g.rect(11, 16, 2, 4, '#6e3d20'); // grip
      g.line(15, 16, 19, 23, '#b86336', 3); // iconic curved bakelite mag
      g.rect(19, 13, 5, 3, '#9c5a30'); // wood handguard
      g.rect(24, 13, 5, 2, '#3d464e'); // barrel
      break;
    }

    case 'wpn_12ga_pump':
    case 'wpn_trench_1897':
    case 'wpn_dbl_12ga': {
      const stockCol = key === 'wpn_trench_1897' ? '#7a4b2a' : key === 'wpn_dbl_12ga' ? '#6c4023' : '#2f353b';
      const pumpCol = key === 'wpn_12ga_pump' ? '#2c3238' : '#85532f';
      g.line(4, 21, 13, 15, stockCol, 3);
      g.rect(12, 13, 6, 3, '#4f5963');
      g.rect(17, 13, 12, 2, '#3e4750'); // barrel
      if (key !== 'wpn_dbl_12ga') {
        g.rect(18, 15, 8, 2, pumpCol); // pump forend
      } else {
        g.rect(17, 15, 11, 1, '#58646e'); // twin barrel
      }
      if (key === 'wpn_trench_1897') {
        g.rect(18, 12, 6, 1, '#8c99a6'); // perforated heatshield
      }
      break;
    }

    case 'wpn_mp5_smg': {
      g.rect(5, 14, 5, 2, '#363e47'); // sliding stock
      g.rect(10, 13, 10, 3, '#2b3238'); // receiver
      g.rect(11, 16, 3, 5, '#252b30'); // grip
      g.line(15, 16, 17, 23, '#3b444d', 2); // curved MP5 mag
      g.rect(20, 14, 5, 2, '#22282e'); // forearm
      g.rect(25, 13, 3, 2, '#4f5963'); // muzzle
      break;
    }

    case 'wpn_357_revolver': {
      g.line(7, 22, 11, 15, '#7c4b2b', 3); // walnut grip
      g.rect(11, 12, 6, 4, '#8d98a4'); // cylinder frame
      g.rect(12, 13, 4, 2, '#b6c1cc'); // fluted cylinder highlight
      g.rect(17, 12, 9, 2, '#7d8894'); // ribbed barrel
      g.px(10, 11, '#a2adb8'); // hammer spur
      g.px(13, 17, '#646e78'); // trigger guard
      break;
    }

    case 'wpn_9mm_pistol': {
      g.line(8, 22, 12, 15, '#2c3238', 3); // angled grip
      g.rect(10, 11, 13, 3, '#46505a'); // steel slide
      g.rect(11, 11, 11, 1, '#798591'); // top bevel
      g.rect(11, 14, 9, 2, '#2e353c'); // polymer frame
      g.px(14, 17, '#5a6570'); // trigger guard
      break;
    }

    case 'wpn_hunting_bow': {
      g.line(10, 5, 16, 12, '#698556', 2); // upper limb
      g.rect(15, 12, 3, 8, '#4f3a29'); // riser grip
      g.line(16, 20, 10, 27, '#698556', 2); // lower limb
      g.line(10, 6, 10, 26, '#d9d4c7', 1); // bowstring
      g.line(9, 16, 25, 16, '#b58d5a', 1); // arrow shaft
      g.px(25, 15, '#ced8e2'); // broadhead
      g.px(26, 16, '#ced8e2');
      g.px(25, 17, '#ced8e2');
      g.px(10, 15, '#c94c42'); // fletching
      g.px(10, 17, '#c94c42');
      break;
    }

    // --- AMMO ---
    case 'ammo_rifle3006':
    case 'ammo_carbine300blk':
    case 'ammo_pistol9mm':
    case 'ammo_rimfire22': {
      const boxCol =
        key === 'ammo_rifle3006'
          ? '#4b5c42'
          : key === 'ammo_carbine300blk'
            ? '#525b49'
            : key === 'ammo_pistol9mm'
              ? '#8f6b43'
              : '#9c7c3e';
      g.rect(6, 14, 20, 12, boxCol);
      g.rect(7, 17, 18, 4, '#d9c79c'); // cardboard stripe
      for (const bx of [9, 15, 21]) {
        g.rect(bx, 8, 2, 6, '#d1a44a'); // brass casings
        g.rect(bx, 6, 2, 2, key === 'ammo_carbine300blk' ? '#6ea858' : '#b86842'); // bullet tip
      }
      break;
    }

    case 'ammo_shotgun12ga': {
      for (const sx of [9, 17]) {
        g.rect(sx, 8, 6, 12, '#b83c32'); // red plastic hull
        g.rect(sx + 1, 9, 2, 10, '#db5448'); // rib highlight
        g.rect(sx, 20, 6, 4, '#d4aa4c'); // brass base
      }
      break;
    }

    case 'ammo_arrows': {
      for (let i = 0; i < 3; i++) {
        const ox = i * 4;
        g.line(7 + ox, 24, 20 + ox, 8, '#a67b4d', 1);
        g.px(21 + ox, 7, '#cfd8e3'); // broadhead
        g.px(7 + ox, 25, '#649e56'); // fletching
      }
      break;
    }

    // --- MEDICAL & CONSUMABLES ---
    case 'med_bandage': {
      g.rect(6, 10, 20, 13, '#e8e2d6');
      g.rect(8, 12, 16, 9, '#f6f2ea');
      g.rect(14, 12, 4, 9, '#cf443a'); // red cross vertical
      g.rect(11, 15, 10, 3, '#cf443a'); // red cross horizontal
      break;
    }

    case 'med_splint': {
      g.rect(7, 8, 18, 16, '#d97e38');
      g.rect(9, 10, 14, 12, '#e8964f');
      g.rect(6, 13, 20, 3, '#333b44'); // velcro strap
      g.rect(14, 13, 4, 3, '#a8b5c2'); // buckle
      break;
    }

    case 'med_ki_tablet': {
      g.rect(7, 8, 18, 16, '#c8d1d8'); // foil card
      g.rect(9, 10, 14, 12, '#dfe6ec');
      for (const py of [12, 17]) {
        for (const px of [11, 15, 19]) {
          g.rect(px, py, 2, 2, '#73b35c'); // tablets
        }
      }
      break;
    }

    case 'med_painkillers': {
      g.rect(11, 6, 10, 4, '#eee8dc'); // white cap
      g.rect(10, 10, 12, 15, '#c9762c'); // amber bottle
      g.rect(11, 13, 10, 8, '#f0eadf'); // label
      g.rect(15, 14, 2, 6, '#c94c42');
      g.rect(13, 16, 6, 2, '#c94c42');
      break;
    }

    case 'med_cbd_oil': {
      g.rect(14, 5, 4, 4, '#24292e'); // dropper bulb
      g.rect(13, 9, 6, 2, '#b8c2cc'); // collar
      g.rect(10, 11, 12, 15, '#2b6b3f'); // green glass bottle
      g.rect(12, 14, 8, 9, '#d6a442'); // golden oil label
      g.px(13, 15, '#f2cf72');
      break;
    }

    case 'med_rolled_joint': {
      g.line(7, 23, 23, 9, '#ede6d8', 3); // rolled cone
      g.rect(22, 8, 3, 2, '#629c52'); // green tip / ember
      g.px(25, 7, '#eb6838');
      break;
    }

    case 'food_psilocybin': {
      g.rect(14, 15, 4, 10, '#dfd6c8'); // stem
      g.rect(14, 21, 4, 2, '#6d7c99'); // subtle blue bruising near base
      g.circle(16, 12, 6, '#b37e32'); // golden-ochre cap matching wytex tile 89
      g.rect(11, 9, 10, 4, '#d9a44b');
      g.rect(12, 8, 8, 2, '#ebbf6a');
      g.rect(12, 14, 8, 1, '#5e3d19'); // dark gills
      g.px(14, 10, '#f5d996'); // cap highlights
      g.px(18, 11, '#8c5d22');
      break;
    }

    case 'food_lions_mane': {
      // Shaggy ivory cascading pom-pom fungus (Hericium erinaceus)
      g.circle(16, 14, 8, '#e8e0cf');
      g.circle(12, 15, 5, '#dcd2bd');
      g.circle(20, 15, 5, '#f2ecde');
      g.circle(16, 10, 5, '#f7f3ea');
      // Hanging tooth-like icicle spines along lower rim
      for (const sx of [9, 11, 13, 15, 17, 19, 21, 23]) {
        const len = 3 + ((sx * 3) % 4);
        g.rect(sx, 17, 1, len, sx % 4 === 1 ? '#f5f0e6' : '#cfc3a9');
      }
      g.rect(14, 12, 3, 2, '#fffcf5');
      g.rect(18, 13, 2, 2, '#d4c6aa');
      break;
    }

    case 'food_reishi': {
      // Lacquered kidney-shaped bracket shelf fungus (Ganoderma lucidum)
      g.rect(12, 18, 4, 8, '#4a1b14'); // dark varnished side stem
      g.rect(13, 18, 2, 8, '#6e281d');
      g.circle(17, 13, 7, '#8f2419'); // glossy crimson body
      g.circle(13, 14, 5, '#7a1c13');
      g.rect(10, 12, 14, 3, '#c44521'); // concentric amber ring
      g.rect(11, 9, 12, 3, '#e8932c'); // fresh bright golden-cream growing margin
      g.rect(13, 8, 8, 1, '#f5d273');
      g.px(18, 13, '#f0714a'); // lacquered specular glint
      g.px(19, 13, '#f7a98c');
      break;
    }

    case 'food_amanita': {
      // Classic scarlet-red Fly Agaric with white warts and bulbous skirted stem
      g.rect(13, 15, 6, 10, '#ebe5d8'); // thick white stem
      g.rect(12, 23, 8, 3, '#d9d1c1'); // bulbous volva base
      g.rect(12, 18, 8, 2, '#f5f1e6'); // ring/skirt
      g.circle(16, 12, 8, '#c22923'); // vivid scarlet dome
      g.rect(9, 11, 14, 4, '#d9382e');
      g.rect(10, 15, 12, 1, '#ede8dc'); // crisp pale gills underneath
      // Iconic raised white warts/spots
      g.rect(12, 9, 2, 2, '#f7f4ed');
      g.rect(17, 7, 2, 2, '#f7f4ed');
      g.rect(19, 11, 2, 2, '#f7f4ed');
      g.rect(10, 12, 2, 1, '#f7f4ed');
      g.rect(15, 11, 2, 2, '#f7f4ed');
      break;
    }

    case 'kayak_paddle': {
      // Double-bladed orange/black touring paddle
      g.line(8, 24, 24, 8, '#2b3036', 2);
      g.line(5, 25, 10, 20, '#d97b29', 4);
      g.line(22, 10, 27, 5, '#d97b29', 4);
      g.px(6, 24, '#f2a44e');
      g.px(25, 6, '#f2a44e');
      g.rect(13, 17, 2, 2, '#5c636b');
      g.rect(17, 13, 2, 2, '#5c636b');
      break;
    }

    case 'pda_device': {
      // Ruggedized tactical handheld PDA terminal with glowing green topo radar screen
      g.rect(8, 5, 16, 22, '#2d353d');
      g.rect(9, 6, 14, 20, '#3f4a54');
      g.rect(10, 8, 12, 11, '#122921'); // recessed screen
      g.rect(11, 13, 10, 1, '#266b4c'); // grid line
      g.rect(16, 9, 1, 9, '#266b4c');
      g.px(13, 11, '#6ff29d'); // airdrop ping blip
      g.px(19, 16, '#f26a5a'); // ambush blip
      g.rect(10, 21, 3, 2, '#c9a24b'); // amber button
      g.rect(15, 21, 6, 2, '#22282e'); // d-pad
      g.rect(20, 2, 2, 4, '#24292e'); // stub antenna
      break;
    }

    case 'wpn_slingshot': {
      // Classic Y-forked ash-wood survival slingshot with amber elastic bands & leather pouch
      g.rect(14, 17, 4, 11, '#6e4728'); // carved handle
      g.rect(15, 18, 2, 9, '#8f5e36'); // handle highlight
      g.line(15, 17, 9, 7, '#6e4728', 2); // left fork arm
      g.line(17, 17, 23, 7, '#6e4728', 2); // right fork arm
      g.line(9, 7, 15, 14, '#c98e3e', 1); // left rubber band
      g.line(23, 7, 17, 14, '#c98e3e', 1); // right rubber band
      g.rect(14, 13, 4, 3, '#3b2416'); // leather rock pouch
      g.px(15, 14, '#8e969c'); // loaded pebble glint
      break;
    }

    case 'ammo_rocks': {
      // Cluster of smooth river stones usable as slingshot ammo
      g.rect(7, 16, 10, 7, '#686f75');
      g.rect(8, 15, 8, 9, '#686f75');
      g.rect(9, 16, 5, 3, '#929aa1');
      g.rect(16, 15, 10, 7, '#5a6066');
      g.rect(17, 14, 8, 9, '#5a6066');
      g.rect(18, 15, 5, 3, '#81888f');
      g.rect(12, 9, 9, 7, '#72787e');
      g.rect(13, 8, 7, 9, '#72787e');
      g.rect(14, 9, 4, 2, '#a6aeb5');
      break;
    }

    case 'food_ration': {
      g.rect(9, 8, 14, 16, '#929ba3'); // tin can
      g.rect(10, 11, 12, 10, '#b56e3c'); // ranch stew label
      g.rect(11, 13, 10, 3, '#e6d6b5');
      g.rect(10, 7, 12, 2, '#cfd8e2'); // lid rim
      break;
    }

    case 'food_huckleberries': {
      g.rect(13, 8, 6, 3, '#588c4a'); // leaves
      g.circle(12, 16, 4, '#4c4088');
      g.circle(19, 17, 4, '#5a4b9e');
      g.circle(16, 21, 4, '#3e3375');
      g.px(11, 15, '#9588db'); // berry highlights
      g.px(18, 16, '#9588db');
      g.px(15, 20, '#8475c9');
      break;
    }

    case 'food_cooked_meat': {
      g.circle(14, 16, 6, '#8c4430');
      g.circle(19, 15, 5, '#9e4f38');
      g.rect(10, 13, 11, 5, '#ad5b42');
      g.line(11, 13, 15, 17, '#3d1c14', 1); // grill char marks
      g.line(16, 12, 20, 16, '#3d1c14', 1);
      g.rect(19, 16, 3, 2, '#ede0cc'); // bone/marbling
      break;
    }

    case 'food_roast_elk_steak': {
      g.circle(12, 16, 6, '#6e2c22');
      g.circle(18, 16, 6, '#803428');
      g.rect(10, 12, 12, 8, '#964234');
      g.rect(11, 11, 10, 2, '#d9c2a8'); // fat cap
      g.line(11, 14, 14, 18, '#2f1410', 1); // thick sear bars
      g.line(16, 13, 19, 17, '#2f1410', 1);
      g.rect(20, 15, 3, 3, '#efe4d0'); // marrow bone
      break;
    }

    case 'food_bear_medallion': {
      g.circle(13, 16, 6, '#5c261c');
      g.circle(19, 16, 6, '#703024');
      g.rect(10, 13, 12, 6, '#8f442c');
      g.rect(12, 12, 8, 2, '#d99848'); // honey-fat glaze sheen
      g.px(14, 15, '#e8bc72');
      g.px(18, 15, '#e8bc72');
      g.line(11, 16, 21, 16, '#361610', 1);
      break;
    }

    case 'food_smoked_rabbit': {
      g.rect(8, 14, 16, 5, '#8f5234');
      g.circle(10, 16, 4, '#a66240');
      g.circle(20, 16, 3, '#7a442a');
      g.rect(22, 15, 4, 2, '#ebe0cc'); // leg bone
      g.line(10, 14, 13, 18, '#422216', 1); // smoke ribs
      g.line(15, 14, 18, 18, '#422216', 1);
      g.rect(7, 13, 3, 2, '#c89b6e'); // crisp herb rub
      break;
    }

    case 'food_venison_stew': {
      g.rect(8, 14, 16, 9, '#4c565c'); // enamel bowl
      g.rect(9, 21, 14, 3, '#32393d');
      g.rect(9, 12, 14, 4, '#8a4224'); // hearty broth
      g.rect(11, 13, 3, 2, '#d98a36'); // carrot cube
      g.rect(16, 12, 3, 2, '#693024'); // elk chunk
      g.rect(14, 14, 3, 2, '#b8a882'); // potato
      g.px(12, 9, '#d8dfe4'); // steam wisps
      g.px(18, 8, '#d8dfe4');
      g.px(15, 7, '#cfd8de');
      break;
    }

    case 'food_water_bottle': {
      g.rect(13, 5, 6, 3, '#4e5962'); // cap
      g.rect(9, 8, 14, 17, '#427ba3'); // canteen body
      g.rect(11, 10, 4, 12, '#6ba8d1'); // reflection
      g.rect(9, 16, 14, 4, '#586e4c'); // canvas pouch sleeve
      break;
    }

    // --- EQUIPABLES ---
    case 'eq_watch': {
      g.rect(13, 4, 6, 7, '#4b5944'); // strap top
      g.rect(13, 21, 6, 7, '#4b5944'); // strap bottom
      g.rect(10, 10, 12, 12, '#8b96a1'); // bezel
      g.rect(12, 12, 8, 8, '#1b2229'); // dial
      g.line(16, 16, 16, 13, '#e3b55c', 1); // minute hand
      g.line(16, 16, 19, 16, '#e3b55c', 1); // hour hand
      break;
    }

    case 'eq_pack_day':
    case 'eq_pack_hemp':
    case 'eq_pack_tactical':
    case 'eq_pack_alpine': {
      const body =
        key === 'eq_pack_day'
          ? '#9e7d54'
          : key === 'eq_pack_hemp'
            ? '#7c8f5e'
            : key === 'eq_pack_tactical'
              ? '#4c5c44'
              : '#3b6d7c';
      const trim =
        key === 'eq_pack_alpine' ? '#d98842' : '#c9a659';
      g.rect(12, 5, 8, 3, body); // handle
      g.rect(8, 8, 16, 18, body); // main pack
      g.rect(9, 8, 14, 7, trim); // top flap / trim
      g.rect(10, 17, 12, 7, body); // front pocket
      g.rect(11, 14, 2, 3, '#d9b562'); // brass buckles
      g.rect(19, 14, 2, 3, '#d9b562');
      break;
    }

    case 'eq_armor_flannel':
    case 'eq_armor_duster':
    case 'eq_armor_kevlar':
    case 'eq_armor_plate':
    case 'eq_armor_hazmat': {
      const base =
        key === 'eq_armor_flannel'
          ? '#9c3e36'
          : key === 'eq_armor_duster'
            ? '#6e492e'
            : key === 'eq_armor_kevlar'
              ? '#36465c'
              : key === 'eq_armor_plate'
                ? '#4c5e44'
                : '#cf9e32';
      g.rect(9, 7, 14, 18, base);
      if (key === 'eq_armor_flannel' || key === 'eq_armor_duster' || key === 'eq_armor_hazmat') {
        g.rect(5, 8, 5, 11, base); // sleeves
        g.rect(22, 8, 5, 11, base);
      }
      g.rect(13, 6, 6, 3, '#111418'); // collar cutout
      if (key === 'eq_armor_plate' || key === 'eq_armor_kevlar') {
        g.rect(11, 11, 10, 9, '#2c343c'); // chest plate / MOLLE
        g.rect(12, 13, 8, 2, '#5a6670');
      } else if (key === 'eq_armor_hazmat') {
        g.rect(12, 7, 8, 5, '#5da6bf'); // face visor
      }
      break;
    }

    case 'eq_light_flashlight': {
      g.line(7, 23, 19, 11, '#2b3238', 4);
      g.line(18, 12, 23, 7, '#4f5a64', 5); // head bezel
      g.rect(21, 6, 4, 4, '#ffe688'); // lens glow
      break;
    }

    case 'eq_light_torch': {
      g.line(8, 25, 18, 15, '#7a5230', 3); // wooden shaft
      g.rect(16, 12, 4, 4, '#9c8b75'); // oil cloth wrap
      g.circle(21, 10, 4, '#ff7b2e'); // outer flame
      g.circle(21, 9, 2, '#ffe066'); // inner flame
      break;
    }

    case 'eq_light_glow_green':
    case 'eq_light_glow_amber': {
      const glow = key === 'eq_light_glow_green' ? '#66ff88' : '#ffbf4a';
      g.rect(13, 5, 6, 3, '#22282e'); // lanyard cap
      g.rect(13, 8, 6, 17, glow); // glowing chem tube
      g.rect(14, 10, 2, 13, '#ffffff'); // bright highlight
      break;
    }

    // --- MATERIALS & QUEST ---
    case 'mat_wood': {
      g.rect(7, 10, 18, 12, '#69472c');
      g.rect(8, 11, 16, 3, '#8c613e');
      g.circle(22, 16, 4, '#d4af7a'); // cut ring end
      g.px(22, 16, '#8a5d36');
      break;
    }

    case 'mat_lumber': {
      g.rect(6, 10, 20, 5, '#c4965a');
      g.rect(6, 16, 20, 5, '#b0824a');
      g.rect(8, 11, 16, 2, '#dba86e');
      break;
    }

    case 'mat_stone': {
      g.circle(16, 16, 7, '#767f88');
      g.rect(11, 11, 8, 5, '#99a3ad');
      g.rect(15, 17, 6, 4, '#5a626b');
      break;
    }

    case 'mat_iron':
    case 'mat_lead':
    case 'mat_brass': {
      const bar =
        key === 'mat_brass' ? '#c99e42' : key === 'mat_lead' ? '#586475' : '#9aa6b2';
      const hi =
        key === 'mat_brass' ? '#f0cb75' : key === 'mat_lead' ? '#7b8aa1' : '#d2dce6';
      g.rect(7, 12, 18, 9, bar);
      g.rect(9, 10, 14, 4, hi);
      break;
    }

    case 'mat_coal': {
      g.circle(14, 17, 5, '#25292e');
      g.circle(19, 15, 4, '#2e343b');
      g.px(13, 14, '#56606b');
      g.px(19, 13, '#56606b');
      break;
    }

    case 'mat_cloth':
    case 'mat_hide': {
      const col = key === 'mat_cloth' ? '#cfc4af' : '#9e6c44';
      const hi = key === 'mat_cloth' ? '#ebe3d3' : '#bd8456';
      g.rect(8, 9, 16, 14, col);
      g.rect(10, 11, 12, 5, hi);
      break;
    }

    case 'mat_hemp':
    case 'mat_herb': {
      g.line(16, 25, 16, 9, '#4c7a3e', 2);
      g.line(16, 18, 9, 12, key === 'mat_hemp' ? '#5c9c48' : '#73a656', 2);
      g.line(16, 18, 23, 12, key === 'mat_hemp' ? '#5c9c48' : '#73a656', 2);
      if (key === 'mat_herb') {
        g.rect(13, 7, 6, 3, '#f0e27d'); // yarrow blossom
      }
      break;
    }

    case 'mat_feathers': {
      g.line(8, 24, 24, 8, '#ebe6da', 2);
      g.line(13, 18, 22, 9, '#b5ac9e', 4);
      g.line(14, 17, 23, 8, '#f4efe6', 2);
      break;
    }

    case 'eq_bedroll': {
      g.rect(5, 12, 22, 11, '#58694a');
      g.rect(5, 12, 7, 11, '#3f4c34');
      g.rect(8, 14, 17, 3, '#728761');
      g.rect(10, 12, 2, 11, '#8c6943');
      g.rect(20, 12, 2, 11, '#8c6943');
      break;
    }

    case 'eq_head_beanie':
    case 'eq_head_hardhat':
    case 'eq_head_helmet': {
      const col = key === 'eq_head_hardhat' ? '#e0b034' : key === 'eq_head_helmet' ? '#495448' : '#7a523f';
      const hi = key === 'eq_head_hardhat' ? '#f5d26a' : key === 'eq_head_helmet' ? '#667565' : '#9c6c56';
      g.rect(8, 11, 16, 10, col);
      g.rect(10, 9, 12, 3, col);
      g.rect(10, 12, 8, 4, hi);
      g.rect(6, 19, 20, 4, key === 'eq_head_hardhat' ? '#c29321' : '#323833');
      break;
    }

    case 'eq_face_bandana':
    case 'eq_face_respirator': {
      if (key === 'eq_face_bandana') {
        g.rect(7, 11, 18, 9, '#9e3e34');
        g.rect(10, 19, 12, 4, '#87332a');
        g.rect(12, 13, 3, 2, '#f0e2c9');
        g.rect(18, 15, 3, 2, '#f0e2c9');
      } else {
        g.rect(9, 11, 14, 11, '#31373d');
        g.rect(5, 16, 6, 7, '#6b9459');
        g.rect(21, 16, 6, 7, '#6b9459');
        g.rect(13, 14, 6, 5, '#59636b');
      }
      break;
    }

    case 'eq_face_nvg': {
      // Tactical strap + bridge mount + dual cylindrical PVS-31 phosphor tubes
      g.rect(4, 11, 24, 4, '#262b26');
      g.rect(12, 8, 8, 5, '#4b5257');
      g.rect(11, 13, 10, 4, '#1d2224');
      // Left tube & glowing emerald objective lens
      g.rect(6, 13, 8, 9, '#1b2022');
      g.rect(7, 14, 6, 7, '#0f2d1b');
      g.rect(8, 15, 4, 5, '#35ff7a');
      g.rect(9, 15, 2, 2, '#baffd1');
      // Right tube & glowing emerald objective lens
      g.rect(18, 13, 8, 9, '#1b2022');
      g.rect(19, 14, 6, 7, '#0f2d1b');
      g.rect(20, 15, 4, 5, '#35ff7a');
      g.rect(21, 15, 2, 2, '#baffd1');
      break;
    }

    case 'eq_pants_jeans':
    case 'eq_pants_cargo': {
      const col = key === 'eq_pants_jeans' ? '#3d5878' : '#58614c';
      const hi = key === 'eq_pants_jeans' ? '#5678a1' : '#748065';
      g.rect(9, 7, 14, 6, col);
      g.rect(9, 13, 6, 13, col);
      g.rect(17, 13, 6, 13, col);
      g.rect(10, 9, 12, 2, '#2d241b');
      if (key === 'eq_pants_cargo') {
        g.rect(8, 15, 3, 5, hi);
        g.rect(21, 15, 3, 5, hi);
      } else {
        g.rect(11, 14, 2, 10, hi);
        g.rect(19, 14, 2, 10, hi);
      }
      break;
    }

    case 'eq_boots_trail':
    case 'eq_boots_combat': {
      const col = key === 'eq_boots_trail' ? '#7a5436' : '#2f3438';
      const hi = key === 'eq_boots_trail' ? '#a1724c' : '#4f565c';
      g.rect(9, 8, 8, 13, col);
      g.rect(9, 18, 15, 6, col);
      g.rect(8, 22, 17, 3, '#1e2124');
      g.rect(11, 10, 3, 8, hi);
      break;
    }

    case 'eq_undersuit_hazmat':
    case 'eq_undersuit_lead':
    case 'eq_undersuit_thermal':
    case 'eq_undersuit_biomesh':
    case 'eq_undersuit_kevlar':
    case 'eq_undersuit_neoprene':
    case 'eq_undersuit_fleece':
    case 'eq_undersuit_nomex':
    case 'eq_undersuit_hemp':
    case 'eq_undersuit_scrub': {
      const colors: Record<string, [string, string, string]> = {
        eq_undersuit_hazmat: ['#c8a23e', '#2c3036', '#6cb0cf'],
        eq_undersuit_lead: ['#7d6e42', '#3b3e42', '#8da4b8'],
        eq_undersuit_thermal: ['#b9aa96', '#847664', '#ded5c8'],
        eq_undersuit_biomesh: ['#355c5a', '#1f3636', '#6eb3a6'],
        eq_undersuit_kevlar: ['#4b5057', '#2b2f35', '#959fa8'],
        eq_undersuit_neoprene: ['#263842', '#18242b', '#3fa3a8'],
        eq_undersuit_fleece: ['#5a634c', '#3f4535', '#9aa389'],
        eq_undersuit_nomex: ['#545f50', '#2f362c', '#d49448'],
        eq_undersuit_hemp: ['#8d8462', '#635c43', '#bdb186'],
        eq_undersuit_scrub: ['#68989c', '#3f5f63', '#e0e6e7'],
      };
      const [base, acc, det] = colors[key] ?? ['#889098', '#33383e', '#c8d0d8'];
      // Full-body base-layer silhouette
      g.rect(12, 5, 8, 3, acc);
      g.rect(9, 8, 14, 10, base);
      g.rect(6, 9, 3, 9, base);
      g.rect(23, 9, 3, 9, base);
      g.rect(10, 18, 5, 9, base);
      g.rect(17, 18, 5, 9, base);
      g.rect(15, 8, 2, 11, acc); // zip seam
      g.rect(11, 10, 3, 3, det); // chest badge/seal
      g.rect(9, 17, 14, 2, acc); // waist seal
      break;
    }

    case 'trinket_compass': {
      g.circle(16, 17, 8, '#c89b44');
      g.circle(16, 17, 6, '#e8e0cf');
      g.rect(14, 6, 4, 3, '#c89b44');
      g.line(16, 17, 19, 12, '#cc4438', 1);
      g.line(16, 17, 13, 21, '#2f3a45', 1);
      break;
    }
    case 'trinket_elk': {
      g.line(16, 22, 16, 11, '#cfc3ad', 2);
      g.line(16, 15, 9, 8, '#d9cfba', 2);
      g.line(16, 15, 23, 8, '#d9cfba', 2);
      g.line(11, 10, 12, 6, '#cfc3ad', 1);
      g.line(21, 10, 20, 6, '#cfc3ad', 1);
      g.rect(14, 21, 4, 3, '#6b533b');
      break;
    }
    case 'trinket_pouch': {
      g.rect(9, 11, 14, 13, '#73654e');
      g.rect(9, 10, 14, 5, '#8f7d61');
      g.rect(14, 15, 4, 3, '#d4b464');
      g.rect(11, 8, 10, 2, '#b2b8c0');
      break;
    }
    case 'trinket_locket': {
      g.line(16, 6, 11, 13, '#b8bec4', 1);
      g.line(16, 6, 21, 13, '#b8bec4', 1);
      g.circle(16, 18, 7, '#5c6670');
      g.circle(16, 18, 4, '#92c96b');
      g.rect(15, 16, 2, 4, '#d9f2be');
      break;
    }
    case 'trinket_rabbit': {
      g.rect(12, 7, 8, 3, '#c8a23e');
      g.rect(12, 10, 8, 12, '#ccbda5');
      g.rect(14, 21, 4, 4, '#e6dcc8');
      g.rect(11, 14, 2, 5, '#a8967c');
      break;
    }
    case 'trinket_whistle': {
      g.line(10, 22, 22, 10, '#dcd3bf', 4);
      g.rect(19, 8, 4, 4, '#4f6343');
      g.rect(12, 18, 3, 2, '#7d694f');
      break;
    }
    case 'trinket_copper': {
      g.circle(16, 16, 8, '#b87346');
      g.circle(16, 16, 5, '#2b2420');
      g.rect(14, 8, 4, 3, '#6eb3a6');
      break;
    }
    case 'trinket_dogtag': {
      g.line(16, 6, 16, 10, '#c8d0d6', 1);
      g.rect(10, 10, 12, 15, '#9ba6b0');
      g.rect(12, 12, 8, 2, '#b83c3c');
      g.rect(12, 16, 8, 1, '#58626b');
      g.rect(12, 19, 6, 1, '#58626b');
      break;
    }
    case 'trinket_striker': {
      g.rect(9, 10, 4, 14, '#3c4045');
      g.rect(17, 10, 6, 12, '#b08e3e');
      g.rect(13, 8, 6, 3, '#8f969c');
      g.rect(14, 19, 3, 4, '#f09438');
      break;
    }
    case 'trinket_loupe': {
      g.circle(16, 16, 7, '#c4a152');
      g.circle(16, 16, 4, '#92d2f0');
      g.rect(21, 14, 5, 4, '#333b42');
      break;
    }

    case 'food_raw_venison': {
      g.rect(6, 11, 20, 11, '#9c2d2d');
      g.rect(8, 12, 16, 8, '#bd4848');
      g.rect(6, 11, 20, 2, '#e6dcd0');
      g.rect(11, 15, 4, 2, '#ebd8d8');
      g.rect(18, 17, 4, 2, '#e6dcd0');
      break;
    }
    case 'food_raw_poultry': {
      g.rect(10, 10, 12, 10, '#e39e8c');
      g.rect(12, 12, 8, 6, '#f0baa8');
      g.rect(15, 20, 3, 6, '#e8e0d0');
      g.rect(13, 25, 7, 2, '#e8e0d0');
      break;
    }
    case 'food_burnt_meat': {
      g.rect(6, 11, 20, 11, '#26201c');
      g.rect(8, 12, 16, 8, '#3d342f');
      g.rect(9, 14, 14, 2, '#14110f');
      break;
    }
    case 'food_murky_water': {
      g.rect(13, 5, 6, 4, '#8d969c');
      g.rect(11, 9, 10, 18, '#546945');
      g.rect(13, 12, 6, 12, '#6d8259');
      g.rect(12, 15, 8, 4, '#c7bc9e');
      break;
    }
    case 'food_apple_red': {
      g.line(15, 8, 17, 4, '#5e3c24', 1); // stem
      g.rect(17, 5, 5, 3, '#4c8f38'); // crisp leaf
      g.px(18, 5, '#76bf52');
      g.circle(13, 16, 6, '#b82924'); // left lobe
      g.circle(19, 16, 6, '#9e211d'); // right lobe
      g.rect(11, 12, 10, 9, '#c9332d'); // body fill
      g.rect(14, 9, 4, 2, '#7d1b18'); // crown dimple
      g.rect(10, 12, 2, 4, '#f07167'); // glossy specular
      g.px(11, 11, '#ffd0cc');
      g.rect(13, 21, 6, 2, '#851c18'); // base shading
      break;
    }
    case 'food_apple_green': {
      g.line(16, 8, 15, 4, '#593b22', 1); // stem
      g.rect(17, 6, 5, 2, '#3d7d2f'); // leaf
      g.px(20, 5, '#59a644');
      g.circle(13, 16, 6, '#6ca83b'); // bright green left lobe
      g.circle(19, 16, 6, '#588f2d'); // right lobe
      g.rect(11, 12, 10, 9, '#7ebd44');
      g.rect(14, 9, 4, 2, '#4a7a26'); // dimple
      g.rect(10, 12, 2, 4, '#b8e87d'); // shine
      g.px(11, 11, '#e6fcc5');
      g.px(18, 18, '#a4d968'); // subtle speckle
      g.px(15, 19, '#9fd463');
      g.rect(13, 21, 6, 2, '#447022');
      break;
    }
    case 'food_apple_gold': {
      g.line(16, 8, 18, 4, '#664324', 1); // stem
      g.rect(12, 5, 5, 3, '#579438'); // left leaf
      g.px(13, 5, '#89c95d');
      g.circle(13, 16, 6, '#d9a429'); // golden left lobe
      g.circle(19, 16, 6, '#bd861c'); // right lobe
      g.rect(11, 12, 10, 9, '#ebb938');
      g.rect(17, 13, 4, 4, '#de7c31'); // warm honey blush
      g.rect(14, 9, 4, 2, '#9c6e14'); // dimple
      g.rect(10, 12, 2, 4, '#ffe585'); // golden glint
      g.px(11, 11, '#fff6cc');
      g.rect(13, 21, 6, 2, '#8c6112');
      break;
    }
    case 'food_apple_spoiled': {
      // Stink wisps rising above bruised rotting apple
      g.px(10, 4, '#8c9c59');
      g.px(11, 6, '#6e7a44');
      g.px(21, 3, '#8c9c59');
      g.px(20, 5, '#6e7a44');
      g.line(16, 9, 18, 6, '#3d2c1e', 1); // wilted crooked stem
      g.circle(13, 17, 6, '#4f3a29'); // sunken dark brown body
      g.circle(19, 18, 5, '#3d2c1e');
      g.rect(11, 13, 10, 9, '#594230');
      g.rect(12, 15, 4, 4, '#2b1e14'); // deep rot bruise
      g.rect(17, 17, 3, 3, '#6e6a3d'); // moldy olive patch
      g.px(14, 14, '#7d6045');
      g.rect(12, 22, 8, 2, '#2e2117'); // flattened mushy base
      break;
    }
    case 'food_raw_elk': {
      g.rect(5, 10, 22, 12, '#6e1e20'); // thick deep-ruby haunch
      g.rect(7, 11, 18, 9, '#91292c');
      g.rect(5, 10, 22, 2, '#ebd9cf'); // heavy fat cap
      g.rect(9, 14, 6, 2, '#cfa8a0'); // marbling
      g.rect(17, 16, 5, 2, '#cfa8a0');
      g.circle(22, 14, 2, '#ede6d8'); // round marrow bone
      g.px(22, 14, '#8f4c46');
      break;
    }
    case 'food_raw_rabbit': {
      g.rect(9, 12, 14, 9, '#d6897e'); // pale pink small loin
      g.rect(11, 13, 10, 6, '#e8ada2');
      g.rect(10, 12, 12, 1, '#f5e1db');
      g.line(12, 14, 12, 19, '#f0e8dc', 1); // tiny ribs
      g.line(15, 14, 15, 19, '#f0e8dc', 1);
      g.line(18, 14, 18, 19, '#f0e8dc', 1);
      g.rect(7, 15, 3, 3, '#e8e0d0'); // leg stub bone
      g.rect(22, 15, 3, 3, '#e8e0d0');
      break;
    }
    case 'food_raw_boar': {
      g.rect(6, 10, 20, 13, '#8f3932'); // fatty shoulder slab
      g.rect(8, 11, 16, 10, '#ad4c42');
      g.rect(6, 12, 20, 2, '#e8d7c5'); // layered pork fat stripes
      g.rect(8, 17, 16, 2, '#e3ceb8');
      g.rect(6, 21, 20, 2, '#bd9c7e'); // rind edge
      break;
    }
    case 'food_raw_fish': {
      g.line(4, 17, 25, 15, '#7e9ba3', 5); // silver trout body
      g.rect(8, 13, 14, 5, '#e8a290'); // exposed pink fillet flesh
      g.rect(10, 14, 10, 2, '#f5c4b5');
      g.line(11, 13, 13, 17, '#c77a69', 1); // muscle bands
      g.line(15, 13, 17, 17, '#c77a69', 1);
      g.line(23, 15, 28, 11, '#66828a', 2); // tail fin upper
      g.line(23, 16, 28, 20, '#66828a', 2); // tail fin lower
      g.px(7, 15, '#1d2226'); // eye
      break;
    }
    case 'food_jerky': {
      // Three wavy dark smoked jerky strips
      g.rect(7, 8, 4, 16, '#592c1c');
      g.rect(8, 10, 2, 12, '#80412b');
      g.rect(14, 7, 4, 18, '#663422');
      g.rect(15, 9, 2, 14, '#914f36');
      g.rect(21, 9, 4, 15, '#522819');
      g.rect(22, 11, 2, 11, '#783c26');
      g.rect(7, 11, 18, 2, '#c4b082'); // binding twine
      break;
    }
    case 'food_salted_meat': {
      g.rect(7, 11, 18, 11, '#734036'); // cured slab
      g.rect(9, 12, 14, 8, '#8f5547');
      // Bright crystalline salt crust flecks
      g.rect(8, 12, 2, 2, '#f0ede6');
      g.rect(13, 13, 2, 2, '#ffffff');
      g.rect(19, 12, 2, 2, '#e6e2d8');
      g.rect(11, 17, 2, 2, '#ffffff');
      g.rect(16, 18, 3, 2, '#f0ede6');
      g.rect(21, 16, 2, 2, '#e6e2d8');
      break;
    }
    case 'food_bone_broth': {
      // Steam wisps
      g.line(12, 5, 13, 9, '#d9d3c5', 1);
      g.line(18, 4, 17, 9, '#d9d3c5', 1);
      g.rect(8, 11, 15, 13, '#785a43'); // clay mug
      g.rect(10, 13, 11, 9, '#8f6d52');
      g.rect(23, 13, 3, 6, '#634935'); // mug handle
      g.rect(22, 14, 2, 4, '#241a13');
      g.rect(9, 11, 13, 3, '#c9933c'); // warm golden broth surface
      g.rect(11, 11, 5, 1, '#f0cc6e'); // fat ring highlight
      break;
    }
    case 'food_stew': {
      // Steam wisps
      g.line(11, 4, 12, 8, '#e0dcd0', 1);
      g.line(16, 3, 16, 8, '#e0dcd0', 1);
      g.line(21, 5, 20, 8, '#e0dcd0', 1);
      g.rect(6, 11, 20, 6, '#59331d'); // hearty broth brim
      g.rect(8, 12, 3, 2, '#cf6c2e'); // carrot chunk
      g.rect(13, 11, 4, 2, '#8c5234'); // meat chunk
      g.rect(19, 12, 3, 2, '#b8a06e'); // root potato
      g.px(11, 14, '#5e9644'); // herb fleck
      g.px(17, 13, '#5e9644');
      g.rect(5, 14, 22, 3, '#3b4248'); // cast iron bowl rim
      g.rect(7, 17, 18, 6, '#2b3036');
      g.rect(10, 23, 12, 2, '#1f2326');
      break;
    }
    case 'food_dried_berries': {
      g.rect(9, 9, 14, 4, '#8c7250'); // open leather pouch neck
      g.rect(7, 13, 18, 12, '#73573b'); // pouch body
      g.rect(9, 15, 14, 8, '#876747');
      g.rect(11, 11, 10, 2, '#4a2b42'); // dark dried berries spilling out
      g.px(12, 9, '#6e385c');
      g.px(16, 10, '#592949');
      g.px(19, 9, '#c7a471'); // dried root slice
      g.px(14, 12, '#d4b383');
      g.rect(10, 14, 12, 1, '#c9b183'); // drawstring
      break;
    }
    case 'food_boiled_water': {
      g.rect(13, 5, 6, 3, '#b89460'); // cork cap
      g.rect(12, 8, 8, 3, '#a8ced9'); // glass neck
      g.rect(9, 11, 14, 15, '#76b6d9'); // clear sky-blue purified water
      g.rect(11, 13, 4, 11, '#b8e3fa'); // bright sparkle highlight
      g.rect(9, 11, 14, 2, '#d9f2ff'); // crisp top meniscus
      g.rect(9, 24, 14, 2, '#4c88ab'); // bottle base
      break;
    }
    case 'food_filtered_water': {
      g.rect(13, 5, 6, 3, '#4f5a5c'); // cap
      g.rect(12, 8, 8, 3, '#97bfb9'); // glass neck
      g.rect(9, 11, 14, 15, '#59968e'); // cool sea-teal filtered water
      g.rect(11, 13, 4, 10, '#9bd4cc'); // highlight
      g.rect(9, 17, 14, 4, '#2d3336'); // charcoal-filter band label
      g.rect(11, 18, 10, 2, '#b0c9c5');
      break;
    }
    case 'food_flatbread': {
      g.circle(16, 16, 9, '#b88f54'); // round hearth cake
      g.circle(16, 16, 7, '#cfa667');
      g.line(11, 16, 21, 16, '#7a5429', 1); // scored cross
      g.line(16, 11, 16, 21, '#7a5429', 1);
      g.px(12, 12, '#5c3c1b'); // toasted blister marks
      g.px(19, 13, '#5c3c1b');
      g.px(13, 20, '#5c3c1b');
      g.px(20, 19, '#5c3c1b');
      break;
    }
    case 'food_canned_goods': {
      g.rect(9, 6, 14, 20, '#8d969c'); // tall tin can
      g.rect(10, 6, 12, 3, '#cfd8e2'); // lid rim
      g.rect(9, 10, 14, 12, '#a34636'); // crimson pantry label
      g.rect(11, 12, 10, 4, '#f0e2c6'); // cream band
      g.rect(12, 18, 8, 2, '#d4a259'); // stripe
      g.rect(9, 24, 14, 2, '#626a70');
      break;
    }
    case 'food_ration_brick': {
      g.rect(5, 9, 22, 14, '#8f7d52'); // vacuum-packed foil block
      g.rect(7, 11, 18, 10, '#a89464');
      g.rect(5, 9, 2, 14, '#594e34'); // left crimp seam
      g.rect(25, 9, 2, 14, '#594e34'); // right crimp seam
      g.rect(8, 14, 16, 4, '#3d4536'); // olive spec stripe
      g.rect(10, 15, 12, 2, '#e3d8b8');
      break;
    }
    case 'food_empty_can': {
      g.rect(9, 10, 14, 15, '#7e878f'); // corrugated steel can
      g.rect(11, 12, 10, 11, '#98a1a8');
      g.rect(9, 9, 14, 3, '#33383d'); // hollow dark interior opening
      g.rect(10, 5, 10, 4, '#bcc6cf'); // bent-back jagged lid
      g.rect(9, 15, 14, 1, '#5a6269');
      g.rect(9, 19, 14, 1, '#5a6269');
      break;
    }
    case 'food_empty_bottle': {
      g.rect(13, 5, 6, 3, '#7b9da8'); // open glass mouth
      g.rect(12, 8, 8, 4, '#92b6c2'); // glass neck
      g.rect(9, 12, 14, 14, '#7d9fa8'); // clear hollow bottle
      g.rect(11, 14, 10, 10, '#9bc2cc');
      g.rect(11, 13, 3, 10, '#dceef2'); // crisp glass reflection
      break;
    }
    case 'tool_campfire_kit': {
      // Crossed logs at base
      g.line(6, 25, 25, 22, '#6b4423', 3);
      g.line(7, 21, 25, 26, '#54351b', 3);
      // Warm roaring campfire flames
      g.rect(12, 17, 8, 6, '#e06324');
      g.rect(14, 14, 4, 8, '#f5a631');
      g.px(15, 16, '#fff099');
      // Steel tripod legs & hanging enamel pot
      g.line(16, 4, 6, 24, '#3a4147', 1);
      g.line(16, 4, 26, 24, '#3a4147', 1);
      g.line(16, 4, 16, 9, '#5e6770', 1);
      g.rect(11, 9, 10, 6, '#2d4b61'); // enamel pot
      g.rect(10, 9, 12, 2, '#c4cfd6'); // rim
      break;
    }
    case 'cw_cooking_pot': {
      g.rect(6, 11, 20, 14, '#2d4b61');
      g.rect(8, 13, 16, 10, '#3e6480');
      g.rect(5, 10, 22, 3, '#c4cfd6');
      g.rect(2, 14, 4, 3, '#7d8a94');
      g.rect(26, 14, 4, 3, '#7d8a94');
      break;
    }
    case 'cw_frying_pan': {
      g.circle(12, 17, 7, '#222426');
      g.circle(12, 17, 5, '#3b3e42');
      g.rect(18, 15, 11, 3, '#222426');
      g.rect(27, 15, 2, 2, '#5c6066');
      break;
    }
    case 'cw_tin_can_pot': {
      g.rect(10, 12, 12, 14, '#8f989e');
      g.rect(12, 14, 8, 10, '#aeb6bc');
      g.line(10, 12, 16, 5, '#333638', 1);
      g.line(22, 12, 16, 5, '#333638', 1);
      break;
    }
    case 'cw_canteen': {
      g.rect(13, 5, 6, 4, '#8e969c');
      g.circle(16, 18, 8, '#4e634b');
      g.circle(16, 18, 6, '#627a5e');
      g.rect(10, 19, 12, 3, '#3b4a39');
      break;
    }
    case 'att_optic': {
      g.rect(4, 12, 24, 8, '#2d3238');
      g.rect(22, 10, 5, 12, '#3c424a');
      g.rect(5, 11, 4, 10, '#3c424a');
      g.rect(14, 8, 4, 4, '#8a949e');
      g.rect(26, 12, 2, 8, '#4aa8d6');
      g.rect(9, 20, 14, 3, '#1f2326');
      break;
    }
    case 'att_muzzle': {
      g.rect(5, 12, 22, 8, '#30353b');
      g.rect(7, 13, 18, 3, '#525a63');
      g.rect(10, 12, 2, 8, '#22262a');
      g.rect(16, 12, 2, 8, '#22262a');
      g.rect(22, 12, 2, 8, '#22262a');
      break;
    }
    case 'att_underbarrel': {
      g.rect(10, 8, 12, 4, '#434a52');
      g.rect(13, 12, 6, 13, '#2b2f33');
      g.rect(14, 14, 4, 9, '#3d4248');
      break;
    }
    case 'att_rail': {
      g.rect(6, 12, 18, 9, '#2b3033');
      g.rect(22, 14, 4, 5, '#c9d4dc');
      g.rect(26, 15, 3, 3, '#ff3b30');
      break;
    }
    case 'att_mag': {
      g.rect(10, 6, 10, 16, '#393e44');
      g.rect(12, 18, 10, 8, '#292d32');
      g.rect(12, 8, 6, 3, '#c9a354');
      break;
    }
    case 'att_stock': {
      g.rect(5, 10, 22, 12, '#626d4f');
      g.rect(8, 13, 6, 4, '#454a36');
      g.rect(17, 16, 7, 4, '#454a36');
      break;
    }
    case 'med_charcoal': {
      g.rect(10, 8, 12, 17, '#34383d');
      g.rect(11, 5, 10, 4, '#e6e0d4');
      g.rect(12, 13, 8, 7, '#d9d3c7');
      g.rect(14, 15, 4, 3, '#222426');
      break;
    }
    case 'med_antibiotics': {
      g.rect(10, 8, 12, 17, '#cf7629');
      g.rect(11, 5, 10, 4, '#f0ebe1');
      g.rect(12, 13, 8, 8, '#f0ebe1');
      g.rect(15, 14, 2, 6, '#3070b8');
      break;
    }
    case 'med_antiseptic': {
      g.rect(11, 6, 10, 5, '#c4cfd6');
      g.rect(9, 11, 14, 15, '#2b6cb0');
      g.rect(12, 15, 8, 7, '#e6f2ff');
      break;
    }
    case 'med_electrolytes': {
      g.rect(9, 9, 14, 16, '#4fa8d6');
      g.rect(11, 12, 10, 9, '#d6f0ff');
      g.rect(15, 13, 2, 7, '#e39e2b');
      break;
    }
    case 'med_herbal_tea': {
      g.rect(9, 13, 12, 11, '#7a5a3a');
      g.rect(10, 12, 10, 3, '#588a45');
      g.rect(21, 15, 4, 6, '#7a5a3a');
      g.rect(12, 6, 1, 5, '#d6dde0');
      g.rect(16, 5, 1, 6, '#d6dde0');
      break;
    }
    case 'med_suture_kit': {
      g.rect(6, 9, 20, 14, '#2f5c43');
      g.rect(11, 12, 10, 8, '#e8e2d8');
      g.line(12, 16, 20, 16, '#9c2d2d', 1);
      break;
    }
    case 'med_stim_injector': {
      g.rect(13, 5, 6, 20, '#d9534f');
      g.rect(14, 8, 4, 10, '#f5d76e');
      g.rect(15, 25, 2, 4, '#cfd6db');
      break;
    }
    case 'throw_dynamite': {
      // Three bound red TNT sticks with brass collar, black straps, braided fuse & bright spark
      g.rect(8, 12, 5, 16, '#9c241b');
      g.rect(13, 11, 6, 17, '#c63226');
      g.rect(19, 12, 5, 16, '#a8271e');
      g.rect(9, 12, 1, 14, '#e0584b');
      g.rect(14, 11, 2, 15, '#e65e51');
      g.rect(7, 15, 18, 2, '#1f1d1b');
      g.rect(7, 23, 18, 2, '#1f1d1b');
      g.rect(12, 18, 8, 4, '#eadbbf');
      g.rect(14, 9, 4, 2, '#c29b48');
      g.line(16, 9, 20, 5, '#b89f72', 1);
      g.rect(20, 3, 3, 3, '#ffae33');
      g.rect(21, 4, 1, 1, '#fff6b8');
      break;
    }
    case 'throw_frag_grenade': {
      // M67 olive-drab segmented body, yellow hazard band, spoon & pull ring
      g.circle(16, 18, 8, '#3f4c34');
      g.circle(16, 18, 6, '#506041');
      g.rect(9, 17, 14, 2, '#e2b93b');
      g.rect(12, 13, 8, 1, '#2d3725');
      g.rect(12, 21, 8, 1, '#2d3725');
      g.rect(15, 12, 1, 12, '#2d3725');
      g.rect(13, 7, 6, 4, '#9a8c58');
      g.rect(12, 6, 8, 2, '#4a4e4a');
      g.line(19, 8, 22, 15, '#353835', 2);
      g.circle(10, 8, 3, '#c8ccd0');
      g.circle(10, 8, 1, '#1a1a1a');
      break;
    }
    case 'mat_bone': {
      g.line(8, 22, 23, 9, '#dbd2be', 3);
      g.circle(8, 22, 3, '#e8e0cf');
      g.circle(23, 9, 3, '#e8e0cf');
      break;
    }
    case 'mat_fat': {
      g.circle(16, 17, 7, '#e0cfa0');
      g.circle(14, 15, 3, '#f2e8c9');
      break;
    }
    case 'mat_copper': {
      g.rect(7, 13, 18, 10, '#b8683a');
      g.rect(9, 11, 14, 6, '#d68552');
      break;
    }
    case 'mat_uranium': {
      g.rect(9, 11, 14, 12, '#3d5938');
      g.rect(11, 13, 10, 8, '#6dff57');
      g.rect(14, 15, 4, 4, '#d9ffcf');
      break;
    }
    case 'mat_sticks': {
      g.line(7, 23, 24, 9, '#7a5634', 3);
      g.line(10, 25, 25, 14, '#5e4126', 2);
      break;
    }
    case 'mat_sulfur': {
      g.circle(16, 17, 7, '#c7b83c');
      g.circle(14, 14, 4, '#ede058');
      break;
    }

    case 'quest_case': {
      g.rect(12, 6, 8, 3, '#525b63'); // carry handle
      g.rect(6, 9, 20, 16, '#c76432'); // field hard case
      g.rect(8, 11, 16, 12, '#db7a44');
      g.rect(14, 13, 4, 8, '#f5efe6'); // medical cross
      g.rect(12, 15, 8, 4, '#f5efe6');
      break;
    }

    default: {
      g.rect(8, 8, 16, 16, '#7b684f');
      g.rect(10, 10, 12, 12, '#998262');
      g.line(8, 8, 23, 23, '#594a36', 1);
      break;
    }
  }

  g.applyOutline('#111418');
  return g;
}

function resolveWeaponIconKey(wc: string): ItemIconKey {
  if (
    wc === 'wpn_ranch_3006_bolt' ||
    wc === 'wpn_300blk_suppressed' ||
    wc === 'wpn_12ga_pump' ||
    wc === 'wpn_3030_lever' ||
    wc === 'wpn_357_revolver' ||
    wc === 'wpn_ar15_556' ||
    wc === 'wpn_9mm_pistol' ||
    wc === 'wpn_mp5_smg' ||
    wc === 'wpn_dbl_12ga' ||
    wc === 'wpn_22lr_trail' ||
    wc === 'wpn_trench_1897' ||
    wc === 'wpn_akm_762' ||
    wc === 'wpn_hunting_bow' ||
    wc === 'wpn_slingshot'
  ) {
    return wc;
  }
  const lower = wc.toLowerCase();
  if (lower.includes('slingshot')) return 'wpn_slingshot';
  if (lower.includes('crossbow') || lower.includes('bow')) return 'wpn_hunting_bow';
  if (lower.includes('sxs') || lower.includes('coach')) return 'wpn_dbl_12ga';
  if (lower.includes('riot') || lower.includes('trench')) return 'wpn_trench_1897';
  if (lower.includes('12ga') || lower.includes('20ga') || lower.includes('870') || lower.includes('saiga') || lower.includes('benelli') || lower.includes('ksg')) return 'wpn_12ga_pump';
  if (lower.includes('lever') || lower.includes('1873') || lower.includes('45_70')) return 'wpn_3030_lever';
  if (lower.includes('pipe_shotgun')) return 'wpn_12ga_pump';
  if (lower.includes('pipe_smg')) return 'wpn_mp5_smg';
  if (lower.includes('pipe_auto')) return 'wpn_ar15_556';
  if (lower.includes('pipe_rifle') || lower.includes('musket')) return 'wpn_ranch_3006_bolt';
  if (lower.includes('revolver') || lower.includes('wheelgun') || lower.includes('trailhawk') || lower.includes('617')) return 'wpn_357_revolver';
  if (lower.includes('p90') || lower.includes('vector') || lower.includes('ump') || lower.includes('mp5') || lower.includes('uzi') || lower.includes('mac10')) return 'wpn_mp5_smg';
  if (lower.includes('p17') || lower.includes('p22') || lower.includes('sidearm') || lower.includes('pistol') || lower.includes('glock') || lower.includes('p226') || lower.includes('m17') || lower.includes('1911') || lower.includes('deagle') || lower.includes('9mm')) return 'wpn_9mm_pistol';
  if (lower.includes('22_lr') || lower.includes('22lr')) return 'wpn_22lr_trail';
  if (lower.includes('akm') || lower.includes('galil') || lower.includes('sks') || lower.includes('svd')) return 'wpn_akm_762';
  if (lower.includes('scar') || lower.includes('aug') || lower.includes('famas') || lower.includes('mk14') || lower.includes('223') || lower.includes('556') || lower.includes('dmr') || lower.includes('m14') || lower.includes('mini') || lower.includes('m110') || lower.includes('m1a')) return 'wpn_ar15_556';
  return 'wpn_ranch_3006_bolt';
}

export function resolveItemIconKey(target: ItemIconTarget | string): ItemIconKey {
  if (typeof target === 'string') {
    if (target.startsWith('opt_')) return 'att_optic';
    if (target.startsWith('muz_')) return 'att_muzzle';
    if (target.startsWith('und_')) return 'att_underbarrel';
    if (target.startsWith('rail_')) return 'att_rail';
    if (target.startsWith('mag_')) return 'att_mag';
    if (target.startsWith('stk_')) return 'att_stock';
    if (target.startsWith('wpn_')) return resolveWeaponIconKey(target);
    return target as ItemIconKey;
  }

  if (target.kind === 'empty_hand' || target.meleeId === 'empty_hand' || target.id === 'slot_empty_hand') {
    return 'empty_hand';
  }

  if (target.equipKind === 'deploy_bedroll' || target.code === 'deploy_bedroll') {
    return 'eq_bedroll';
  }

  if (target.cookwareId) {
    return `cw_${target.cookwareId}` as ItemIconKey;
  }

  if (target.attachmentId) {
    if (target.attachmentId.startsWith('opt_')) return 'att_optic';
    if (target.attachmentId.startsWith('muz_')) return 'att_muzzle';
    if (target.attachmentId.startsWith('und_')) return 'att_underbarrel';
    if (target.attachmentId.startsWith('rail_')) return 'att_rail';
    if (target.attachmentId.startsWith('mag_')) return 'att_mag';
    if (target.attachmentId.startsWith('stk_')) return 'att_stock';
  }

  const gid = target.gearId ?? (target.code?.startsWith('gear_') ? target.code.slice(5) : undefined);
  if (gid) {
    const gMap: Record<string, ItemIconKey> = {
      torn_flight_shirt: 'eq_armor_flannel',
      red_flannel: 'eq_armor_flannel',
      forest_flannel: 'eq_armor_flannel',
      hemp_tunic: 'eq_armor_flannel',
      leather_duster: 'eq_armor_duster',
      vault_hazmat: 'eq_armor_hazmat',
      sheriff_kevlar: 'eq_armor_kevlar',
      guard_plate: 'eq_armor_plate',
      wool_beanie: 'eq_head_beanie',
      hard_hat: 'eq_head_hardhat',
      ballistic_helmet: 'eq_head_helmet',
      bandana_mask: 'eq_face_bandana',
      respirator_mask: 'eq_face_respirator',
      nvg_goggles: 'eq_face_nvg',
      worn_jeans: 'eq_pants_jeans',
      cargo_pants: 'eq_pants_cargo',
      trail_boots: 'eq_boots_trail',
      combat_boots: 'eq_boots_combat',
      daypack: 'eq_pack_day',
      hemp_rucksack: 'eq_pack_hemp',
      tactical_pack: 'eq_pack_tactical',
      alpine_pack: 'eq_pack_alpine',
      field_wristwatch: 'eq_watch',
      hazmat_undersuit: 'eq_undersuit_hazmat',
      hazmat_undersuit_lead: 'eq_undersuit_lead',
      thermal_longjohns: 'eq_undersuit_thermal',
      biomesh_liner: 'eq_undersuit_biomesh',
      kevlar_weave_liner: 'eq_undersuit_kevlar',
      neoprene_dive_skin: 'eq_undersuit_neoprene',
      fleece_base_layer: 'eq_undersuit_fleece',
      nomex_flight_liner: 'eq_undersuit_nomex',
      hemp_base_garment: 'eq_undersuit_hemp',
      rad_scrub_suit: 'eq_undersuit_scrub',
      brass_compass: 'trinket_compass',
      elk_talisman: 'trinket_elk',
      miners_charm: 'trinket_pouch',
      lead_locket: 'trinket_locket',
      rabbit_foot_charm: 'trinket_rabbit',
      bone_whistle: 'trinket_whistle',
      copper_ground_strap: 'trinket_copper',
      triage_dog_tag: 'trinket_dogtag',
      flint_striker_fob: 'trinket_striker',
      watchmakers_loupe: 'trinket_loupe',
    };
    if (gMap[gid]) return gMap[gid];
  }

  const mId = target.meleeId;
  if (
    mId === 'crowbar' ||
    mId === 'hatchet' ||
    mId === 'fire_axe' ||
    mId === 'spiked_bat' ||
    mId === 'machete' ||
    mId === 'pickaxe' ||
    mId === 'shovel' ||
    mId === 'handsaw' ||
    mId === 'stone_knife' ||
    mId === 'stone_hatchet' ||
    mId === 'stone_pickaxe' ||
    mId === 'wooden_spear'
  ) {
    return mId;
  }

  const wc = target.weaponCode ?? (target.code?.startsWith('wpn_') ? target.code : undefined);
  if (wc) {
    return resolveWeaponIconKey(wc);
  }

  if (target.ammoKey) {
    return `ammo_${target.ammoKey}` as ItemIconKey;
  }

  if (target.effectKind) {
    if (target.foodDoneness === 'burnt' && (target.effectKind === 'cooked_meat' || target.effectKind === 'raw_venison' || target.effectKind === 'raw_poultry')) {
      return 'food_burnt_meat';
    }
    const map: Record<string, ItemIconKey> = {
      bandage: 'med_bandage',
      splint: 'med_splint',
      ki_tablet: 'med_ki_tablet',
      painkillers: 'med_painkillers',
      cbd_oil: 'med_cbd_oil',
      rolled_joint: 'med_rolled_joint',
      charcoal: 'med_charcoal',
      antibiotics: 'med_antibiotics',
      antiseptic: 'med_antiseptic',
      electrolytes: 'med_electrolytes',
      herbal_tea: 'med_herbal_tea',
      suture_kit: 'med_suture_kit',
      stim_injector: 'med_stim_injector',
      dynamite: 'throw_dynamite',
      frag_grenade: 'throw_frag_grenade',
      psilocybin_mushroom: 'food_psilocybin',
      lions_mane_mushroom: 'food_lions_mane',
      reishi_mushroom: 'food_reishi',
      amanita_mushroom: 'food_amanita',
      ration: 'food_ration',
      huckleberries: 'food_huckleberries',
      cooked_meat: 'food_cooked_meat',
      roast_elk_steak: 'food_roast_elk_steak',
      bear_medallion: 'food_bear_medallion',
      smoked_rabbit: 'food_smoked_rabbit',
      venison_stew: 'food_venison_stew',
      raw_venison: 'food_raw_venison',
      raw_poultry: 'food_raw_poultry',
      murky_water: 'food_murky_water',
      water_bottle: 'food_water_bottle',
      apple_red: 'food_apple_red',
      apple_green: 'food_apple_green',
      apple_gold: 'food_apple_gold',
      apple_spoiled: 'food_apple_spoiled',
      empty_can: 'food_empty_can',
      empty_bottle: 'food_empty_bottle',
    };
    return map[target.effectKind] ?? 'med_bandage';
  }

  if (target.equipKind === 'watch') return 'eq_watch';
  if (target.equipKind === 'backpack') {
    if (target.equipValue === 'hemp_rucksack') return 'eq_pack_hemp';
    if (target.equipValue === 'tactical_pack') return 'eq_pack_tactical';
    if (target.equipValue === 'alpine_pack') return 'eq_pack_alpine';
    return 'eq_pack_day';
  }
  if (target.equipKind === 'armor') {
    if (target.equipValue === 'leather_duster') return 'eq_armor_duster';
    if (target.equipValue === 'kevlar_vest') return 'eq_armor_kevlar';
    if (target.equipValue === 'plate_carrier') return 'eq_armor_plate';
    if (target.equipValue === 'hazmat_suit') return 'eq_armor_hazmat';
    return 'eq_armor_flannel';
  }
  if (target.equipKind === 'light') {
    if (target.equipValue === 'hand_torch') return 'eq_light_torch';
    if (target.equipValue === 'glowstick_green') return 'eq_light_glow_green';
    if (target.equipValue === 'glowstick_amber') return 'eq_light_glow_amber';
    return 'eq_light_flashlight';
  }

  if (target.resourceKey) {
    const rMap: Record<string, ItemIconKey> = {
      wood: 'mat_wood',
      lumber: 'mat_lumber',
      stone: 'mat_stone',
      iron: 'mat_iron',
      coal: 'mat_coal',
      lead: 'mat_lead',
      brass: 'mat_brass',
      cloth: 'mat_cloth',
      hemp: 'mat_hemp',
      yarrowHerbs: 'mat_herb',
      berries: 'food_huckleberries',
      rawVenison: 'food_raw_venison',
      hide: 'mat_hide',
      feathers: 'mat_feathers',
      glassPanes: 'mat_glass',
      rawPoultry: 'food_raw_poultry',
      cookedMeat: 'food_cooked_meat',
      mushrooms: 'food_psilocybin',
      sticks: 'mat_sticks',
      thatch: 'mat_hemp',
      flint: 'mat_stone',
      fat: 'mat_fat',
      bone: 'mat_bone',
      seasonedWood: 'mat_lumber',
      copper: 'mat_copper',
      tin: 'mat_iron',
      sulfur: 'mat_sulfur',
      silver: 'mat_iron',
      gold: 'mat_brass',
      uranium: 'mat_uranium',
    };
    return rMap[target.resourceKey] ?? 'generic_crate';
  }

  if (target.category === 'quest') return 'quest_case';
  if (target.code?.startsWith('tool_')) {
    const raw = target.code.slice(5);
    return resolveItemIconKey({ meleeId: raw });
  }
  const codeLower = (target.code ?? '').toLowerCase();
  const tokens = new Set(codeLower.split(/[^a-z0-9]+/).filter(Boolean));
  const hasAny = (...words: string[]) => words.some((w) => tokens.has(w) || (w.length >= 5 && codeLower.includes(w)));

  // Exact mushroom, apple, food & kit checks first (before generic keyword checks)
  const exactFoodMap: Record<string, ItemIconKey> = {
    apple_red: 'food_apple_red',
    use_apple_red: 'food_apple_red',
    apple_green: 'food_apple_green',
    use_apple_green: 'food_apple_green',
    apple_gold: 'food_apple_gold',
    use_apple_gold: 'food_apple_gold',
    apple_spoiled: 'food_apple_spoiled',
    use_apple_spoiled: 'food_apple_spoiled',
    item_raw_deer_cut: 'food_raw_venison',
    item_seared_deer_cut: 'food_cooked_meat',
    item_charred_meat: 'food_burnt_meat',
    item_raw_elk_cut: 'food_raw_elk',
    item_raw_rabbit_cut: 'food_raw_rabbit',
    item_raw_boar_cut: 'food_raw_boar',
    item_raw_fish_fillet: 'food_raw_fish',
    item_raw_fowl_cut: 'food_raw_poultry',
    item_smoked_jerky: 'food_jerky',
    item_salted_meat: 'food_salted_meat',
    item_bone_broth: 'food_bone_broth',
    item_frontier_stew: 'food_stew',
    item_dried_berries_roots: 'food_dried_berries',
    item_boiled_water: 'food_boiled_water',
    item_filtered_marsh_water: 'food_filtered_water',
    item_cattail_flatbread: 'food_flatbread',
    item_canned_goods: 'food_canned_goods',
    item_emergency_ration_brick: 'food_ration_brick',
    item_empty_tin_can: 'food_empty_can',
    item_empty_glass_bottle: 'food_empty_bottle',
    item_flint_and_steel: 'tool_campfire_kit',
    campfire_kit: 'tool_campfire_kit',
  };
  if (exactFoodMap[codeLower]) return exactFoodMap[codeLower];
  if (codeLower.includes('apple')) {
    if (codeLower.includes('spoil') || codeLower.includes('rotten')) return 'food_apple_spoiled';
    if (codeLower.includes('green')) return 'food_apple_green';
    if (codeLower.includes('gold') || codeLower.includes('honey')) return 'food_apple_gold';
    return 'food_apple_red';
  }
  if (codeLower.includes('lions_mane') || codeLower.includes('lion')) return 'food_lions_mane';
  if (codeLower.includes('reishi')) return 'food_reishi';
  if (codeLower.includes('amanita') || codeLower.includes('fly_agaric')) return 'food_amanita';
  if (codeLower.includes('psilocybin') || codeLower.includes('mushroom') || codeLower.includes('meadow_cap')) return 'food_psilocybin';
  if (codeLower.includes('kayak') || codeLower.includes('paddle')) return 'kayak_paddle';
  if (codeLower === 'pda_device' || codeLower.includes('field_pda')) return 'pda_device';
  if (codeLower === 'wpn_slingshot' || codeLower.includes('slingshot')) return 'wpn_slingshot';
  if (codeLower === 'ammo_rocks' || codeLower === 'ammo_rock') return 'ammo_rocks';

  // Exact attachment prefix checks
  if (codeLower.startsWith('opt_')) return 'att_optic';
  if (codeLower.startsWith('muz_') || hasAny('suppressor', 'silencer', 'choke')) return 'att_muzzle';
  if (codeLower.startsWith('und_')) return 'att_underbarrel';
  if (codeLower.startsWith('rail_')) return 'att_rail';
  if (codeLower.startsWith('mag_')) return 'att_mag';
  if (codeLower.startsWith('stk_')) return 'att_stock';

  // Clothing / armor / gear BEFORE weapon/ammo words so jacket/pack/coat never match "ak" or "ammo"
  if (hasAny('helmet', 'kevlar_helm')) return 'eq_head_helmet';
  if (hasAny('hardhat', 'hard_hat')) return 'eq_head_hardhat';
  if (hasAny('hat', 'cap', 'beanie', 'hood', 'bandana')) return 'eq_head_beanie';
  if (hasAny('nvg', 'night_vision', 'nightvision')) return 'eq_face_nvg';
  if (hasAny('mask', 'respirator', 'goggle', 'glasses')) return 'eq_face_respirator';
  if (hasAny('hazmat', 'nbc')) return 'eq_armor_hazmat';
  if (hasAny('plate', 'carrier', 'ballistic')) return 'eq_armor_plate';
  if (hasAny('vest', 'rig', 'kevlar')) return 'eq_armor_kevlar';
  if (hasAny('coat', 'parka', 'duster', 'jacket', 'windbreaker')) return 'eq_armor_duster';
  if (hasAny('shirt', 'flannel', 'tunic', 'poncho', 'sweater', 'jersey', 'hoodie')) return 'eq_armor_flannel';
  if (hasAny('pant', 'pants', 'jean', 'jeans', 'trouser', 'chap', 'chaps', 'legging')) return 'eq_pants_cargo';
  if (hasAny('boot', 'boots', 'shoe', 'shoes')) return 'eq_boots_combat';
  if (hasAny('pack', 'backpack', 'bag', 'satchel', 'ruck', 'rucksack', 'duffel', 'pouch')) return 'eq_pack_day';
  if (hasAny('watch', 'clock')) return 'eq_watch';
  if (hasAny('compass')) return 'trinket_compass';
  if (hasAny('torch', 'lantern')) return 'eq_light_torch';
  if (hasAny('flashlight', 'headlamp', 'lamp')) return 'eq_light_flashlight';
  if (hasAny('bedroll', 'sleeping', 'mattress')) return 'eq_bedroll';

  // Tools & melee (word-boundary safe so "pickup" never matches "pick", "bow" never matches "bowl")
  if (hasAny('axe', 'hatchet', 'tomahawk')) return 'hatchet';
  if (hasAny('pickaxe', 'mattock')) return 'pickaxe';
  if (hasAny('shovel', 'spade', 'trowel')) return 'shovel';
  if (hasAny('handsaw', 'saw', 'hacksaw')) return 'handsaw';
  if (hasAny('knife', 'blade', 'machete', 'dagger', 'bayonet')) return 'machete';
  if (hasAny('spear', 'pike', 'halberd', 'pitchfork', 'trident')) return 'wooden_spear';
  if (hasAny('bat', 'club', 'maul', 'hammer', 'sledge')) return 'spiked_bat';
  if (hasAny('crowbar', 'wrench', 'prybar', 'pliers', 'screwdriver')) return 'crowbar';
  if (hasAny('pot', 'kettle')) return 'cw_cooking_pot';
  if (hasAny('pan', 'skillet')) return 'cw_frying_pan';

  // Medical
  if (hasAny('bandage', 'gauze', 'dressing', 'trauma', 'medkit', 'firstaid', 'ifak')) return 'med_bandage';
  if (hasAny('splint', 'brace', 'cast')) return 'med_splint';
  if (hasAny('antibiotic', 'amox', 'penicillin')) return 'med_antibiotics';
  if (hasAny('antiseptic', 'alcohol', 'iodine', 'saline', 'peroxide')) return 'med_antiseptic';
  if (hasAny('charcoal')) return 'med_charcoal';
  if (hasAny('suture', 'stitch', 'surgical')) return 'med_suture_kit';
  if (hasAny('stim', 'injector', 'epi', 'syringe', 'epipen')) return 'med_stim_injector';
  if (hasAny('dynamite', 'tnt')) return 'throw_dynamite';
  if (hasAny('grenade', 'm67', 'frag')) return 'throw_frag_grenade';
  if (hasAny('painkiller', 'pill', 'pills', 'tablet', 'morphine', 'ibuprofen', 'aspirin')) return 'med_painkillers';
  if (hasAny('iodide', 'ki', 'radaway', 'radx')) return 'med_ki_tablet';
  if (hasAny('electrolyte')) return 'med_electrolytes';
  if (hasAny('tea', 'brew', 'infusion')) return 'med_herbal_tea';

  // Food & water
  if (hasAny('water', 'canteen', 'flask', 'bottle', 'jug')) return 'food_water_bottle';
  if (hasAny('berry', 'berries', 'huckleberry', 'fruit', 'rosehip', 'currant')) return 'food_huckleberries';
  if (hasAny('stew', 'soup', 'jerky', 'steak', 'meat', 'venison', 'elk', 'fish', 'salmon', 'trout', 'poultry')) return 'food_cooked_meat';
  if (hasAny('ration', 'bread', 'beans', 'mre', 'soup', 'cracker', 'cereal') || codeLower.startsWith('can_')) return 'food_ration';

  // Firearms BEFORE ammo so guns never show ammo boxes
  if (codeLower.startsWith('wpn_') || target.category === 'weapons_ammo') {
    if (hasAny('bow', 'compound', 'recurve', 'longbow')) return 'wpn_hunting_bow';
    if (hasAny('shotgun', '12ga', '20ga', '870', 'coach', 'sxs', 'trench')) return 'wpn_12ga_pump';
    if (hasAny('revolver', 'wheelgun', '357', '44', 'magnum')) return 'wpn_357_revolver';
    if (hasAny('pistol', 'sidearm', '9mm', 'm9', 'p17', 'p22', '40', '45')) return 'wpn_9mm_pistol';
    if (hasAny('smg', 'mp5', 'submachine')) return 'wpn_mp5_smg';
    if (hasAny('ak', 'akm', '762', 'sks')) return 'wpn_akm_762';
    if (hasAny('ar15', 'm4', '556', '223', 'carbine', 'dmr', 'm14')) return 'wpn_ar15_556';
    if (hasAny('lever', '3030', '4570')) return 'wpn_3030_lever';
    if (hasAny('22lr', 'rimfire')) return 'wpn_22lr_trail';
    if (hasAny('rifle', 'sniper', 'bolt', '308', '3006', '270', '243', '65mm')) return 'wpn_ranch_3006_bolt';
    if (hasAny('optic', 'scope', 'sight', 'lens', 'reddot', 'holo')) return 'att_optic';
  }

  // Ammunition (explicit ammo codes/tokens only)
  if (hasAny('ammo', 'round', 'rounds', 'cartridge', 'shell', 'shells', 'buck', 'buckshot', 'slug', 'bullet', 'casing')) {
    if (hasAny('12ga', '20ga', 'buck', 'buckshot', 'slug', 'shell', 'shells')) return 'ammo_shotgun12ga';
    if (hasAny('9mm', '357', '45', '44', '40', 'pistol')) return 'ammo_pistol9mm';
    if (hasAny('22lr', 'rimfire')) return 'ammo_rimfire22';
    if (hasAny('556', '223', '300', '300blk')) return 'ammo_carbine300blk';
    if (hasAny('arrow', 'arrows', 'bolt', 'bolts')) return 'ammo_arrows';
    return 'ammo_rifle3006';
  }
  if (hasAny('arrow', 'arrows')) return 'ammo_arrows';

  // Materials
  if (hasAny('iron', 'steel', 'ingot', 'wire', 'nail', 'nails', 'gear', 'spring', 'metal', 'engine', 'tire', 'axle', 'alternator', 'scrap')) return 'mat_iron';
  if (hasAny('copper', 'bronze')) return 'mat_copper';
  if (hasAny('brass')) return 'mat_brass';
  if (hasAny('lead')) return 'mat_lead';
  if (hasAny('coal', 'carbon', 'charcoal')) return 'mat_coal';
  if (hasAny('sulfur', 'gunpowder', 'powder', 'saltpeter')) return 'mat_sulfur';
  if (hasAny('uranium', 'isotope') || codeLower.includes('fuel_rod')) return 'mat_uranium';
  if (hasAny('wood', 'log', 'pine', 'plank', 'timber', 'lumber', 'stick', 'sticks')) return 'mat_lumber';
  if (hasAny('stone', 'rock', 'flint', 'ore', 'mineral', 'brick', 'concrete', 'gravel')) return 'mat_stone';
  if (hasAny('cloth', 'fabric', 'rope', 'fiber', 'twine', 'rags')) return 'mat_cloth';
  if (hasAny('hide', 'leather', 'pelt', 'fur')) return 'mat_hide';
  if (hasAny('glass', 'optic', 'lens', 'pane')) return 'mat_glass';
  if (hasAny('bone', 'antler', 'skull')) return 'mat_bone';
  if (hasAny('fat', 'tallow', 'oil', 'fuel', 'gas', 'gasoline', 'diesel')) return 'mat_fat';
  if (hasAny('herb', 'yarrow', 'hemp', 'plant', 'sage', 'seed', 'seeds')) return 'mat_herb';
  if (hasAny('radio', 'radiator', 'electronics', 'circuit', 'battery', 'wire', 'motor')) return 'mat_copper';
  if (target.category === 'food_water') return 'food_ration';
  if (target.category === 'medical') return 'med_bandage';
  return 'generic_crate';
}

function hashVariant(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** Applies TRUE bespoke pixel-art silhouettes for attachments and garments (NO blind RGB shifting!). */
function applyVariantOverlay(grid: PixelGrid, key: ItemIconKey, variantId: string): void {
  const v = variantId.toLowerCase();
  if (!v) return;

  // Bespoke silhouettes for ALL 51 weapon attachments (zero duplicate icons!)
  if (key === 'att_optic') {
    grid.colors.fill(null);
    if (v.includes('thermal_flir')) {
      // Bulky tan/black FLIR thermal box optic with glowing amber germanium lens
      grid.rect(5, 9, 20, 12, '#8c7856');
      grid.rect(6, 10, 18, 3, '#b59d74');
      grid.rect(25, 10, 4, 10, '#2b3036');
      grid.rect(27, 11, 2, 8, '#ff9a2e'); // amber thermal germanium lens
      grid.rect(8, 21, 14, 3, '#1e2226');
      grid.rect(10, 6, 4, 3, '#3c424a');
      grid.rect(16, 6, 4, 3, '#3c424a');
    } else if (v.includes('canted_irons')) {
      // 45-degree offset canted flip-up steel iron sights
      grid.rect(8, 18, 16, 4, '#2a2f36');
      grid.line(10, 18, 15, 9, '#56606b', 3);
      grid.line(20, 18, 24, 11, '#464f57', 2);
      grid.px(15, 9, '#4dff88'); // green tritium front post
      grid.px(23, 11, '#4dff88');
    } else if (v.includes('scout_3x')) {
      // Compact forward-mounted stainless/dark scout rifle scope
      grid.rect(5, 13, 22, 6, '#3b424a');
      grid.rect(21, 11, 6, 10, '#5a646e');
      grid.rect(4, 12, 4, 8, '#262b30');
      grid.rect(26, 12, 2, 8, '#66d1ff');
      grid.rect(9, 19, 3, 4, '#c7a455'); // brass mount ring
      grid.rect(18, 19, 3, 4, '#c7a455');
    } else if (v.includes('sniper_12x')) {
      // Extra-long mil-dot competition sniper scope with sunshade & locking turrets
      grid.rect(1, 12, 30, 6, '#1e2226');
      grid.rect(23, 8, 8, 14, '#2e353d'); // huge 56mm objective + sunshade
      grid.rect(1, 10, 5, 10, '#2e353d');
      grid.rect(12, 6, 5, 6, '#4c5661'); // tall elevation turret
      grid.rect(13, 7, 3, 1, '#e04f44'); // zero-stop ring
      grid.rect(29, 9, 2, 12, '#4ad6ff');
      grid.rect(8, 18, 4, 4, '#394047');
      grid.rect(18, 18, 4, 4, '#394047');
    } else if (v.includes('reflex') || v.includes('rmr')) {
      grid.rect(10, 17, 12, 4, '#1e2226');
      grid.rect(11, 10, 10, 7, '#2d3338');
      grid.rect(12, 11, 8, 5, '#193240');
      grid.px(16, 13, '#35e06d');
      grid.px(16, 14, '#8fffa9');
    } else if (v.includes('lpvo') || v.includes('6x')) {
      grid.rect(2, 13, 28, 6, '#262b30');
      grid.rect(22, 11, 7, 10, '#3a4149');
      grid.rect(3, 10, 7, 12, '#3a4149');
      grid.rect(13, 9, 4, 4, '#c7933e');
      grid.rect(27, 12, 2, 8, '#5eb8e6');
      grid.rect(10, 19, 10, 3, '#1a1e22');
    } else if (v.includes('red_dot')) {
      grid.rect(8, 17, 16, 4, '#2d3238');
      grid.rect(10, 10, 12, 7, '#3c424a');
      grid.rect(11, 11, 10, 5, '#2b4759');
      grid.px(16, 13, '#ff3b30');
      grid.px(16, 14, '#ff8a80');
    } else if (v.includes('holo')) {
      grid.rect(7, 17, 18, 4, '#2d3238');
      grid.rect(8, 8, 16, 9, '#444b54');
      grid.rect(10, 10, 12, 6, '#1f3645');
      grid.px(16, 12, '#ff453a');
      grid.px(14, 13, '#ff453a');
      grid.px(18, 13, '#ff453a');
      grid.px(16, 14, '#ff453a');
    } else if (v.includes('prism') || v.includes('2x')) {
      grid.rect(8, 12, 16, 8, '#3f464e');
      grid.rect(10, 10, 6, 3, '#525b65');
      grid.rect(22, 11, 3, 10, '#4aa8d6');
      grid.rect(11, 20, 10, 3, '#22262b');
    } else if (v.includes('acog') || v.includes('4x')) {
      grid.rect(5, 11, 22, 8, '#2d3238');
      grid.rect(8, 9, 10, 2, '#d9483b');
      grid.rect(23, 10, 4, 10, '#3c424a');
      grid.rect(26, 11, 2, 8, '#4aa8d6');
      grid.rect(10, 19, 12, 3, '#1f2326');
    } else if (v.includes('nv') || v.includes('thermal') || v.includes('night')) {
      grid.rect(4, 10, 24, 11, '#263029');
      grid.rect(23, 9, 5, 13, '#3b4a40');
      grid.rect(26, 11, 2, 9, '#6dff57');
      grid.rect(10, 7, 10, 3, '#526158');
    } else {
      grid.rect(3, 12, 26, 7, '#2d3238');
      grid.rect(24, 9, 5, 13, '#3c424a');
      grid.rect(3, 11, 4, 9, '#3c424a');
      grid.rect(14, 8, 4, 4, '#8a949e');
      grid.rect(28, 11, 2, 9, '#59b8e6');
    }
    grid.applyOutline('#111418');
    return;
  }

  if (key === 'att_muzzle') {
    grid.colors.fill(null);
    if (v.includes('linear_comp')) {
      // Sleek fluted forward-venting linear compensator
      grid.rect(6, 12, 18, 8, '#363c44');
      grid.rect(24, 11, 3, 10, '#6a7480');
      for (const lx of [9, 13, 17, 21]) grid.rect(lx, 12, 1, 8, '#1a1e22');
      grid.rect(6, 12, 18, 2, '#7d8896');
    } else if (v.includes('monolithic')) {
      // Oversized matte-black hexagonal monolithic suppressor can
      grid.rect(2, 10, 28, 12, '#1c2024');
      grid.rect(4, 11, 24, 2, '#4a525c');
      grid.rect(2, 10, 4, 12, '#3a4149');
      grid.rect(10, 10, 2, 12, '#2d343b');
      grid.rect(18, 10, 2, 12, '#2d343b');
      grid.rect(26, 11, 3, 10, '#55606b');
    } else if (v.includes('breach_spike')) {
      // Aggressive serrated stainless breaching standoff muzzle
      grid.rect(7, 11, 14, 10, '#444c54');
      grid.rect(21, 9, 6, 2, '#b8c4cf'); // top spikes
      grid.rect(21, 13, 7, 2, '#d1dce6');
      grid.rect(21, 17, 7, 2, '#d1dce6');
      grid.rect(21, 21, 6, 2, '#b8c4cf');
      grid.rect(11, 12, 3, 8, '#1a1e22');
    } else if (v.includes('duckbill')) {
      // Wide horizontal-fanning brass/blued shotgun duckbill spreader
      grid.rect(6, 13, 10, 6, '#383e45');
      grid.rect(16, 11, 10, 10, '#5a636d');
      grid.rect(24, 9, 4, 14, '#c7a24f'); // flared brass spreader lip
      grid.rect(26, 12, 2, 8, '#14171a');
    } else if (v.includes('pbs1')) {
      grid.rect(4, 11, 23, 10, '#383d36');
      grid.rect(6, 12, 19, 2, '#6c735f');
      grid.rect(25, 10, 3, 12, '#4f564c');
      grid.rect(10, 11, 2, 10, '#222620');
      grid.rect(18, 11, 2, 10, '#222620');
    } else if (v.includes('comp_heavy')) {
      grid.rect(5, 12, 22, 8, '#30353c');
      grid.rect(8, 10, 3, 12, '#5a636e');
      grid.rect(14, 10, 3, 12, '#5a636e');
      grid.rect(20, 10, 3, 12, '#5a636e');
      grid.rect(11, 13, 3, 6, '#14171a');
      grid.rect(17, 13, 3, 6, '#14171a');
    } else if (v.includes('tin_can')) {
      // Improvised ribbed soup-can suppressor wrapped with rusted wire clamp
      grid.rect(5, 10, 22, 12, '#8b949c');
      grid.rect(5, 10, 22, 2, '#bcc6cf');
      for (const rx of [9, 13, 17, 21]) grid.rect(rx, 10, 1, 12, '#565e66');
      grid.rect(4, 12, 4, 8, '#30353b'); // threaded adapter
      grid.rect(10, 10, 2, 12, '#a3522b'); // rusted hose clamp
    } else if (v.includes('scrap_pipe')) {
      // Welded galvanized pipe brake with crude angle-grinder slots
      grid.rect(6, 12, 20, 8, '#6c747a');
      grid.rect(6, 12, 20, 2, '#9aa3ab');
      grid.rect(11, 12, 3, 5, '#181b1f');
      grid.rect(18, 12, 3, 5, '#181b1f');
      grid.rect(8, 18, 16, 2, '#8a4c2a'); // rust weld bead
    } else if (v.includes('oil')) {
      grid.rect(6, 10, 20, 12, '#3d5870');
      for (const rx of [9, 13, 17, 21]) grid.rect(rx, 10, 2, 12, '#2a3d4f');
      grid.rect(6, 10, 20, 2, '#6285a3');
    } else if (v.includes('supp') || v.includes('titanium')) {
      grid.rect(4, 12, 24, 8, '#2b3036');
      grid.rect(6, 13, 20, 2, '#5a636d');
      for (const sx of [9, 13, 17, 21]) grid.rect(sx, 15, 1, 5, '#424a52');
    } else if (v.includes('flash') || v.includes('prong')) {
      grid.rect(8, 13, 10, 6, '#383e45');
      grid.rect(18, 11, 8, 2, '#5c6670');
      grid.rect(18, 15, 9, 2, '#6c7782');
      grid.rect(18, 19, 8, 2, '#5c6670');
    } else if (v.includes('brake')) {
      grid.rect(6, 11, 20, 10, '#30353b');
      for (const sx of [9, 15, 21]) grid.rect(sx, 11, 3, 10, '#181b1f');
      grid.rect(6, 11, 20, 2, '#6d7782');
    } else if (v.includes('choke')) {
      grid.rect(8, 12, 16, 8, '#4a525c');
      grid.rect(20, 11, 5, 10, '#6e7a86');
      for (let y = 12; y <= 20; y += 2) grid.px(22, y, '#262b30');
      grid.rect(8, 12, 12, 2, '#7c8894');
    } else {
      grid.rect(7, 12, 18, 8, '#3d444d');
      grid.rect(11, 12, 3, 3, '#1a1e22');
      grid.rect(17, 12, 3, 3, '#1a1e22');
      grid.rect(7, 18, 18, 2, '#22262a');
    }
    grid.applyOutline('#111418');
    return;
  }

  if (key === 'att_underbarrel') {
    grid.colors.fill(null);
    if (v.includes('stubby')) {
      // Short compact FDE tan ribbed stubby foregrip
      grid.rect(9, 9, 14, 4, '#2d3338');
      grid.rect(12, 13, 8, 9, '#9e8860');
      grid.rect(13, 15, 6, 2, '#736143');
      grid.rect(13, 19, 6, 2, '#736143');
    } else if (v.includes('handstop')) {
      // Low-profile hooked alloy M-LOK handstop rail
      grid.rect(6, 11, 20, 4, '#444c54');
      grid.rect(8, 15, 5, 6, '#6e7a85');
      grid.rect(13, 15, 9, 3, '#2d3338');
      grid.rect(20, 15, 4, 4, '#5a636d');
    } else if (v.includes('monopod')) {
      // Folding heavy sniper rear/underbarrel adjustable monopod leg
      grid.rect(10, 7, 12, 4, '#3a4147');
      grid.rect(13, 11, 6, 10, '#2a2f34');
      grid.rect(14, 21, 4, 5, '#8c96a0'); // threaded steel foot post
      grid.rect(11, 25, 10, 3, '#1e2226'); // rubber foot pad
    } else if (v.includes('laser_grip')) {
      grid.rect(8, 8, 16, 5, '#3b424a');
      grid.rect(11, 13, 6, 11, '#2a2f34');
      grid.rect(18, 13, 8, 5, '#4b6652');
      grid.rect(26, 14, 2, 3, '#fff1b5');
    } else if (v.includes('bipod')) {
      grid.rect(11, 8, 10, 4, '#3c424a');
      grid.line(13, 12, 6, 25, '#2b3036', 3);
      grid.line(19, 12, 26, 25, '#2b3036', 3);
      grid.rect(4, 24, 4, 2, '#6e7780');
      grid.rect(24, 24, 4, 2, '#6e7780');
    } else if (v.includes('angled')) {
      grid.rect(7, 10, 18, 4, '#3c424a');
      grid.line(9, 14, 21, 21, '#2b3036', 5);
      grid.line(11, 14, 22, 20, '#5a636d', 1);
    } else if (v.includes('sling')) {
      grid.line(6, 22, 26, 10, '#7c6a4a', 4);
      grid.rect(5, 20, 4, 4, '#464f57');
      grid.rect(23, 8, 4, 4, '#464f57');
    } else if (v.includes('rebar')) {
      // Welded bent steel rebar foregrip with duct tape wrap
      grid.rect(8, 9, 16, 4, '#6e472f');
      grid.rect(13, 13, 5, 12, '#7c5339');
      grid.rect(12, 16, 7, 5, '#8c949c'); // duct tape grip wrap
      grid.rect(12, 17, 7, 1, '#586066');
    } else if (v.includes('stab')) {
      grid.rect(5, 14, 18, 4, '#2f363d');
      grid.rect(22, 12, 5, 8, '#627a5e');
    } else {
      grid.rect(10, 8, 12, 4, '#434a52');
      grid.rect(13, 12, 6, 13, '#2b2f33');
      grid.rect(14, 14, 4, 9, '#495057');
    }
    grid.applyOutline('#111418');
    return;
  }

  if (key === 'att_rail') {
    grid.colors.fill(null);
    if (v.includes('strobe')) {
      // Tactical flared-bezel strobe light with bright white-cyan lens
      grid.rect(5, 12, 15, 8, '#262b30');
      grid.rect(20, 9, 6, 14, '#7d8896');
      grid.rect(25, 10, 3, 12, '#d6f7ff'); // strobe emitter
      grid.rect(8, 10, 6, 2, '#c7a24f'); // bezel switch
    } else if (v.includes('ir_illuminator')) {
      // Olive cylindrical IR illuminator pod with deep violet-red lens
      grid.rect(5, 11, 18, 10, '#444e39');
      grid.rect(23, 10, 4, 12, '#2d3338');
      grid.rect(26, 12, 2, 8, '#9b2e5e'); // dark IR glass
      grid.rect(8, 13, 10, 2, '#697559');
    } else if (v.includes('ballistic_calc')) {
      // Rail-mounted digital ballistic computer with glowing cyan OLED display
      grid.rect(6, 9, 20, 14, '#2a2f36');
      grid.rect(8, 11, 13, 9, '#0f2833'); // screen
      grid.rect(9, 13, 10, 1, '#3ef0ff'); // readout lines
      grid.rect(9, 16, 7, 1, '#3ef0ff');
      grid.rect(23, 11, 2, 3, '#c7a24f'); // buttons
      grid.rect(23, 16, 2, 3, '#c7a24f');
    } else if (v.includes('peq')) {
      grid.rect(5, 10, 19, 11, '#595342');
      grid.rect(10, 11, 9, 3, '#3b372c');
      grid.rect(24, 12, 3, 7, '#2d3338');
      grid.px(27, 13, '#34ff66');
      grid.px(27, 17, '#fff2b3');
    } else if (v.includes('green')) {
      grid.rect(6, 12, 18, 9, '#2d3338');
      grid.rect(24, 14, 4, 5, '#464f57');
      grid.rect(28, 15, 3, 3, '#52ff5c');
    } else if (v.includes('range')) {
      grid.rect(6, 10, 20, 12, '#4a4e45');
      grid.rect(9, 13, 5, 5, '#2b4759');
      grid.rect(17, 13, 5, 5, '#d4a259');
    } else if (v.includes('taped_light')) {
      // Salvaged aluminum flashlight duct-taped to rail mount
      grid.rect(6, 13, 16, 7, '#7c848c');
      grid.rect(22, 11, 5, 11, '#a0a8b0');
      grid.rect(25, 12, 2, 9, '#fff2b3');
      grid.rect(10, 12, 3, 9, '#4c5258'); // silver/dark tape strips
      grid.rect(16, 12, 3, 9, '#4c5258');
    } else if (v.includes('light')) {
      grid.rect(6, 12, 16, 8, '#2b3033');
      grid.rect(22, 10, 6, 12, '#55606b');
      grid.rect(26, 12, 3, 8, '#fff2b3');
    } else {
      grid.rect(6, 12, 18, 9, '#2b3033');
      grid.rect(22, 14, 4, 5, '#c9d4dc');
      grid.rect(26, 15, 3, 3, '#ff3b30');
    }
    grid.applyOutline('#111418');
    return;
  }

  if (key === 'att_mag') {
    grid.colors.fill(null);
    if (v.includes('casket_60')) {
      // Wide quad-stack 60-round casket magazine
      grid.rect(9, 5, 14, 6, '#393e44');
      grid.rect(6, 11, 20, 14, '#2b3036');
      grid.rect(8, 13, 3, 10, '#464f57');
      grid.rect(21, 13, 3, 10, '#464f57');
      grid.rect(11, 6, 10, 2, '#d4a84f');
    } else if (v.includes('skeleton_light')) {
      // Machined stainless-rimmed lightweight windowed mag
      grid.rect(10, 5, 12, 22, '#6c7680');
      grid.rect(12, 8, 8, 5, '#181c20');
      grid.rect(12, 15, 8, 5, '#181c20');
      grid.rect(13, 9, 6, 2, '#d4a84f'); // visible brass rounds
      grid.rect(13, 16, 6, 2, '#d4a84f');
    } else if (v.includes('speedloader')) {
      // Brass stripper clip with 5 stacked pointed cartridges
      grid.rect(7, 19, 18, 4, '#b89444');
      for (const bx of [8, 12, 16, 20, 24]) {
        grid.rect(bx - 1, 10, 2, 9, '#d6b25e');
        grid.rect(bx - 1, 7, 2, 3, '#b8764f');
      }
    } else if (v.includes('coupled') || v.includes('dual')) {
      grid.rect(6, 6, 8, 19, '#393e44');
      grid.rect(17, 6, 8, 19, '#2f343a');
      grid.rect(5, 13, 21, 5, '#a89962');
      grid.rect(7, 8, 5, 2, '#c9a354');
      grid.rect(18, 8, 5, 2, '#c9a354');
    } else if (v.includes('drum')) {
      grid.circle(16, 19, 8, '#2d3238');
      grid.circle(16, 19, 5, '#464e57');
      grid.rect(12, 6, 8, 8, '#393e44');
      grid.rect(13, 7, 6, 2, '#c9a354');
    } else if (v.includes('quiver')) {
      grid.rect(8, 8, 16, 16, '#5c4632');
      for (const ox of [10, 15, 20]) {
        grid.line(ox, 23, ox, 8, '#b58d5a', 2);
        grid.px(ox, 7, '#d9483b');
      }
    } else if (v.includes('taped_ext')) {
      // Extended magazine wrapped with bright orange/rust salvage tape
      grid.rect(10, 5, 10, 22, '#3a4148');
      grid.rect(9, 13, 12, 5, '#c96f32');
      grid.rect(12, 7, 6, 3, '#c9a354');
      grid.rect(11, 24, 9, 3, '#25292e');
    } else if (v.includes('quick') || v.includes('stip')) {
      grid.rect(10, 6, 10, 15, '#3b4248');
      grid.rect(11, 21, 9, 4, '#d4a259');
      grid.rect(12, 8, 6, 3, '#c9a354');
    } else {
      grid.rect(10, 5, 10, 18, '#393e44');
      grid.rect(12, 19, 10, 8, '#292d32');
      grid.rect(12, 7, 6, 3, '#c9a354');
    }
    grid.applyOutline('#111418');
    return;
  }

  if (key === 'att_stock') {
    grid.colors.fill(null);
    if (v.includes('precision_chassis')) {
      // FDE anodized precision rifle chassis stock with bag rider & cutouts
      grid.rect(3, 9, 5, 14, '#1b1f24');
      grid.rect(8, 10, 18, 11, '#9e8860');
      grid.rect(11, 13, 8, 5, '#181c20'); // milled weight-relief window
      grid.rect(10, 8, 11, 2, '#4a525c'); // adjustable comb
      grid.rect(10, 21, 12, 2, '#2d3338'); // bag rider
    } else if (v.includes('wire_collapse')) {
      // Lightweight collapsible steel wire stock
      grid.rect(5, 9, 4, 14, '#2a2f36');
      grid.rect(9, 11, 16, 2, '#9aa5b1');
      grid.rect(9, 19, 16, 2, '#9aa5b1');
      grid.rect(24, 10, 4, 12, '#464f57');
    } else if (v.includes('paracord_wrap')) {
      // Olive/tan paracord survival-wrapped skeletal buttstock
      grid.rect(4, 10, 23, 12, '#4b573b');
      for (let rx = 8; rx <= 20; rx += 3) {
        grid.rect(rx, 10, 2, 12, rx % 2 === 0 ? '#a8926d' : '#3a452d');
      }
      grid.rect(4, 10, 4, 12, '#22262a');
    } else if (v.includes('heavy_cheeks')) {
      grid.rect(4, 11, 23, 10, '#2a2f36');
      grid.rect(4, 10, 4, 13, '#181b1f');
      grid.rect(10, 6, 13, 5, '#3d454f');
      grid.rect(11, 7, 11, 1, '#687382');
      grid.rect(12, 11, 2, 4, '#9aa5b1');
      grid.rect(19, 11, 2, 4, '#9aa5b1');
      grid.rect(10, 15, 3, 3, '#c9a64e');
      grid.rect(19, 15, 3, 3, '#c9a64e');
    } else if (v.includes('cheek')) {
      grid.rect(4, 10, 23, 12, '#694326');
      grid.rect(4, 10, 4, 12, '#2d241d');
      grid.rect(10, 8, 12, 4, '#8f5d36');
      for (const lx of [10, 14, 18]) grid.px(lx, 17, '#d9bf8e');
    } else if (v.includes('ghillie') || v.includes('burlap')) {
      grid.rect(5, 10, 22, 12, '#8b8361');
      for (let y = 11; y < 22; y += 3) grid.rect(6, y, 20, 1, '#586342');
    } else if (v.includes('sage') || v.includes('camo') || v.includes('wrap')) {
      grid.rect(5, 11, 22, 10, '#6e7c5b');
      grid.rect(8, 11, 4, 10, '#4f5a40');
      grid.rect(17, 11, 4, 10, '#9ba385');
    } else if (v.includes('wire_scrap')) {
      // Bent rusted coat-hanger / rebar wire buttstock with taped pad
      grid.rect(4, 10, 4, 12, '#8a4c2a'); // buttplate
      grid.rect(8, 11, 17, 2, '#7d6352');
      grid.rect(8, 19, 17, 2, '#7d6352');
      grid.rect(24, 10, 4, 12, '#5e666e');
      grid.rect(4, 11, 3, 10, '#a8b0b8'); // tape pad
    } else if (v.includes('skeleton') || v.includes('fold')) {
      grid.rect(5, 10, 4, 12, '#3a4147');
      grid.rect(9, 11, 18, 3, '#525b65');
      grid.line(9, 20, 25, 13, '#464f57', 2);
    } else {
      grid.rect(5, 10, 22, 12, '#7d4f2d');
      grid.rect(8, 13, 14, 5, '#59361d');
      grid.rect(9, 14, 12, 2, '#b07b4f');
    }
    grid.applyOutline('#111418');
    return;
  }

  // TRUE distinct silhouettes for flannel / shirt garments (NOT RGB shifts of the same sprite!)
  if (key === 'eq_armor_flannel') {
    grid.colors.fill(null);
    if (v.includes('torn') || v.includes('flight')) {
      // Torn slate-blue crew flight shirt with epaulettes & jagged hem
      grid.rect(9, 8, 14, 15, '#4c6173');
      grid.rect(4, 9, 6, 8, '#3f5261'); // left rolled sleeve
      grid.rect(22, 9, 6, 8, '#3f5261'); // right sleeve
      grid.rect(12, 7, 8, 3, '#2d3b47'); // crew collar
      grid.rect(6, 9, 4, 2, '#c8a654'); // pilot epaulette stripes
      grid.rect(22, 9, 4, 2, '#c8a654');
      // Torn jagged bottom edge
      grid.rect(10, 23, 3, 2, '#4c6173');
      grid.rect(16, 23, 4, 3, '#4c6173');
      grid.rect(21, 22, 2, 2, '#4c6173');
      grid.rect(13, 14, 2, 2, '#694e3c'); // grime tear patch
    } else if (v.includes('forest')) {
      // Pine-green woodsman plaid flannel with chest flap pockets
      grid.rect(9, 8, 14, 16, '#2f5c3e');
      grid.rect(4, 9, 5, 11, '#274d34');
      grid.rect(23, 9, 5, 11, '#274d34');
      for (const py of [12, 17, 21]) grid.rect(9, py, 14, 1, '#1d3625');
      for (const px of [12, 19]) grid.rect(px, 8, 1, 16, '#4c805d');
      grid.rect(10, 12, 4, 4, '#244730'); // buttoned flap pocket
      grid.rect(18, 12, 4, 4, '#244730');
      grid.rect(15, 8, 2, 16, '#1c2b21'); // center placket
      grid.rect(12, 7, 8, 2, '#5c916d'); // collar
    } else if (v.includes('hemp')) {
      // Woven tan/sage hemp tunic with laced V-neck & rope belt
      grid.rect(9, 8, 14, 17, '#9c9268');
      grid.rect(5, 9, 4, 9, '#8c835d');
      grid.rect(23, 9, 4, 9, '#8c835d');
      grid.rect(13, 8, 6, 4, '#473e29'); // V-neck opening
      grid.px(14, 10, '#dfd4ab'); // twine cross lace
      grid.px(17, 10, '#dfd4ab');
      grid.rect(9, 19, 14, 2, '#6b5c3e'); // hemp rope sash
      grid.rect(15, 19, 3, 3, '#c7ba8b'); // sash knot
    } else {
      // Classic crimson-and-black lumberjack flannel
      grid.rect(9, 8, 14, 16, '#9c2b24');
      grid.rect(4, 9, 5, 11, '#85231d');
      grid.rect(23, 9, 5, 11, '#85231d');
      for (const py of [11, 16, 21]) grid.rect(9, py, 14, 2, '#211c1c');
      for (const px of [11, 19]) grid.rect(px, 8, 2, 16, '#211c1c');
      for (const by of [10, 14, 18, 22]) grid.px(15, by, '#f0e6d2'); // pearl snaps
      grid.rect(12, 7, 8, 2, '#c23a32');
    }
    grid.applyOutline('#111418');
    return;
  }

  // Bespoke 32x32 pixel-art sprites for ALL 20 new firearms & distinct finishes for all 22 wpn_*_std variants
  if (key.startsWith('wpn_')) {
    if (v === 'wpn_m24_sniper_308') {
      grid.colors.fill(null);
      grid.line(2, 20, 11, 15, '#4b573b', 4); // olive cheeked stock
      grid.rect(10, 13, 8, 4, '#2a2f36'); // receiver + bolt
      grid.rect(18, 14, 12, 2, '#22262a'); // fluted barrel
      grid.rect(10, 9, 12, 3, '#1e2226'); // 10x optic
      grid.px(22, 10, '#59b8e6');
      grid.line(23, 16, 26, 20, '#3a4147', 1); // folded bipod
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_barrett_50_amr') {
      grid.colors.fill(null);
      grid.rect(1, 15, 7, 5, '#2b3036'); // slab stock
      grid.rect(8, 12, 10, 6, '#3a4149'); // giant .50 receiver
      grid.rect(18, 13, 10, 3, '#22262a'); // fluted heavy barrel
      grid.rect(28, 11, 3, 7, '#1a1e22'); // huge arrowhead brake
      grid.rect(13, 18, 4, 6, '#262b30'); // wide .50 box mag
      grid.rect(8, 8, 11, 3, '#1e2226'); // scope
      grid.px(19, 9, '#59b8e6');
      grid.line(22, 16, 26, 22, '#464f57', 1);
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_svd_dragunov_762') {
      grid.colors.fill(null);
      grid.rect(2, 15, 8, 5, '#7a4b2a'); // wood thumbhole stock
      grid.rect(4, 17, 3, 2, '#111418'); // cutout
      grid.rect(10, 14, 10, 3, '#2a2f36');
      grid.rect(16, 13, 6, 3, '#7a4b2a'); // slotted handguard
      grid.rect(22, 14, 9, 2, '#22262a'); // long barrel
      grid.rect(12, 17, 3, 5, '#3a4147'); // curved 10rd mag
      grid.rect(10, 10, 8, 3, '#383d36'); // PSO-1 optic
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_mk14_ebr_762') {
      grid.colors.fill(null);
      grid.rect(2, 15, 6, 3, '#6e7680'); // chassis stock
      grid.rect(8, 14, 11, 4, '#2a2f36');
      grid.rect(19, 14, 11, 2, '#9aa5b1'); // stainless barrel
      grid.rect(12, 18, 3, 5, '#3a4147'); // 20rd mag
      grid.rect(9, 11, 10, 3, '#1e2226'); // DMR scope
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_scar_h_308') {
      grid.colors.fill(null);
      grid.rect(2, 14, 7, 5, '#a8926d'); // FDE Ugg-boot stock
      grid.rect(9, 12, 13, 5, '#b59f7a'); // FDE monolithic upper
      grid.rect(22, 13, 7, 2, '#262b30'); // barrel
      grid.rect(11, 17, 3, 5, '#2b3036'); // pistol grip
      grid.rect(15, 17, 4, 6, '#96805c'); // straight 20rd .308 mag
      grid.rect(11, 9, 6, 3, '#2d3338'); // holo optic
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_aug_a3_556') {
      grid.colors.fill(null);
      grid.rect(3, 13, 16, 6, '#4b573b'); // olive bullpup chassis
      grid.rect(19, 14, 9, 2, '#262b30'); // barrel
      grid.rect(13, 19, 3, 4, '#262b30'); // front grip
      grid.rect(7, 19, 3, 5, '#9e8860'); // rear translucent mag
      grid.rect(10, 10, 8, 3, '#2b3036'); // top rail optic
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_famas_f1_556') {
      grid.colors.fill(null);
      grid.rect(3, 14, 17, 5, '#2b3036'); // dark bullpup body
      grid.rect(8, 10, 13, 4, '#3a4147'); // iconic tall carry handle
      grid.rect(10, 12, 9, 2, '#111418'); // open cutout
      grid.rect(20, 15, 8, 2, '#22262a');
      grid.rect(7, 19, 3, 5, '#464f57'); // rear mag
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_galil_ace_762') {
      grid.colors.fill(null);
      grid.rect(2, 15, 6, 3, '#2b3036'); // skeletal stock
      grid.rect(8, 13, 13, 5, '#3a4149'); // railed AK receiver
      grid.rect(21, 14, 8, 2, '#22262a');
      grid.rect(14, 18, 4, 6, '#262b30'); // curved 7.62 mag
      grid.rect(10, 18, 2, 4, '#464f57');
      grid.rect(12, 11, 5, 2, '#ff3b30'); // red dot hint
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_sks_classic_762') {
      grid.colors.fill(null);
      grid.line(2, 21, 12, 15, '#7a4b2a', 4); // laminated wood stock
      grid.rect(11, 14, 10, 3, '#6b3f22');
      grid.rect(12, 13, 7, 2, '#9aa5b1'); // bright steel bolt
      grid.rect(21, 14, 9, 2, '#22262a');
      grid.rect(21, 16, 7, 1, '#9aa5b1'); // under-barrel bayonet/rod
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_p90_pdw_57') {
      grid.colors.fill(null);
      grid.rect(4, 12, 18, 9, '#2b3036'); // futuristic bullpup hull
      grid.rect(9, 16, 4, 3, '#111418'); // thumbhole cutout
      grid.rect(7, 10, 14, 3, '#a8926d'); // horizontal translucent top mag
      grid.rect(22, 14, 4, 2, '#22262a');
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_vector_45_smg') {
      grid.colors.fill(null);
      grid.rect(3, 13, 7, 3, '#2b3036'); // folding stock
      grid.rect(10, 12, 11, 4, '#3a4147'); // upper rail
      grid.rect(14, 15, 6, 6, '#262b30'); // signature dropped Super V shroud
      grid.rect(21, 13, 5, 2, '#22262a');
      grid.rect(11, 16, 2, 5, '#464f57');
      grid.rect(16, 21, 3, 5, '#525b65'); // angled stick mag
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_ump45_smg') {
      grid.colors.fill(null);
      grid.rect(3, 13, 7, 4, '#262b30'); // boxy stock
      grid.rect(10, 12, 11, 5, '#3a4147'); // boxy polymer receiver
      grid.rect(21, 13, 6, 2, '#22262a');
      grid.rect(10, 17, 3, 5, '#262b30');
      grid.rect(15, 17, 3, 7, '#464f57'); // straight .45 stick mag
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_uzi_micro_9mm') {
      grid.colors.fill(null);
      grid.rect(7, 11, 13, 6, '#363c44'); // chunky stamped box
      grid.rect(20, 13, 6, 2, '#22262a');
      grid.rect(12, 17, 4, 8, '#262b30'); // grip-inserted mag
      grid.rect(4, 12, 3, 4, '#5a636d'); // folded stock hinge
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_saiga_12ga_auto') {
      grid.colors.fill(null);
      grid.rect(2, 14, 7, 5, '#2b3036'); // polymer AK stock
      grid.rect(9, 13, 12, 4, '#262b30');
      grid.rect(21, 13, 9, 3, '#1e2226'); // thick 12ga barrel
      grid.rect(13, 17, 5, 7, '#3a4147'); // bulky 12ga box mag
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_benelli_m4_12ga') {
      grid.colors.fill(null);
      grid.rect(2, 14, 8, 5, '#2b3036'); // M1014 skeletonized stock
      grid.rect(4, 16, 4, 2, '#111418');
      grid.rect(10, 13, 10, 4, '#3a4147');
      grid.rect(20, 13, 10, 2, '#22262a');
      grid.rect(20, 16, 9, 2, '#464f57'); // extended mag tube
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_ksg_12ga_bullpup') {
      grid.colors.fill(null);
      grid.rect(5, 12, 16, 7, '#2a2f36'); // compact bullpup body
      grid.rect(21, 13, 5, 2, '#22262a'); // top barrel
      grid.rect(12, 16, 13, 3, '#464f57'); // twin mag tubes
      grid.rect(14, 19, 3, 4, '#1e2226'); // grip
      grid.rect(9, 10, 8, 2, '#9aa5b1'); // pic rail
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_1911_45_acp') {
      grid.colors.fill(null);
      grid.rect(8, 10, 16, 5, '#3a4147'); // flat-top blued slide
      grid.rect(19, 11, 5, 2, '#22262a');
      grid.rect(9, 15, 5, 9, '#7a4b2a'); // walnut grip panels
      grid.rect(14, 15, 4, 3, '#464f57'); // trigger guard
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_deagle_50_ae') {
      grid.colors.fill(null);
      grid.rect(6, 8, 20, 7, '#b8c4cf'); // brushed stainless massive slide
      grid.rect(8, 10, 16, 2, '#dce4eb');
      grid.rect(7, 15, 6, 10, '#262b30'); // wide grip
      grid.rect(13, 15, 5, 4, '#8c96a0');
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_mac10_9mm_machine') {
      grid.colors.fill(null);
      grid.rect(8, 10, 13, 7, '#262b30'); // chunky sheet-metal box
      grid.rect(21, 12, 6, 3, '#3a4147'); // threaded barrel stub
      grid.rect(12, 17, 4, 9, '#3a4147'); // long extended 9mm stick
      grid.rect(5, 11, 3, 2, '#9aa5b1'); // wire pull loop
      grid.applyOutline('#111418');
      return;
    }
    if (v === 'wpn_crossbow_tactical') {
      grid.colors.fill(null);
      grid.rect(3, 14, 16, 4, '#4b573b'); // olive tactical stock
      grid.rect(12, 12, 14, 3, '#262b30'); // flight rail
      grid.line(23, 6, 27, 13, '#3a4147', 2); // upper limb
      grid.line(23, 21, 27, 14, '#3a4147', 2); // lower limb
      grid.line(23, 6, 23, 21, '#d9cfc2', 1); // bowstring
      grid.rect(14, 13, 15, 1, '#c7a24f'); // bolt
      grid.rect(11, 9, 6, 3, '#1e2226'); // scope
      grid.applyOutline('#111418');
      return;
    }

    // Distinct color/finish details for all 22 existing wpn_*_std firearms & worn variants
    const h = hashVariant(v);
    if (v.includes('stainless') || v.includes('summit') || v.includes('apex') || v.includes('scout_m14')) {
      grid.rect(15, 13, 11, 2, '#b8c4cf'); // stainless barrel accent
    } else if (v.includes('ironwood') || v.includes('ranch_boss') || v.includes('drifter')) {
      grid.rect(10, 14, 6, 3, '#c7a24f'); // brass lever receiver accent
    } else if (v.includes('timberline') || v.includes('upland')) {
      grid.rect(4, 15, 8, 4, '#8c5d36'); // warm light walnut stock
    } else if (v.includes('marshal') || v.includes('guard_dmr') || v.includes('guard_sidearm')) {
      grid.rect(11, 13, 8, 2, '#4b573b'); // tactical olive accent
    } else if (v.includes('trailhawk') || v.includes('frontier_wheelgun')) {
      grid.rect(13, 12, 5, 4, '#d1dce6'); // chrome cylinder accent
    } else if (v.includes('sheriff_p22') || v.includes('deputy_p17')) {
      grid.rect(10, 11, 11, 2, v.includes('sheriff') ? '#6e7a85' : '#2a2f36'); // slide finish
    } else if (v.includes('wrn')) {
      grid.px(10 + (h % 8), 14, '#7d7368');
      grid.px(15 + (h % 7), 15, '#8c8379');
    } else if (v.includes('std')) {
      const accents = ['#c9a354', '#9aa5b1', '#7d5634', '#5c6b4d', '#b8764f'];
      grid.rect(11 + (h % 5), 14, 3, 2, accents[h % accents.length]);
    }
  }
}

export const ATTACHMENT_CATEGORY_ICON_URLS: Record<
  'optic' | 'muzzle' | 'underbarrel' | 'rail' | 'mag' | 'stock',
  string
> = {
  optic: '/assets/ui/att-optic.png',
  muzzle: '/assets/ui/att-muzzle.png',
  underbarrel: '/assets/ui/att-underbarrel.png',
  rail: '/assets/ui/att-rail.png',
  mag: '/assets/ui/att-mag.png',
  stock: '/assets/ui/att-stock.png',
};

const ATTACHMENT_KEY_TO_PNG: Record<string, string> = {
  att_optic: ATTACHMENT_CATEGORY_ICON_URLS.optic,
  att_muzzle: ATTACHMENT_CATEGORY_ICON_URLS.muzzle,
  att_underbarrel: ATTACHMENT_CATEGORY_ICON_URLS.underbarrel,
  att_rail: ATTACHMENT_CATEGORY_ICON_URLS.rail,
  att_mag: ATTACHMENT_CATEGORY_ICON_URLS.mag,
  att_stock: ATTACHMENT_CATEGORY_ICON_URLS.stock,
};

export function getItemIconUrl(target: ItemIconTarget | string, variantHint?: string): string {
  const key = resolveItemIconKey(target);
  const rawVariant =
    variantHint ??
    (typeof target === 'string'
      ? (target.startsWith('wpn_') || target.startsWith('opt_') || target.startsWith('muz_') || target.startsWith('und_') || target.startsWith('rail_') || target.startsWith('mag_') || target.startsWith('stk_') || target.startsWith('gear_') ? target : '')
      : target.attachmentId || target.gearId || target.weaponCode || target.code || target.id || '');
  const attPng = ATTACHMENT_KEY_TO_PNG[key];
  if (attPng && !rawVariant) return attPng;
  const cacheKey = rawVariant ? `${key}|${rawVariant}` : key;
  const cached = iconUrlCache.get(cacheKey);
  if (cached) return cached;
  const grid = drawSpritePixels(key);
  if (rawVariant && rawVariant !== key) {
    applyVariantOverlay(grid, key, rawVariant);
  }
  const url = grid.toDataUrl();
  iconUrlCache.set(cacheKey, url);
  return url;
}
