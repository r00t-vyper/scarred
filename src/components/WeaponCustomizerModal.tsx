import React from 'react';
import { Flashlight, Sliders, X } from 'lucide-react';
import {
  ATTACHMENT_SLOT_LABELS,
  ATTACHMENT_SLOTS,
  AttachmentSlot,
  EffectiveFirearmStats,
  WeaponAttachmentLoadout,
  getAttachmentDef,
  isAttachmentCompatible,
} from '../sim/attachments';
import { getCatalogItemByCode } from '../sim/catalog';
import { ATTACHMENT_CATEGORY_ICON_URLS } from '../sim/itemIcons';
import { HudSnapshot } from '../sim/uiTypes';

interface WeaponCustomizerModalProps {
  hud: HudSnapshot;
  effectiveStats: EffectiveFirearmStats | null;
  loadout: WeaponAttachmentLoadout;
  onEquipAttachment: (weaponCode: string, slot: AttachmentSlot, invSlotIdx: number) => void;
  onUnequipAttachment: (weaponCode: string, slot: AttachmentSlot) => void;
  onToggleWeaponLight: () => void;
  onClose: () => void;
}

export const WeaponCustomizerModal: React.FC<WeaponCustomizerModalProps> = ({
  hud,
  effectiveStats,
  loadout,
  onEquipAttachment,
  onUnequipAttachment,
  onToggleWeaponLight,
  onClose,
}) => {
  const [selectedSlot, setSelectedSlot] = React.useState<AttachmentSlot>('optic');
  const weaponCode = hud.weaponCode;
  const cat = weaponCode ? getCatalogItemByCode(weaponCode) : null;
  const base = cat?.firearm;

  if (!weaponCode || !base || !effectiveStats) return null;

  const compatibleInBag = hud.inventorySlots
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => {
      if (!item?.attachmentId) return false;
      const def = getAttachmentDef(item.attachmentId);
      return def !== null && def.slot === selectedSlot && isAttachmentCompatible(weaponCode, def.id);
    });

  const statRow = (label: string, val: string, deltaGood?: boolean, deltaText?: string) => (
    <div className="flex items-center justify-between gap-2 border-b border-[#3a3029] py-1.5 font-mono text-[10px]">
      <span className="shrink-0 text-[#a5988a]">{label}</span>
      <span className="flex items-center gap-1 whitespace-nowrap font-bold text-[#f2e8d9]">
        <span>{val}</span>
        {deltaText && (
          <span className={`text-[9px] ${deltaGood ? 'text-[#87d48c]' : 'text-[#e37d62]'}`}>
            {deltaText}
          </span>
        )}
      </span>
    </div>
  );

  const recoilPct = Math.round(((effectiveStats.recoilImpulseNs - base.recoilImpulseNs) / Math.max(0.1, base.recoilImpulseNs)) * 100);
  const spreadPct = Math.round(((effectiveStats.spreadRad - base.spreadRad) / Math.max(0.0001, base.spreadRad)) * 100);
  const velDiff = Math.round(effectiveStats.muzzleVelocityMs - base.muzzleVelocityMs);
  const magDiff = effectiveStats.magCapacity - base.magCapacity;
  const reloadPct = Math.round((effectiveStats.reloadSpeedMult - 1) * 100);
  const swayPct = Math.round(((effectiveStats.baseSway - base.baseSway) / Math.max(0.0001, base.baseSway)) * 100);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#090706]/82 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Weapon Field Customization"
        className="scarred-panel w-full max-w-3xl text-[#ebe2d3]"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3d332c] bg-[#14110f] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="scarred-tile-rust flex h-8 w-8 items-center justify-center">
              <Sliders className="h-4 w-4 text-[#fff3e2]" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold uppercase tracking-[0.14em] text-[#f5ebdc]">
                {hud.weaponName} · Field Mod Bench
              </h2>
              <p className="font-mono text-[10px] text-[#a69888]">
                {base.caliber} · {base.action.toUpperCase()} · Live 3D Attachments [V]
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {effectiveStats.hasFlashlight && (
              <button
                type="button"
                onClick={onToggleWeaponLight}
                className={`flex items-center gap-1 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                  hud.weaponLightOn
                    ? 'scarred-btn-rust text-[#fff5e8]'
                    : 'scarred-btn-iron text-[#c6b9ab]'
                }`}
              >
                <Flashlight className="h-3 w-3" />
                Rail Light {hud.weaponLightOn ? 'ON' : 'OFF'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="scarred-btn-steel flex items-center gap-1 px-3 py-1.5 font-mono text-[10px] font-bold uppercase text-[#f2ece0] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Close [V]
            </button>
          </div>
        </div>
        <div className="scarred-slash-bar w-full" />

        {/* Body */}
        <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-12">
          {/* Left: 6 Mount Sockets */}
          <div className="space-y-2 md:col-span-5">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#d97646]">
              Mount Sockets
            </div>
            {ATTACHMENT_SLOTS.map((slot) => {
              const equippedId = loadout[slot];
              const equippedDef = getAttachmentDef(equippedId);
              const isSelected = selectedSlot === slot;
              const bagCount = hud.inventorySlots.filter(
                (s) => s?.attachmentId && getAttachmentDef(s.attachmentId)?.slot === slot && isAttachmentCompatible(weaponCode, s.attachmentId),
              ).length;

              return (
                <div
                  key={slot}
                  className={`flex items-center justify-between gap-2 p-2 transition-colors ${
                    isSelected ? 'scarred-slot-active' : 'scarred-slot hover:border-[#8a6d56]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSlot(slot)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                  >
                    <div className="scarred-hud-plate flex h-10 w-10 shrink-0 items-center justify-center p-1">
                      <img
                        src={ATTACHMENT_CATEGORY_ICON_URLS[slot]}
                        alt={equippedDef ? equippedDef.name : ATTACHMENT_SLOT_LABELS[slot]}
                        className={`h-8 w-8 object-contain ${equippedDef ? 'opacity-100' : 'opacity-65'}`}
                        style={{ imageRendering: 'pixelated' }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="font-mono text-[9px] uppercase tracking-wider text-[#a5988a]">
                        {ATTACHMENT_SLOT_LABELS[slot]}
                        {bagCount > 0 && (
                          <span className="ml-1.5 text-[#87d48c]">· {bagCount} in bag</span>
                        )}
                      </div>
                      <div className="truncate font-mono text-xs font-bold text-[#f2e8d9]">
                        {equippedDef ? equippedDef.name : 'Stock / Empty'}
                      </div>
                    </div>
                  </button>
                  {equippedDef && (
                    <button
                      type="button"
                      onClick={() => onUnequipAttachment(weaponCode, slot)}
                      className="scarred-btn-iron shrink-0 px-2 py-1 font-mono text-[9px] font-bold uppercase text-[#f0aea3] cursor-pointer"
                    >
                      Detach
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Middle: Compatible Inventory Mods for Selected Slot */}
          <div className="flex flex-col md:col-span-4">
            <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-widest text-[#d97646]">
              Compatible {ATTACHMENT_SLOT_LABELS[selectedSlot]}s
            </div>
            <div className="scarred-hud-plate flex-1 space-y-2 p-2.5">
              {compatibleInBag.length === 0 ? (
                <div className="flex h-full min-h-[160px] flex-col items-center justify-center text-center font-mono text-[11px] text-[#9b8e80]">
                  <p>No compatible {ATTACHMENT_SLOT_LABELS[selectedSlot].toLowerCase()} in backpack.</p>
                  <p className="mt-1.5 text-[9px] text-[#786b5f]">
                    Loot gun shops, lockers &amp; raider caches — or craft improvised mods at a Smithing bench.
                  </p>
                </div>
              ) : (
                compatibleInBag.map(({ item, idx }) => {
                  const def = getAttachmentDef(item!.attachmentId)!;
                  return (
                    <button
                      key={`${item!.id}_${idx}`}
                      type="button"
                      onClick={() => onEquipAttachment(weaponCode, selectedSlot, idx)}
                      className="scarred-slot flex w-full items-start gap-2.5 p-2 text-left hover:border-[#d97646] cursor-pointer"
                    >
                      <div className="scarred-hud-plate flex h-9 w-9 shrink-0 items-center justify-center p-1">
                        <img
                          src={ATTACHMENT_CATEGORY_ICON_URLS[def.slot]}
                          alt={def.name}
                          className="h-7 w-7 object-contain"
                          style={{ imageRendering: 'pixelated' }}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate font-mono text-[11px] font-bold text-[#f2e8d9]">
                            {def.name}
                          </span>
                          <span className="scarred-btn-rust shrink-0 px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase text-[#fff5e8]">
                            Mount
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-[9px] leading-snug text-[#a5988a]">
                          {def.description}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Live Ballistics & Handling Telemetry */}
          <div className="md:col-span-3">
            <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-widest text-[#d97646]">
              Live Telemetry
            </div>
            <div className="scarred-hud-plate p-3">
              {statRow(
                'Optic',
                effectiveStats.scopeVisual === 'none'
                  ? 'Iron Sights'
                  : effectiveStats.scopeVisual.replace(/_/g, ' ').toUpperCase(),
              )}
              {statRow(
                'Recoil',
                `${effectiveStats.recoilImpulseNs.toFixed(1)} N·s`,
                recoilPct <= 0,
                recoilPct !== 0 ? `${recoilPct > 0 ? '+' : ''}${recoilPct}%` : undefined,
              )}
              {statRow(
                'Spread',
                `${(effectiveStats.spreadRad * 1000).toFixed(1)} mrad`,
                spreadPct <= 0,
                spreadPct !== 0 ? `${spreadPct > 0 ? '+' : ''}${spreadPct}%` : undefined,
              )}
              {statRow(
                'Velocity',
                `${Math.round(effectiveStats.muzzleVelocityMs)} m/s`,
                velDiff >= 0,
                velDiff !== 0 ? `${velDiff > 0 ? '+' : ''}${velDiff}` : undefined,
              )}
              {statRow(
                'Acoustic',
                effectiveStats.suppressed ? 'Suppressed' : 'Standard',
                effectiveStats.suppressed || effectiveStats.soundDbDelta < 0,
                effectiveStats.soundDbDelta !== 0
                  ? `${effectiveStats.soundDbDelta > 0 ? '+' : ''}${effectiveStats.soundDbDelta} dB`
                  : undefined,
              )}
              {statRow(
                'Magazine',
                `${effectiveStats.magCapacity} rds`,
                magDiff >= 0,
                magDiff !== 0 ? `${magDiff > 0 ? '+' : ''}${magDiff}` : undefined,
              )}
              {statRow(
                'Reload',
                reloadPct === 0 ? 'Base' : `${reloadPct > 0 ? '+' : ''}${reloadPct}% time`,
                reloadPct <= 0,
              )}
              {statRow(
                'Sway',
                swayPct === 0 ? '100%' : `${100 + swayPct}%`,
                swayPct <= 0,
              )}
              {statRow(
                'Weight',
                `${(cat.massKg + effectiveStats.extraWeightKg).toFixed(2)} kg`,
                effectiveStats.extraWeightKg <= 0,
              )}
              <div className="mt-2.5 flex flex-wrap gap-1">
                {effectiveStats.laserColor && (
                  <span className="scarred-btn-steel px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase text-[#9be89e]">
                    Laser
                  </span>
                )}
                {effectiveStats.hasFlashlight && (
                  <span className="scarred-btn-rust px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase text-[#ffe8b3]">
                    Light [L]
                  </span>
                )}
                {effectiveStats.hasRangefinder && (
                  <span className="scarred-btn-steel px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase text-[#9cdbf8]">
                    Rangefinder
                  </span>
                )}
                {effectiveStats.hasNightVision && (
                  <span className="scarred-btn-steel px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase text-[#87f2a8]">
                    NV Optic
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
