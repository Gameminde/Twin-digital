import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { X } from "lucide-react";

/**
 * Slide-over panel for configuration.
 *
 * Hardware and physical setup used to be a fourth workspace, which meant the operator lost
 * sight of the live basin to change a draft figure. Configuration is a modal errand, not a
 * place, so it overlays the live view and returns focus where it came from.
 *
 * Focus is contained by wrapping Tab at the ends of the panel's own tabbable set — without
 * that, Tab walks into the live dashboard behind an `aria-modal` region, which is exactly
 * the state the attribute promises does not exist.
 */
export function SlideOver({
  open,
  title,
  description,
  onClose,
  panelClassName,
  children
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  panelClassName?: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Focus the panel itself rather than its first field: a form's first input is rarely
    // where the operator wants to start reading, and the heading is announced this way.
    panelRef.current?.focus();
    return () => restoreFocusRef.current?.focus();
  }, [open]);

  if (!open) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = tabbableWithin(panelRef.current);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panelRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="slide-over-scrim" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div
        className={`slide-over${panelClassName ? ` ${panelClassName}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="slide-over-title"
        aria-describedby={description ? "slide-over-description" : undefined}
        tabIndex={-1}
        ref={panelRef}
        onKeyDown={onKeyDown}
      >
        <header className="slide-over-head">
          <div>
            <h1 id="slide-over-title">{title}</h1>
            {description && <p id="slide-over-description">{description}</p>}
          </div>
          <button className="header-icon-btn" type="button" onClick={onClose} aria-label="Close">
            <X size={16} aria-hidden />
          </button>
        </header>
        <div className="slide-over-body">{children}</div>
      </div>
    </div>
  );
}

const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function tabbableWithin(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE)).filter(
    (element) => element.offsetWidth > 0 || element.offsetHeight > 0 || element === document.activeElement
  );
}
