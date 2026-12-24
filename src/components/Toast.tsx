interface ToastProps {
  message: string;
  tone?: 'info' | 'warning';
  onDismiss: () => void;
}

export function Toast({ message, tone = 'info', onDismiss }: ToastProps) {
  return (
    <div
      data-testid="app-toast"
      role="status"
      aria-live="polite"
      className={`hud-glass fixed inset-x-3 top-[68px] z-40 mx-auto flex max-w-md items-center justify-between gap-2 rounded-2xl px-3 py-2 text-xs sm:top-[64px] ${
        tone === 'warning' ? 'border-[#f6c768]/60 text-[#ffe8b3]' : 'border-[#6be5e8]/45 text-[#d9faff]'
      }`}
    >
      <span className="leading-snug">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl hover:bg-white/10"
      >
        ✕
      </button>
    </div>
  );
}
