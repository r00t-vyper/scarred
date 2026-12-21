import React from 'react';
import { Crosshair, Flashlight, Sliders, X } from 'lucide-react';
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
import { getItemIconUrl } from '../sim/itemIcons';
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
    <div className="flex items-center justify-between border-b border-[#252d35] py-1 font-mono text-[11px]">
      <span className="text-[#8e9aa4]">{label}</span>
      <span className="flex items-center gap-1.5 font-bold text-[#efe6d8]">
        <span>{val}</span>
        {deltaText && (
          <span className={`text-[9px] ${deltaGood ? 'text-[#7fd184]' : 'text-[#e37d62]'}`}>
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
        className="w-full max-w-3xl border border-[#4d4036] bg-[#14110f] text-[#ebe2d3] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#3d332c] bg-[#1b1715] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Sliders className="h-4 w-4 text-[#d15a2d]" />
            <div>
              <h2 className="font-display text-base font-bold uppercase tracking-[0.14em] text-[#ebe2d3]">
                {hud.weaponName} · Field Mod Bench
              </h2>
              <p className="font-mono text-[10px] text-[#9b8d7d]">
                {base.caliber} · {base.action.toUpperCase()} · Live 3D Attachments [V]
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {effectiveStats.hasFlashlight && (
              <button
                type="button"
                onClick={onToggleWeaponLight}
                className={`flex items-center gap-1 border px-2.5 py-1 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                  hud.weaponLightOn
                    ? 'border-[#d15a2d] bg-[#362015] text-[#ffd484]'
                    : 'border-[#3d332c] bg-[#211c19] text-[#a69888]'
                }`}
              >
                <Flashlight className="h-3 w-3" />
                Rail Light {hud.weaponLightOn ? 'ON' : 'OFF'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1 border border-[#4d4036] bg-[#211c19] px-2.5 py-1 font-mono text-[10px] uppercase text-[#ebe2d3] hover:border-[#d15a2d] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Close [V]
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-12">
          {/* Left: 6 Mount Sockets */}
          <div className="space-y-2 md:col-span-5">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#9d9286]">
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
                  className={`flex items-center justify-between gap-2 border p-2 transition-colors ${
                    isSelected
                      ? 'border-[#e0ac5b] bg-[#1e1912]'
                      : 'border-[#2c353e] bg-[#131920] hover:border-[#4c5864]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSlot(slot)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#303a44] bg-[#0c1015]">
                      {equippedDef ? (
                        <img
                          src={getItemIconUrl({ attachmentId: equippedDef.id })}
                          alt={equippedDef.name}
                          className="h-7 w-7 object-contain"
                          style={{ imageRendering: 'pixelated' }}
                        />
                      ) : (
                        <Crosshair className="h-4 w-4 text-[#4a5560]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-mono text-[9px] uppercase tracking-wider text-[#8e9aa4]">
                        {ATTACHMENT_SLOT_LABELS[slot]}
                        {bagCount > 0 && (
                          <span className="ml-1.5 text-[#7fd184]">· {bagCount} in bag</span>
                        )}
                      </div>
                      <div className="truncate font-mono text-xs font-bold text-[#efe6d8]">
                        {equippedDef ? equippedDef.name : 'Stock / Empty'}
                      </div>
                    </div>
                  </button>
                  {equippedDef && (
                    <button
                      type="button"
                      onClick={() => onUnequipAttachment(weaponCode, slot)}
                      className="shrink-0 border border-[#5e3f3a] bg-[#2a1a18] px-2 py-1 font-mono text-[9px] uppercase text-[#f0aea3] hover:bg-[#3a2320] cursor-pointer"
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
            <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-widest text-[#9d9286]">
              Compatible {ATTACHMENT_SLOT_LABELS[selectedSlot]}s
            </div>
            <div className="flex-1 space-y-2 border border-[#28313a] bg-[#120f0d] p-2.5">
              {compatibleInBag.length === 0 ? (
                <div className="flex h-full min-h-[160px] flex-col items-center justify-center text-center font-mono text-[11px] text-[#6d7983]">
                  <p>No compatible {ATTACHMENT_SLOT_LABELS[selectedSlot].toLowerCase()} in backpack.</p>
                  <p className="mt-1.5 text-[9px] text-[#55606a]">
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
                      className="flex w-full items-start gap-2.5 border border-[#34404a] bg-[#141b22] p-2 text-left hover:border-[#e0ac5b] hover:bg-[#1f1c16] cursor-pointer"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#2e3842] bg-[#161311]">
                        <img
                          src={getItemIconUrl({ attachmentId: def.id })}
                          alt={def.name}
                          className="h-6 w-6 object-contain"
                          style={{ imageRendering: 'pixelated' }}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate font-mono text-[11px] font-bold text-[#efe6d8]">
                            {def.name}
                          </span>
                          <span className="shrink-0 font-mono text-[9px] uppercase text-[#7fd184]">
                            Mount
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[9px] leading-snug text-[#8e9aa4]">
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
            <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-widest text-[#9d9286]">
              Live Telemetry
            </div>
            <div className="border border-[#28313a] bg-[#120f0d] p-3">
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
                effectiveStats.suppressed ? `Suppressed (${effectiveStats.soundDbDelta} dB)` : 'Standard',
                effectiveStats.suppressed || effectiveStats.soundDbDelta < 0,
                !effectiveStats.suppressed && effectiveStats.soundDbDelta !== 0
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
                  <span className="border border-[#476b48] bg-[#162618] px-1.5 py-0.5 font-mono text-[8px] uppercase text-[#95e398]">
                    Laser
                  </span>
                )}
                {effectiveStats.hasFlashlight && (
                  <span className="border border-[#756235] bg-[#292112] px-1.5 py-0.5 font-mono text-[8px] uppercase text-[#f0cf7d]">
                    Light [L]
                  </span>
                )}
                {effectiveStats.hasRangefinder && (
                  <span className="border border-[#3d6473] bg-[#142329] px-1.5 py-0.5 font-mono text-[8px] uppercase text-[#8fd3f5]">
                    Rangefinder
                  </span>
                )}
                {effectiveStats.hasNightVision && (
                  <span className="border border-[#3b6e4c] bg-[#122618] px-1.5 py-0.5 font-mono text-[8px] uppercase text-[#7ef2a0]">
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
