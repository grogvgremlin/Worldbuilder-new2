// A pop-up over the screen (clean-up, 20 Dec: the same frame was written out in every pop-up): a backdrop
// that closes it when tapped, the panel (taps inside stay inside) and its ✕. `className`: the panel's own
// look; `onClickCapture`: what the panel does first on any tap inside it (a menu closing after a choice).
import type { MouseEvent, ReactNode } from "react";

export function Popup({ onClose, className, onClickCapture, children }: { onClose: () => void; className?: string; onClickCapture?: (e: MouseEvent) => void; children: ReactNode }) {
  return (
    <div className="popup-back" onClick={onClose}>
      <div className={className ? `popup ${className}` : "popup"} onClick={(e) => e.stopPropagation()} onClickCapture={onClickCapture}>
        <button className="link popup-close" aria-label="Close" onClick={onClose}>✕</button>
        {children}
      </div>
    </div>
  );
}
