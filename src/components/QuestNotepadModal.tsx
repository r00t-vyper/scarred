import React, { useState } from 'react';
import { BookOpen, Sprout, CheckCircle2, CircleDot, X } from 'lucide-react';
import { FRONTIER_PLANT_GUIDE, FrontierQuest } from '../sim/npcs';

interface QuestNotepadModalProps {
  quests: FrontierQuest[];
  onClose: () => void;
}

/**
 * SCARRED Field Journal & Dossier [J]
 * Tab 1: Active, Available & Completed Town Quests (Randy, Carol, Dale)
 * Tab 2: Native Plants & Fungi Field Guide
 */
export const QuestNotepadModal: React.FC<QuestNotepadModalProps> = ({ quests, onClose }) => {
  const [tab, setTab] = useState<'quests' | 'plants'>('quests');

  const activeQuests = quests.filter((q) => q.status === 'active');
  const completedQuests = quests.filter((q) => q.status === 'completed');
  const availableQuests = quests.filter((q) => q.status === 'available');

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#090706]/82 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Field Journal"
        className="scarred-panel flex max-h-[84vh] w-full max-w-3xl flex-col text-[#ebe2d3]"
      >
        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-[#3d332c] bg-[#14110f] px-5 py-3">
          <div className="flex items-center gap-2.5">
            <div className="scarred-tile-rust flex h-8 w-8 items-center justify-center">
              <BookOpen className="h-4 w-4 text-[#fff3e2]" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold uppercase tracking-[0.16em] text-[#f5ebdc]">
                Field Journal
              </h2>
              <p className="font-mono text-[10px] text-[#a5988a]">
                Townsfolk Assignments &amp; Native Flora Dossier
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="scarred-btn-steel flex items-center gap-1 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#f2ece0] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Close [J]
          </button>
        </div>
        <div className="scarred-slash-bar w-full" />

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-[#3d332c] bg-[#14110f] p-2">
          <button
            type="button"
            onClick={() => setTab('quests')}
            className={`flex items-center justify-center gap-2 py-2 font-mono text-xs font-bold uppercase tracking-wider cursor-pointer ${
              tab === 'quests'
                ? 'scarred-btn-rust text-[#fff5e8]'
                : 'scarred-btn-iron text-[#c6b9ab]'
            }`}
          >
            <CircleDot className="h-3.5 w-3.5" />
            Town Quests ({activeQuests.length} Active)
          </button>
          <button
            type="button"
            onClick={() => setTab('plants')}
            className={`flex items-center justify-center gap-2 py-2 font-mono text-xs font-bold uppercase tracking-wider cursor-pointer ${
              tab === 'plants'
                ? 'scarred-btn-rust text-[#fff5e8]'
                : 'scarred-btn-iron text-[#c6b9ab]'
            }`}
          >
            <Sprout className="h-3.5 w-3.5" />
            Native Plants &amp; Fungi ({FRONTIER_PLANT_GUIDE.length})
          </button>
        </div>

        {/* Body */}
        <div className="scarred-scroll flex-1 space-y-4 overflow-y-auto p-5">
          {tab === 'quests' ? (
            <>
              <div>
                <h3 className="mb-2 border-b border-[#3d332c] pb-1 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#d97646]">
                  Active Assignments
                </h3>
                {activeQuests.length === 0 ? (
                  <div className="scarred-hud-plate p-3.5 font-mono text-xs italic text-[#a5988a]">
                    No active assignments yet. Visit Randy, Carol, or Dale in Outpost Town and press [F] to talk.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {activeQuests.map((q) => {
                      const pct = Math.min(100, Math.round((q.currentCount / Math.max(1, q.targetCount)) * 100));
                      return (
                        <div key={q.id} className="scarred-hud-plate p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-base font-bold uppercase tracking-wider text-[#f5ebdc]">
                              {q.title}
                            </span>
                            <span className="scarred-btn-steel px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#f2ece0]">
                              {q.giverName}
                            </span>
                          </div>
                          <p className="mt-1 font-mono text-[11px] text-[#c7bbb0]">{q.objectiveText}</p>
                          <div className="scarred-bar-track mt-2.5 h-2.5 w-full overflow-hidden">
                            <div
                              className="scarred-bar-fill-rust h-full origin-left transition-transform"
                              style={{ transform: `scaleX(${Math.max(0.02, pct / 100)})` }}
                            />
                          </div>
                          <div className="mt-1.5 flex items-center justify-between font-mono-tabular text-[10px]">
                            <span className="font-bold text-[#8fd48c]">
                              Progress: {q.currentCount} / {q.targetCount}
                            </span>
                            <span className="text-[#d9a45f]">Reward: {q.rewardText}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {availableQuests.length > 0 && (
                <div>
                  <h3 className="mb-2 border-b border-[#3d332c] pb-1 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#d97646]">
                    Town Leads (Speak to NPCs)
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {availableQuests.map((q) => (
                      <div key={q.id} className="scarred-hud-plate flex flex-col justify-between p-4">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-display text-sm font-bold uppercase tracking-wider text-[#f2e8d9]">
                            {q.title}
                          </span>
                          <span className="font-mono text-[10px] font-bold uppercase text-[#d97646]">
                            {q.giverName}
                          </span>
                        </div>
                        <p className="mt-2 font-mono text-[11px] leading-relaxed text-[#bdb1a3]">
                          {q.summary}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {completedQuests.length > 0 && (
                <div>
                  <h3 className="mb-2 border-b border-[#3d332c] pb-1 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#8fd48c]">
                    Completed
                  </h3>
                  <div className="space-y-1.5">
                    {completedQuests.map((q) => (
                      <div
                        key={q.id}
                        className="scarred-tile-rust flex items-center justify-between px-3 py-2 font-mono text-xs text-[#e8f5dc]"
                      >
                        <span className="flex items-center gap-2 font-bold">
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#8fd48c]" />
                          {q.title}
                        </span>
                        <span className="text-[10px] text-[#c7bbb0]">{q.giverName}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-2.5">
              {FRONTIER_PLANT_GUIDE.map((plant) => (
                <div
                  key={plant.id}
                  className="scarred-hud-plate p-3.5"
                  style={{ borderLeftWidth: 4, borderLeftColor: plant.accentHex }}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-display text-base font-bold uppercase tracking-wider text-[#f5ebdc]">
                      {plant.name}
                    </span>
                    <span className="font-mono text-[10px] italic text-[#a5988a]">
                      {plant.latinName}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] text-[#d6cbbd]">
                    <strong className="text-[#e0a25e]">Habitat:</strong> {plant.habitat}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#b9d9b0]">
                    <strong className="text-[#87d48c]">Field Uses:</strong> {plant.uses}
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-[#e6988a]">
                    <strong>Caution:</strong> {plant.caution}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
