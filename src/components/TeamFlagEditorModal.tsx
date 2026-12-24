import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Flag, Paintbrush, PaintBucket, Trash2, Users, X } from 'lucide-react';
import {
  CustomTeamDef,
  EMBLEM_SIZE,
  createBlankEmblem16x16,
  createCustomTeam,
  createDefaultTeamEmblem,
  drawEmblem16x16ToCanvas,
} from '../sim/teams';

const PIXEL_PALETTE = [
  '#c85c28', '#e08242', '#e5b84b', '#52b85e', '#3c8c9e', '#3c68b8',
  '#8c4ba8', '#c84242', '#f4ead5', '#b8b0a4', '#5c544b', '#1b1815',
];

interface TeamFlagEditorModalProps {
  playerName: string;
  playerId: string;
  teams: CustomTeamDef[];
  activeTeamId: string | null;
  onCreateTeam: (team: CustomTeamDef) => void;
  onJoinTeam: (teamId: string | null) => void;
  onUpdateActiveTeam?: (team: CustomTeamDef) => void;
  onClose?: () => void;
  embedded?: boolean;
  variant?: 'default' | 'pda';
}

export const TeamFlagEditorModal: React.FC<TeamFlagEditorModalProps> = ({
  playerName,
  playerId,
  teams,
  activeTeamId,
  onCreateTeam,
  onJoinTeam,
  onUpdateActiveTeam,
  onClose,
  embedded = false,
  variant = 'default',
}) => {
  const isPda = variant === 'pda';
  const activeTeam = useMemo(
    () => teams.find((t) => t.id === activeTeamId) ?? null,
    [teams, activeTeamId],
  );
  const [teamName, setTeamName] = useState(activeTeam?.name ?? `${playerName || 'Frontier'} Crew`);
  const [primaryCss, setPrimaryCss] = useState(
    activeTeam ? `#${activeTeam.primaryHex.toString(16).padStart(6, '0')}` : '#c85c28',
  );
  const [secondaryCss, setSecondaryCss] = useState(
    activeTeam ? `#${activeTeam.secondaryHex.toString(16).padStart(6, '0')}` : '#f4ead5',
  );
  const [brushColor, setBrushColor] = useState('#f4ead5');
  const [tool, setTool] = useState<'brush' | 'eraser' | 'fill'>('brush');
  const [pixels, setPixels] = useState<string[]>(() =>
    activeTeam ? [...activeTeam.emblemPixels] : createDefaultTeamEmblem('#c85c28', '#f4ead5'),
  );
  const isDrawingRef = useRef(false);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = previewCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const pHex = parseInt(primaryCss.replace('#', ''), 16) || 0xc85c28;
    drawEmblem16x16ToCanvas(ctx, pixels, pHex, c.width);
  }, [pixels, primaryCss]);

  const applyPixel = (idx: number) => {
    if (tool === 'fill') {
      const target = pixels[idx];
      const replacement = brushColor;
      if (target === replacement) return;
      const next = [...pixels];
      const queue = [idx];
      const seen = new Set<number>([idx]);
      while (queue.length > 0) {
        const cur = queue.shift()!;
        if (next[cur] !== target) continue;
        next[cur] = replacement;
        const x = cur % EMBLEM_SIZE;
        const y = Math.floor(cur / EMBLEM_SIZE);
        if (x > 0 && !seen.has(cur - 1)) { seen.add(cur - 1); queue.push(cur - 1); }
        if (x < EMBLEM_SIZE - 1 && !seen.has(cur + 1)) { seen.add(cur + 1); queue.push(cur + 1); }
        if (y > 0 && !seen.has(cur - EMBLEM_SIZE)) { seen.add(cur - EMBLEM_SIZE); queue.push(cur - EMBLEM_SIZE); }
        if (y < EMBLEM_SIZE - 1 && !seen.has(cur + EMBLEM_SIZE)) { seen.add(cur + EMBLEM_SIZE); queue.push(cur + EMBLEM_SIZE); }
      }
      setPixels(next);
      return;
    }
    setPixels((prev) => {
      const next = [...prev];
      next[idx] = tool === 'eraser' ? '' : brushColor;
      return next;
    });
  };

  const handleSaveTeam = () => {
    const primaryHex = parseInt(primaryCss.replace('#', ''), 16) || 0xc85c28;
    const secondaryHex = parseInt(secondaryCss.replace('#', ''), 16) || 0xf4ead5;
    if (activeTeam && activeTeam.leaderId === playerId && onUpdateActiveTeam) {
      onUpdateActiveTeam({
        ...activeTeam,
        name: teamName.trim().slice(0, 24) || activeTeam.name,
        primaryHex,
        secondaryHex,
        emblemPixels: [...pixels],
      });
      return;
    }
    const created = createCustomTeam({
      name: teamName.trim() || `${playerName}'s Crew`,
      leaderId: playerId,
      leaderName: playerName || 'Survivor',
      primaryHex,
      secondaryHex,
      emblemPixels: [...pixels],
    });
    onCreateTeam(created);
  };

  const body = (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_240px]">
      {/* Left: 16x16 Pixel Emblem Editor */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTool('brush')}
              className={`${
                isPda
                  ? tool === 'brush'
                    ? 'pda-btn-crt text-[#ecfdf5]'
                    : 'pda-btn-steel text-[#c7d6cb]'
                  : `scarred-bevel-btn ${tool === 'brush' ? 'border-[#e08242] text-[#f5b47a]' : 'text-[#c9bfb2]'}`
              } flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] uppercase cursor-pointer`}
            >
              <Paintbrush className="h-3 w-3" /> Brush
            </button>
            <button
              type="button"
              onClick={() => setTool('fill')}
              className={`${
                isPda
                  ? tool === 'fill'
                    ? 'pda-btn-crt text-[#ecfdf5]'
                    : 'pda-btn-steel text-[#c7d6cb]'
                  : `scarred-bevel-btn ${tool === 'fill' ? 'border-[#e08242] text-[#f5b47a]' : 'text-[#c9bfb2]'}`
              } flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] uppercase cursor-pointer`}
            >
              <PaintBucket className="h-3 w-3" /> Fill
            </button>
            <button
              type="button"
              onClick={() => setTool('eraser')}
              className={`${
                isPda
                  ? tool === 'eraser'
                    ? 'pda-btn-crt text-[#ecfdf5]'
                    : 'pda-btn-steel text-[#c7d6cb]'
                  : `scarred-bevel-btn ${tool === 'eraser' ? 'border-[#e08242] text-[#f5b47a]' : 'text-[#c9bfb2]'}`
              } flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] uppercase cursor-pointer`}
            >
              <Eraser className="h-3 w-3" /> Erase
            </button>
            <button
              type="button"
              onClick={() => setPixels(createBlankEmblem16x16(''))}
              className={`${
                isPda
                  ? 'pda-btn-steel text-[#fca5a5]'
                  : 'scarred-bevel-btn text-[#d8948a]'
              } flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] uppercase cursor-pointer`}
            >
              <Trash2 className="h-3 w-3" /> Clear
            </button>
          </div>
          <div className="flex items-center gap-2 font-mono text-[10px] text-[#afa394]">
            <span>BG</span>
            <input
              type="color"
              value={primaryCss}
              onChange={(e) => setPrimaryCss(e.target.value)}
              className="h-6 w-8 cursor-pointer border border-[#4a4037] bg-transparent p-0"
            />
            <span>TRIM</span>
            <input
              type="color"
              value={secondaryCss}
              onChange={(e) => setSecondaryCss(e.target.value)}
              className="h-6 w-8 cursor-pointer border border-[#4a4037] bg-transparent p-0"
            />
          </div>
        </div>

        {/* 16x16 Pixel Grid */}
        <div
          className={`mx-auto grid w-full max-w-[300px] select-none p-1 ${
            isPda ? 'pda-crt-panel border border-[#2c7a4b]' : 'border-2 border-[#4d4238] bg-[#14110f]'
          }`}
          style={{
            gridTemplateColumns: `repeat(${EMBLEM_SIZE}, 1fr)`,
            aspectRatio: '1 / 1',
            touchAction: 'none',
          }}
          onPointerUp={() => { isDrawingRef.current = false; }}
          onPointerLeave={() => { isDrawingRef.current = false; }}
        >
          {pixels.map((col, idx) => (
            <div
              key={idx}
              onPointerDown={() => {
                isDrawingRef.current = true;
                applyPixel(idx);
              }}
              onPointerEnter={() => {
                if (isDrawingRef.current && tool !== 'fill') applyPixel(idx);
              }}
              className="cursor-crosshair border border-black/15"
              style={{ backgroundColor: col || primaryCss }}
            />
          ))}
        </div>

        {/* Palette */}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {PIXEL_PALETTE.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => { setBrushColor(hex); if (tool === 'eraser') setTool('brush'); }}
              className={`h-6 w-6 cursor-pointer border transition ${
                brushColor === hex && tool !== 'eraser' ? 'scale-110 border-[#fff3d6] ring-1 ring-[#e08242]' : 'border-[#3d342d]'
              }`}
              style={{ backgroundColor: hex }}
              title={hex}
            />
          ))}
          <input
            type="color"
            value={brushColor}
            onChange={(e) => { setBrushColor(e.target.value); if (tool === 'eraser') setTool('brush'); }}
            className="h-6 w-8 cursor-pointer border border-[#4a4037] bg-transparent p-0"
            title="Custom Color"
          />
        </div>
      </div>

      {/* Right: Team Info, Live Armband/Flag Preview & MP Teams List */}
      <div className="flex flex-col gap-3">
        <div className={isPda ? 'pda-crt-panel p-3' : 'border border-[#433930] bg-[#14110f] p-3'}>
          <div className={`mb-2 font-mono text-[10px] uppercase tracking-[0.14em] ${isPda ? 'text-[#86efac]' : 'text-[#b4a796]'}`}>
            Armband &amp; Flag Preview
          </div>
          <div className="flex items-center gap-3">
            <canvas
              ref={previewCanvasRef}
              width={64}
              height={64}
              className={`h-16 w-16 border ${isPda ? 'border-[#388c58]' : 'border-[#5a4d41]'}`}
              style={{ imageRendering: 'pixelated' }}
            />
            <div className={`flex flex-col gap-1 font-mono text-[9.5px] ${isPda ? 'text-[#9ae6b4]' : 'text-[#afa394]'}`}>
              <span>16×16 pixel logo</span>
              <span>Shown on external armband</span>
              <span>&amp; planted Territory Flags</span>
            </div>
          </div>
        </div>

        <div className={`flex flex-col gap-2 p-3 ${isPda ? 'pda-crt-panel' : 'border border-[#433930] bg-[#14110f]'}`}>
          <label className={`font-mono text-[10px] uppercase tracking-[0.14em] ${isPda ? 'text-[#86efac]' : 'text-[#b4a796]'}`}>
            Team Name
          </label>
          <input
            type="text"
            maxLength={24}
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            placeholder="Team name..."
            className={`px-2.5 py-1.5 font-mono text-xs outline-none ${
              isPda
                ? 'pda-steel-slot border border-[#2c7a4b] text-[#ecfdf5] focus:border-[#4ade80]'
                : 'border border-[#4c4136] bg-[#0e0c0a] text-[#f0e7d8] focus:border-[#e08242]'
            }`}
          />
          <button
            type="button"
            onClick={handleSaveTeam}
            className={`${
              isPda
                ? 'pda-btn-crt font-mono text-xs tracking-[0.14em]'
                : 'scarred-primary-btn font-display text-sm tracking-[0.16em]'
            } mt-1 flex items-center justify-center gap-1.5 py-2 font-bold uppercase cursor-pointer`}
          >
            <Flag className="h-3.5 w-3.5" />
            {activeTeam && activeTeam.leaderId === playerId ? 'Update Team' : 'Create Team'}
          </button>
        </div>

        <div className={`flex flex-1 flex-col gap-1.5 p-3 ${isPda ? 'pda-crt-panel' : 'border border-[#433930] bg-[#14110f]'}`}>
          <div className={`flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] ${isPda ? 'text-[#86efac]' : 'text-[#b4a796]'}`}>
            <span className="flex items-center gap-1"><Users className="h-3 w-3" /> Teams ({teams.length})</span>
            {activeTeamId && (
              <button
                type="button"
                onClick={() => onJoinTeam(null)}
                className="text-[#fca5a5] hover:underline cursor-pointer"
              >
                Leave
              </button>
            )}
          </div>
          <div className="max-h-36 space-y-1 overflow-y-auto scarred-scroll">
            {teams.length === 0 ? (
              <div className={`font-mono text-[10px] ${isPda ? 'text-[#6ec992]' : 'text-[#786f66]'}`}>
                No custom teams yet. Create one to become leader.
              </div>
            ) : (
              teams.map((t) => {
                const isMine = t.id === activeTeamId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onJoinTeam(t.id)}
                    className={`flex w-full items-center justify-between border px-2 py-1.5 text-left transition cursor-pointer ${
                      isPda
                        ? isMine
                          ? 'border-[#4ade80] bg-[#11331e] text-[#ecfdf5]'
                          : 'border-[#1d5434] bg-[#0a1c12] text-[#a7f3d0] hover:border-[#4ade80]'
                        : isMine
                          ? 'border-[#e08242] bg-[#2a1c14] text-[#fff2e3]'
                          : 'border-[#383028] bg-[#191512] text-[#d4cabd] hover:border-[#6e5e4e]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-3.5 w-3.5 shrink-0 border border-white/25"
                        style={{ backgroundColor: `#${t.primaryHex.toString(16).padStart(6, '0')}` }}
                      />
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[11px] font-bold uppercase tracking-[0.08em]">{t.name}</div>
                        <div className={`truncate font-mono text-[9px] ${isPda ? 'text-[#6ec992]' : 'text-[#9b8f82]'}`}>Lead: {t.leaderName}</div>
                      </div>
                    </div>
                    <span className={`shrink-0 font-mono text-[9px] uppercase ${isPda ? 'text-[#86efac]' : 'text-[#e09d68]'}`}>
                      {isMine ? 'Active' : 'Join'}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (embedded) return body;

  return (
    <div role="dialog" aria-modal="true" aria-label="Team Flag Editor" className="fixed inset-0 z-50 flex items-center justify-center bg-[#090706]/80 p-4">
      <div className="scarred-panel w-full max-w-2xl p-4 text-[#f0ebe2]">
        <div className="mb-3 flex items-center justify-between border-b border-[#3d332c] pb-2">
          <div className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-[#e08242]" />
            <h3 className="font-display text-lg font-bold uppercase tracking-[0.16em]">
              Team &amp; 16×16 Armband Editor
            </h3>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="scarred-bevel-btn flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] uppercase cursor-pointer"
            >
              <X className="h-3.5 w-3.5" /> Close
            </button>
          )}
        </div>
        {body}
      </div>
    </div>
  );
};
