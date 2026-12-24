interface ResetModalProps {
  onCancel: () => void;
  onConfirm: () => void;
}

export function ResetModal({ onCancel, onConfirm }: ResetModalProps) {
  return (
    <div
      data-testid="reset-confirm-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="hud-glass w-full max-w-sm rounded-3xl p-5 text-[#f3ead8]">
        <h2 id="reset-modal-title" className="font-sketch text-lg font-semibold text-[#f6d178]">
          Reset Terrarium World?
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-[#f3ead8]/80">
          This clears all saved lineages, discovered Knowledge Seeds, and erected plateau structures, restarting with fresh Generation-0 oval prototypes.
        </p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-white/15 bg-white/5 text-xs font-semibold text-[#f3ead8] hover:bg-white/10"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="confirm-reset-btn"
            onClick={onConfirm}
            className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl bg-[#d46f6f] text-xs font-semibold text-white hover:bg-[#e07d7d]"
          >
            Reset World
          </button>
        </div>
      </div>
    </div>
  );
}
