import { useEffect, useRef, useState } from "react";
import { parseOptionalNumberInput } from "../lib/numberInput.js";

export interface NumericDraftFieldProps {
  readonly testId: string;
  readonly label: string;
  readonly unit?: string;
  readonly value: number | null;
  readonly nullable?: boolean;
  readonly commitNullOnBlank?: boolean;
  readonly positiveRequired?: boolean;
  readonly disabled?: boolean;
  readonly step?: string;
  readonly placeholder?: string;
  readonly externalError?: string;
  readonly infoHint?: string;
  readonly resetKey?: string;
  readonly onDraftErrorChange?: (fieldId: string, error: string | null) => void;
  readonly onCommit: (next: number | null) => void;
}

function formatCleanDraftNumber(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "";
  const raw = String(value);
  const dot = raw.indexOf(".");
  if (dot >= 0 && raw.length - dot - 1 > 6 && !raw.includes("e") && !raw.includes("E")) {
    return String(Number(value.toFixed(4)));
  }
  return raw;
}

export function NumericDraftField({
  testId,
  label,
  unit,
  value,
  nullable = false,
  commitNullOnBlank = false,
  positiveRequired = false,
  disabled = false,
  step = "any",
  placeholder,
  externalError,
  infoHint,
  resetKey,
  onDraftErrorChange,
  onCommit,
}: NumericDraftFieldProps) {
  const [draft, setDraft] = useState<string>(() => formatCleanDraftNumber(value));
  const [localError, setLocalError] = useState<string | null>(null);
  const prevResetKeyRef = useRef<string | undefined>(resetKey);

  useEffect(() => {
    const resetChanged = resetKey !== prevResetKeyRef.current;
    prevResetKeyRef.current = resetKey;
    setDraft(formatCleanDraftNumber(value));
    if (resetChanged || value !== null || nullable || disabled) {
      setLocalError(null);
      onDraftErrorChange?.(testId, null);
    }
  }, [value, disabled, nullable, resetKey, testId, onDraftErrorChange]);

  useEffect(() => {
    return () => {
      onDraftErrorChange?.(testId, null);
    };
  }, [testId, onDraftErrorChange]);

  const handleChange = (raw: string) => {
    setDraft(raw);
    const parsed = parseOptionalNumberInput(raw);
    if (parsed === null) {
      if (nullable && raw.trim() === "") {
        setLocalError(null);
        onDraftErrorChange?.(testId, null);
        onCommit(null);
        return;
      }
      if (commitNullOnBlank && raw.trim() === "") {
        onCommit(null);
      }
      const nextErr = positiveRequired
        ? "Valeur numérique > 0 requise (AG-03)."
        : "Valeur numérique requise (AG-04).";
      setLocalError(nextErr);
      onDraftErrorChange?.(testId, disabled ? null : nextErr);
      return;
    }
    if (positiveRequired && !(parsed > 0)) {
      const nextErr = "Doit être strictement positif (> 0).";
      setLocalError(nextErr);
      onDraftErrorChange?.(testId, disabled ? null : nextErr);
      return;
    }
    setLocalError(null);
    onDraftErrorChange?.(testId, null);
    onCommit(parsed);
  };

  const error = disabled ? externalError ?? null : (localError ?? externalError ?? null);

  return (
    <label className="spatial-field">
      <span className="spatial-field-label">
        <span>{label}</span>
        {unit && <span className="tabular-nums">{unit}</span>}
      </span>
      <input
        type="number"
        step={step}
        data-testid={testId}
        aria-label={label}
        aria-invalid={error ? "true" : "false"}
        disabled={disabled}
        placeholder={placeholder ?? (nullable ? "Optionnel [NV]" : undefined)}
        className="spatial-input"
        value={draft}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={() => {
          if (disabled) return;
          const parsed = parseOptionalNumberInput(draft);
          if (parsed === null && !nullable) {
            const nextErr = positiveRequired ? "Valeur > 0 requise (AG-03)." : "Champ requis.";
            setLocalError(nextErr);
            onDraftErrorChange?.(testId, nextErr);
          }
        }}
      />
      {error && (
        <span className="spatial-field-error" role="alert">
          {error}
        </span>
      )}
      {!error && infoHint && (
        <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
          {infoHint}
        </span>
      )}
    </label>
  );
}

export function ProbeCoordField({
  testId,
  errorKey,
  ariaLabel,
  value,
  minVal,
  maxVal,
  resetKey,
  onDraftErrorChange,
  onCommit,
}: {
  readonly testId: string;
  readonly errorKey: string;
  readonly ariaLabel: string;
  readonly value: number;
  readonly minVal: number;
  readonly maxVal: number;
  readonly resetKey?: string;
  readonly onDraftErrorChange?: (fieldId: string, error: string | null) => void;
  readonly onCommit: (val: number) => void;
}) {
  const [draft, setDraft] = useState<string>(() => String(value));
  const [invalid, setInvalid] = useState<boolean>(false);

  useEffect(() => {
    setDraft(String(value));
    setInvalid(false);
    onDraftErrorChange?.(errorKey, null);
  }, [value, resetKey, errorKey, onDraftErrorChange]);

  useEffect(() => {
    return () => {
      onDraftErrorChange?.(errorKey, null);
    };
  }, [errorKey, onDraftErrorChange]);

  return (
    <input
      type="number"
      step="0.01"
      data-testid={testId}
      aria-label={ariaLabel}
      aria-invalid={invalid ? "true" : "false"}
      className="spatial-input"
      value={draft}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const parsed = parseOptionalNumberInput(raw);
        if (parsed === null || parsed < minVal || parsed > maxVal) {
          setInvalid(true);
          onDraftErrorChange?.(
            errorKey,
            `${ariaLabel} doit être comprise entre ${minVal.toFixed(2)} et ${maxVal.toFixed(2)} m.`,
          );
          return;
        }
        setInvalid(false);
        onDraftErrorChange?.(errorKey, null);
        onCommit(parsed);
      }}
    />
  );
}
