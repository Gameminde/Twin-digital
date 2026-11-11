import { useEffect, useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { GripHorizontal } from "lucide-react";

export const GRAPHS_MIN_PX = 120;
export const GRAPHS_MAX_PX = 420;
const KEY_STEP_PX = 16;
const KEY_STEP_LARGE_PX = 64;

/**
 * Keyboard-operable splitter for the traces row.
 *
 * It was a `<button>` that only responded to `pointerdown`, so the graph height was
 * unreachable without a mouse. `role="separator"` with `aria-valuenow` is the pattern
 * that both describes the control and makes arrow keys the expected interaction.
 */
export function GraphsSplitter({ height, onHeightChange }: { height: number; onHeightChange: (next: number) => void }) {
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      onHeightChange(clamp(drag.startHeight + (drag.startY - event.clientY)));
    };
    const stop = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, [onHeightChange]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = { startY: event.clientY, startHeight: height };
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Up grows the traces row, because the row is anchored to the bottom of the screen:
    // dragging the handle up is what makes it taller, so the key must agree with the drag.
    const step = event.shiftKey ? KEY_STEP_LARGE_PX : KEY_STEP_PX;
    const next = event.key === "ArrowUp"
      ? height + step
      : event.key === "ArrowDown"
        ? height - step
        : event.key === "Home"
          ? GRAPHS_MIN_PX
          : event.key === "End"
            ? GRAPHS_MAX_PX
            : null;
    if (next === null) return;
    event.preventDefault();
    onHeightChange(clamp(next));
  };

  return (
    <div
      className="panel-resize-handle"
      role="separator"
      tabIndex={0}
      aria-label="Traces panel height"
      aria-orientation="horizontal"
      aria-valuenow={Math.round(height)}
      aria-valuemin={GRAPHS_MIN_PX}
      aria-valuemax={GRAPHS_MAX_PX}
      aria-valuetext={`${Math.round(height)} pixels`}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      title="Drag, or focus and use the arrow keys, to resize the traces"
    >
      <GripHorizontal size={13} aria-hidden />
      <span>Traces height</span>
    </div>
  );
}

function clamp(value: number): number {
  return Math.max(GRAPHS_MIN_PX, Math.min(GRAPHS_MAX_PX, Math.round(value)));
}
