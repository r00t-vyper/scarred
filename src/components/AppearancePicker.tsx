import React, { useMemo } from 'react';
import {
  FACE_PRESETS,
  HAIR_STYLE_OPTIONS,
  NATURAL_HAIR_COLORS,
  getFacePreset,
  renderAppearancePortraitDataUrl,
  type CharacterAppearance,
  type HairStyleId,
} from '../sim/appearance';
import { PLAYER_OUTFIT_COLORS } from '../sim/netProtocol';

interface AppearancePickerProps {
  appearance: CharacterAppearance;
  onChangeAppearance: (next: CharacterAppearance) => void;
  outfitHex: number;
  onChangeOutfitHex: (hex: number) => void;
  outfitLabel?: string;
}

export const AppearancePicker: React.FC<AppearancePickerProps> = ({
  appearance,
  onChangeAppearance,
  outfitHex,
  onChangeOutfitHex,
  outfitLabel = 'Base Shirt Dye',
}) => {
  const activePreset = getFacePreset(appearance.facePresetId);
  const malePresets = useMemo(() => FACE_PRESETS.filter((p) => p.gender === 'male'), []);
  const femalePresets = useMemo(() => FACE_PRESETS.filter((p) => p.gender === 'female'), []);

  const previewUrl = useMemo(
    () =>
      renderAppearancePortraitDataUrl(
        activePreset,
        appearance.hairStyleId,
        appearance.hairColorHex,
      ),
    [activePreset, appearance.hairStyleId, appearance.hairColorHex],
  );

  const selectPreset = (presetId: string) => {
    const p = getFacePreset(presetId);
    const defaultColor =
      NATURAL_HAIR_COLORS.find((c) => c.id === p.defaultHairColorId)?.hex ??
      appearance.hairColorHex;
    onChangeAppearance({
      facePresetId: p.id,
      hairStyleId: p.defaultHairStyle,
      hairColorHex: defaultColor,
    });
  };

  const renderPresetBtn = (p: (typeof FACE_PRESETS)[number]) => {
    const active = appearance.facePresetId === p.id;
    const defaultColor =
      NATURAL_HAIR_COLORS.find((c) => c.id === p.defaultHairColorId)?.hex ?? 0x332319;
    const thumb = renderAppearancePortraitDataUrl(p, p.defaultHairStyle, defaultColor);
    return (
      <button
        key={p.id}
        type="button"
        onClick={() => selectPreset(p.id)}
        title={`${p.name} (${p.gender === 'male' ? 'Male' : 'Female'})`}
        className={`flex flex-col items-center gap-0.5 rounded-[2px] border px-0.5 py-0.5 transition-colors cursor-pointer ${
          active
            ? 'border-[#f4e4bf] bg-[#2a1c15] ring-1 ring-[#d15a2d]'
            : 'border-[#3a3029] bg-[#0f0c0a] hover:border-[#6e5847]'
        }`}
      >
        {thumb && (
          <img
            src={thumb}
            alt={p.name}
            className="h-7 w-7 rounded-[1px] [image-rendering:pixelated]"
          />
        )}
        <span className="truncate max-w-full font-mono text-[8px] font-bold uppercase tracking-wide text-[#e5dac9]">
          {p.name}
        </span>
      </button>
    );
  };

  return (
    <div className="space-y-2 rounded-[2px] border border-[#3a3029] bg-[#14110f] p-2.5">
      {/* Header + Live Preview */}
      <div className="flex items-center gap-2.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[2px] border border-[#5c493b] bg-[#0a0807] p-0.5">
          {previewUrl && (
            <img
              src={previewUrl}
              alt={activePreset.name}
              className="h-full w-full [image-rendering:pixelated]"
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#d97646]">
            Appearance &middot; {activePreset.name}
          </div>
          <div className="mt-0.5 flex items-center gap-2 font-mono text-[9px] text-[#9d9286]">
            <span className="truncate">Face, neck &amp; hands matched.</span>
            <span className="inline-flex shrink-0 items-center gap-1 uppercase text-[#8f8479]">
              Skin
              <span
                className="inline-block h-3 w-3 rounded-[1px] border border-[#59493d]"
                style={{
                  backgroundColor: `#${activePreset.skinHex.toString(16).padStart(6, '0')}`,
                }}
              />
              Hair
              <span
                className="inline-block h-3 w-3 rounded-[1px] border border-[#59493d]"
                style={{
                  backgroundColor: `#${appearance.hairColorHex.toString(16).padStart(6, '0')}`,
                }}
              />
            </span>
          </div>
        </div>
      </div>

      {/* Male Presets */}
      <div>
        <div className="mb-0.5 font-mono text-[8.5px] font-bold uppercase tracking-wider text-[#9d9286]">
          Male Faces ({malePresets.length})
        </div>
        <div className="grid grid-cols-5 gap-1">{malePresets.map(renderPresetBtn)}</div>
      </div>

      {/* Female Presets */}
      <div>
        <div className="mb-0.5 font-mono text-[8.5px] font-bold uppercase tracking-wider text-[#9d9286]">
          Female Faces ({femalePresets.length})
        </div>
        <div className="grid grid-cols-5 gap-1">{femalePresets.map(renderPresetBtn)}</div>
      </div>

      {/* Hair Style & Natural Hair Color */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div>
          <div className="mb-0.5 font-mono text-[8.5px] font-bold uppercase tracking-wider text-[#9d9286]">
            Hair Style (No Hat)
          </div>
          <select
            aria-label="Hair Style"
            value={appearance.hairStyleId}
            onChange={(e) =>
              onChangeAppearance({
                ...appearance,
                hairStyleId: e.target.value as HairStyleId,
              })
            }
            className="w-full rounded-[2px] border border-[#473b32] bg-[#0e0c0b] px-2 py-1 font-mono text-[10.5px] text-[#ebe2d3] focus:border-[#b84a22] focus:outline-none"
          >
            {HAIR_STYLE_OPTIONS.map((hs) => (
              <option key={hs.id} value={hs.id}>
                {hs.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="mb-0.5 font-mono text-[8.5px] font-bold uppercase tracking-wider text-[#9d9286]">
            Natural Hair Color
          </div>
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            {NATURAL_HAIR_COLORS.map((hc) => {
              const active = appearance.hairColorHex === hc.hex;
              return (
                <button
                  key={hc.id}
                  type="button"
                  title={hc.label}
                  aria-label={`Hair color ${hc.label}`}
                  onClick={() => onChangeAppearance({ ...appearance, hairColorHex: hc.hex })}
                  className={`h-5 w-5 rounded-[1px] border cursor-pointer ${
                    active
                      ? 'scale-110 border-[#f4e4bf] ring-1 ring-[#d15a2d]'
                      : 'border-[#2d2520] hover:scale-105'
                  }`}
                  style={{ backgroundColor: hc.css }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Outfit Dye */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2d2520] pt-1.5">
        <span className="font-mono text-[8.5px] font-bold uppercase tracking-wider text-[#9d9286]">
          {outfitLabel}
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {PLAYER_OUTFIT_COLORS.map((c) => {
            const active = outfitHex === c.hex;
            return (
              <button
                key={c.id}
                type="button"
                title={c.label}
                aria-label={`${outfitLabel} ${c.label}`}
                onClick={() => onChangeOutfitHex(c.hex)}
                className={`h-4 w-4 rounded-[1px] border cursor-pointer ${
                  active
                    ? 'scale-110 border-[#f4e4bf] ring-1 ring-[#d15a2d]'
                    : 'border-[#2d2520] hover:scale-105'
                }`}
                style={{ backgroundColor: c.css }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};
