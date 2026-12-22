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
        <div className="mb-4 flex items-center justify-center px-3 py-1.5" style={{ background: 'radial-gradient(ellipse at center, rgba(10,8,6,0.75) 0%, rgba(10,8,6,0.22) 65%, transparent 100%)' }}>
          <img
            src="./assets/scarred-logo.png"
            alt="SCARRED"
            className="h-16 w-auto object-contain [image-rendering:pixelated]"
            style={{ filter: 'drop-shadow(0 3px 0 rgba(0,0,0,0.95)) drop-shadow(0 8px 18px rgba(0,0,0,0.92))' }}
          />
        </div>

        <div className="scarred-slash-bar mb-5 w-full" />

        <div className="mb-2 flex items-baseline justify-between gap-4 font-mono text-[11px]">
          <span className="font-bold uppercase tracking-[0.16em] text-[#d97646]">{loading.stage}</span>
          <span className="tabular-nums font-semibold text-[#ebe2d3]">{Math.round(loading.progress)}%</span>
        </div>

        <div className="scarred-bar-track h-4 w-full overflow-hidden p-[2px]">
          <div
            className="scarred-bar-fill-rust h-full origin-left transition-transform duration-150 ease-out"
            style={{ transform: `scaleX(${Math.max(0.02, Math.min(1, loading.progress / 100))})` }}
          />
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="font-mono text-[10px] text-[#a99c8e]">{loading.detail}</span>
          {onCancel && !loading.done && (
            <button
              type="button"
              onClick={onCancel}
              className="scarred-btn-steel px-3 py-1 font-mono text-[10px] font-bold uppercase cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
