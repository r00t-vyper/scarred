/**
 * Centralized Keyboard & Mouse Keybindings + Complete XInput Mapping Metadata
 * Pure, decoupled module safe for unit testing and browser persistence.
 */

export type KeybindActionId =
  | 'moveForward'
  | 'moveBack'
  | 'moveLeft'
  | 'moveRight'
  | 'jump'
  | 'sprint'
  | 'crouch'
  | 'prone'
  | 'leanLeft'
  | 'leanRight'
  | 'interact'
  | 'reload'
  | 'switchFireMode'
  | 'toggleNvg'
  | 'toggleThirdPerson'
  | 'toggleFreeCam'
  | 'toggleLight'
  | 'spotStructure'
  | 'toggleCustom'
  | 'buildShape'
  | 'ignite'
  | 'inventory'
  | 'map'
  | 'notepad'
  | 'pda'
  | 'blockPicker'
  | 'pause'
  | 'minimalHud'
  | 'perfOverlay'
  | 'fullscreen'
  | 'slot1'
  | 'slot2'
  | 'slot3'
  | 'slot4'
  | 'slot5'
  | 'slot6'
  | 'slot7'
  | 'slot8'
  | 'slot9';

export type KeybindMap = Record<KeybindActionId, string>;

export type KeybindCategory = 'movement' | 'combat' | 'menus' | 'hotbar';

export interface KeybindMeta {
  id: KeybindActionId;
  label: string;
  category: KeybindCategory;
  description: string;
}

export const KEYBIND_CATEGORIES: Array<{ id: KeybindCategory; label: string }> = [
  { id: 'movement', label: 'Movement & Stance' },
  { id: 'combat', label: 'Combat & Field Tools' },
  { id: 'menus', label: 'Menus & Overlays' },
  { id: 'hotbar', label: 'Hotbar Slots' },
];

export const KEYBIND_META: KeybindMeta[] = [
  // Movement & Stance
  { id: 'moveForward', label: 'Move Forward', category: 'movement', description: 'Walk or swim forward / paddle ahead.' },
  { id: 'moveBack', label: 'Move Backward', category: 'movement', description: 'Step backward / reverse watercraft.' },
  { id: 'moveLeft', label: 'Strafe Left', category: 'movement', description: 'Move left / steer left.' },
  { id: 'moveRight', label: 'Strafe Right', category: 'movement', description: 'Move right / steer right.' },
  { id: 'jump', label: 'Jump / Mantle', category: 'movement', description: 'Jump, mantle ledges, double-tap for flight.' },
  { id: 'sprint', label: 'Sprint', category: 'movement', description: 'Hold while moving forward to sprint.' },
  { id: 'crouch', label: 'Crouch (Toggle)', category: 'movement', description: 'Lower stance for stealth and stability.' },
  { id: 'prone', label: 'Prone (Toggle)', category: 'movement', description: 'Lie flat in tall cover or under hazards.' },
  { id: 'leanLeft', label: 'Lean Left', category: 'movement', description: 'Peek left around cover.' },
  { id: 'leanRight', label: 'Lean Right', category: 'movement', description: 'Peek right around cover.' },

  // Combat & Field Tools
  { id: 'interact', label: 'Interact / Loot', category: 'combat', description: 'Open doors, search crates, talk, mount.' },
  { id: 'reload', label: 'Reload Firearm', category: 'combat', description: 'Reload equipped weapon magazine.' },
  { id: 'switchFireMode', label: 'Switch Fire Mode', category: 'combat', description: 'Toggle Semi / Burst / Full-Auto (or [N] when no NVGs equipped).' },
  { id: 'toggleNvg', label: 'Toggle Night Vision', category: 'combat', description: 'Flip equipped PVS-31 Night Vision Goggles down/up.' },
  { id: 'toggleThirdPerson', label: '3rd-Person Camera', category: 'combat', description: 'Switch between First-Person and Over-the-Shoulder 3rd-Person.' },
  { id: 'toggleFreeCam', label: 'Free Orbit Cam', category: 'combat', description: 'Orbit freely around your character to inspect animations.' },
  { id: 'toggleLight', label: 'Toggle Light', category: 'combat', description: 'Switch headlamp, flashlight, or weapon light.' },
  { id: 'spotStructure', label: 'Spot Landmark', category: 'combat', description: 'Tag structure in crosshair on the map.' },
  { id: 'toggleCustom', label: 'Weapon Bench / Fly', category: 'combat', description: 'Customize gun attachments (or flight in Creative).' },
  { id: 'buildShape', label: 'Build Pattern / Pickup', category: 'combat', description: 'Cycle build shape or pick up aimed bedroll.' },
  { id: 'ignite', label: 'Ignite Timber', category: 'combat', description: 'Start fire on nearby dry wood or brush.' },

  // Menus & Overlays
  { id: 'inventory', label: 'Survival Kit', category: 'menus', description: 'Open Loadout, Skills, Workbench & Biometrics.' },
  { id: 'map', label: 'Sector Map', category: 'menus', description: 'Open topographic map & fast travel.' },
  { id: 'notepad', label: 'Field Notepad', category: 'menus', description: 'View quests and native plant guide.' },
  { id: 'pda', label: 'Field PDA', category: 'menus', description: 'Open or close the green phosphor Field PDA.' },
  { id: 'blockPicker', label: 'Item Browser', category: 'menus', description: 'Open Builder / Creative item catalog.' },
  { id: 'pause', label: 'Pause / Back', category: 'menus', description: 'Pause game or close active panel.' },
  { id: 'minimalHud', label: 'Toggle Minimal HUD', category: 'menus', description: 'Hide or show interface overlays.' },
  { id: 'perfOverlay', label: 'Perf Readout', category: 'menus', description: 'Toggle frame timing and chunk stats.' },
  { id: 'fullscreen', label: 'Toggle Fullscreen', category: 'menus', description: 'Enter or exit fullscreen display.' },

  // Hotbar
  { id: 'slot1', label: 'Hotbar Slot 1', category: 'hotbar', description: 'Equip slot 1.' },
  { id: 'slot2', label: 'Hotbar Slot 2', category: 'hotbar', description: 'Equip slot 2.' },
  { id: 'slot3', label: 'Hotbar Slot 3', category: 'hotbar', description: 'Equip slot 3.' },
  { id: 'slot4', label: 'Hotbar Slot 4', category: 'hotbar', description: 'Equip slot 4.' },
  { id: 'slot5', label: 'Hotbar Slot 5', category: 'hotbar', description: 'Equip slot 5.' },
  { id: 'slot6', label: 'Hotbar Slot 6', category: 'hotbar', description: 'Equip slot 6.' },
  { id: 'slot7', label: 'Hotbar Slot 7', category: 'hotbar', description: 'Equip slot 7.' },
  { id: 'slot8', label: 'Hotbar Slot 8', category: 'hotbar', description: 'Equip slot 8.' },
  { id: 'slot9', label: 'Hotbar Slot 9', category: 'hotbar', description: 'Equip slot 9.' },
];

export const DEFAULT_KEYBINDINGS: KeybindMap = {
  moveForward: 'KeyW',
  moveBack: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  crouch: 'KeyC',
  prone: 'KeyZ',
  leanLeft: 'KeyQ',
  leanRight: 'KeyE',
  interact: 'KeyF',
  reload: 'KeyR',
  switchFireMode: 'KeyH',
  toggleNvg: 'KeyN',
  toggleThirdPerson: 'F5',
  toggleFreeCam: 'F6',
  toggleLight: 'KeyL',
  spotStructure: 'KeyX',
  toggleCustom: 'KeyV',
  buildShape: 'KeyG',
  ignite: 'KeyK',
  inventory: 'Tab',
  map: 'KeyM',
  notepad: 'KeyJ',
  pda: 'KeyP',
  blockPicker: 'KeyB',
  pause: 'Escape',
  minimalHud: 'F1',
  perfOverlay: 'F3',
  fullscreen: 'F11',
  slot1: 'Digit1',
  slot2: 'Digit2',
  slot3: 'Digit3',
  slot4: 'Digit4',
  slot5: 'Digit5',
  slot6: 'Digit6',
  slot7: 'Digit7',
  slot8: 'Digit8',
  slot9: 'Digit9',
};

/** Resolve a partial saved keybinding map into a complete map with safe defaults. */
export function resolveKeybindings(saved?: Partial<KeybindMap> | null): KeybindMap {
  const out: KeybindMap = { ...DEFAULT_KEYBINDINGS };
  if (!saved) return out;
  for (const key of Object.keys(DEFAULT_KEYBINDINGS) as KeybindActionId[]) {
    const val = saved[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      out[key] = val.trim();
    }
  }
  return out;
}

/** Human-readable display label for a KeyboardEvent.code string or mouse token. */
export function formatKeyCode(code: string): string {
  if (!code) return 'Unbound';
  if (code.startsWith('Key')) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  const aliases: Record<string, string> = {
    Space: 'Space',
    ShiftLeft: 'L-Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl',
    ControlRight: 'R-Ctrl',
    AltLeft: 'L-Alt',
    AltRight: 'R-Alt',
    Tab: 'Tab',
    Escape: 'Esc',
    Enter: 'Enter',
    Backspace: 'Backspace',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    CapsLock: 'Caps',
  };
  return aliases[code] ?? code;
}

/** Returns all action IDs that share the same physical key code (conflicts). */
export function findKeyConflicts(bindings: KeybindMap): Map<KeybindActionId, KeybindActionId[]> {
  const byCode = new Map<string, KeybindActionId[]>();
  for (const id of Object.keys(bindings) as KeybindActionId[]) {
    const code = bindings[id];
    if (!code) continue;
    const list = byCode.get(code) ?? [];
    list.push(id);
    byCode.set(code, list);
  }
  const conflicts = new Map<KeybindActionId, KeybindActionId[]>();
  for (const [, list] of byCode) {
    if (list.length > 1) {
      for (const id of list) {
        conflicts.set(id, list.filter((other) => other !== id));
      }
    }
  }
  return conflicts;
}

/** Complete XInput / Standard Xbox Controller Layout (all 16 buttons + both sticks + triggers). */
export interface XInputBindingEntry {
  control: string;
  gameplay: string;
  menu: string;
  group: 'sticks' | 'triggers' | 'face' | 'dpad' | 'system';
}

export const XINPUT_BINDING_MAP: XInputBindingEntry[] = [
  { control: 'Left Stick', gameplay: 'Move / Strafe / Swim', menu: 'Navigate Focus', group: 'sticks' },
  { control: 'Right Stick', gameplay: 'Look / Aim Camera', menu: 'Scroll Lists', group: 'sticks' },
  { control: 'L3 (Stick Press)', gameplay: 'Sprint / Lean Left (w/ LT)', menu: '—', group: 'sticks' },
  { control: 'R3 (Stick Press)', gameplay: 'Quick Prone / Lean Right (w/ LT)', menu: '—', group: 'sticks' },
  { control: 'LT (Left Trigger)', gameplay: 'Aim Down Sights / Block / Place', menu: 'Page Up', group: 'triggers' },
  { control: 'RT (Right Trigger)', gameplay: 'Fire / Melee / Mine / Use', menu: 'Page Down', group: 'triggers' },
  { control: 'LB (Left Bumper)', gameplay: 'Previous Hotbar Slot', menu: 'Previous Tab', group: 'triggers' },
  { control: 'RB (Right Bumper)', gameplay: 'Next Hotbar Slot', menu: 'Next Tab', group: 'triggers' },
  { control: 'A Button', gameplay: 'Jump / Mantle / Dismount', menu: 'Confirm / Select', group: 'face' },
  { control: 'B Button', gameplay: 'Crouch (Toggle) / Cancel Search', menu: 'Back / Close Panel', group: 'face' },
  { control: 'X Button', gameplay: 'Interact / Loot / Reload', menu: 'Quick Action', group: 'face' },
  { control: 'Y Button', gameplay: 'Tap: Survival Kit · Hold: Toggle NVG', menu: 'Toggle Inventory', group: 'face' },
  { control: 'D-Pad Up', gameplay: 'Toggle Headlamp / Light', menu: 'Move Up', group: 'dpad' },
  { control: 'D-Pad Down', gameplay: 'Spot Landmark / Build Pattern', menu: 'Move Down', group: 'dpad' },
  { control: 'D-Pad Left', gameplay: 'Workbench & Crafting', menu: 'Move Left', group: 'dpad' },
  { control: 'D-Pad Right', gameplay: 'Item Browser / Notepad', menu: 'Move Right', group: 'dpad' },
  { control: 'View (Back)', gameplay: 'Sector Map', menu: 'Close Map', group: 'system' },
  { control: 'Menu (Start)', gameplay: 'Pause Menu', menu: 'Resume Game', group: 'system' },
];
