import { useRef, type KeyboardEvent } from "react";

/**
 * Workspace tabs with the ARIA tab pattern.
 *
 * The previous nav was a row of bare `<button>`s: no `role="tablist"`, no
 * `aria-selected`, no arrow-key navigation, so a screen reader announced four unrelated
 * buttons and a keyboard user had to tab through every one to reach the last.
 *
 * Four workspaces became three — hardware/setup is configuration, not monitoring, and
 * now opens as a slide-over from the header instead of replacing the live view.
 */
export type Workspace = "live" | "diagnostics" | "sessions";

export const WORKSPACES: readonly { id: Workspace; label: string }[] = [
  { id: "live", label: "Live" },
  { id: "diagnostics", label: "Diagnostics" },
  { id: "sessions", label: "Sessions" }
] as const;

export function WorkspaceTabs({ active, onChange }: { active: Workspace; onChange: (next: Workspace) => void }) {
  const listRef = useRef<HTMLDivElement | null>(null);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const jump = event.key === "Home" ? 0 : event.key === "End" ? WORKSPACES.length - 1 : null;
    if (delta === 0 && jump === null) return;
    event.preventDefault();

    const index = WORKSPACES.findIndex((workspace) => workspace.id === active);
    const nextIndex = jump ?? (index + delta + WORKSPACES.length) % WORKSPACES.length;
    const next = WORKSPACES[nextIndex];
    onChange(next.id);
    // Focus follows selection: with automatic activation the focused tab is always the
    // selected one, so moving focus is the whole interaction.
    listRef.current?.querySelector<HTMLButtonElement>(`#workspace-tab-${next.id}`)?.focus();
  };

  return (
    <div className="workspace-nav" role="tablist" aria-label="Workspace" ref={listRef} onKeyDown={onKeyDown}>
      {WORKSPACES.map((workspace) => {
        const selected = workspace.id === active;
        return (
          <button
            key={workspace.id}
            id={`workspace-tab-${workspace.id}`}
            role="tab"
            type="button"
            aria-selected={selected}
            aria-controls={`workspace-panel-${workspace.id}`}
            tabIndex={selected ? 0 : -1}
            className={selected ? "active" : ""}
            onClick={() => onChange(workspace.id)}
          >
            {workspace.label}
          </button>
        );
      })}
    </div>
  );
}
