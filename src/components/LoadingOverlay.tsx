import React from 'react';
import type { LoadingProgress } from '../sim/uiTypes';

interface LoadingOverlayProps {
  loading: LoadingProgress;
  onCancel?: () => void;
}

export const LoadingOverlay: React.FC<LoadingOverlayProps> = ({ loading, onCancel }) => {
  return (
    <div
      data-testid="loading-overlay"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0f0d0c] transition-opacity duration-500 ${
        loading.done ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div className="scarred-panel w-full max-w-md px-8 py-7">
        <div className="mb-4 flex items-center justify-center">
          <img
            src="/assets/aistudio/image_43bd31d3.png"
            alt="SCARRED"
            className="h-14 w-auto object-contain [image-rendering:pixelated] drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]"
          />
        </div>

        <div className="scarred-slash-bar mb-5 w-full" />

        <div className="mb-2 flex items-baseline justify-between gap-4 font-mono text-[11px]">
          <span className="font-bold uppercase tracking-[0.16em] text-[#d97646]">{loading.stage}</span>
          <span className="tabular-nums font-semibold text-[#ebe2d3]">{Math.round(loading.progress)}%</span>
        </div>

        <div className="h-2.5 w-full overflow-hidden rounded-[2px] border border-[#4a3b30] bg-[#14110f] p-[1px]">
          <div
            className="h-full origin-left bg-gradient-to-r from-[#8f2419] via-[#b84a22] to-[#d97646] transition-transform duration-150 ease-out"
            style={{ transform: `scaleX(${Math.max(0.02, Math.min(1, loading.progress / 100))})` }}
          />
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="font-mono text-[10px] text-[#8f8479]">{loading.detail}</span>
          {onCancel && !loading.done && (
            <button
              type="button"
              onClick={onCancel}
              className="scarred-bevel-btn px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-[#c7bbb0] cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
