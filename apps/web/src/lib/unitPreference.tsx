import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { type DistanceUnit } from "./units";

/**
 * Operator's display unit for translation channels.
 *
 * Kept in a context rather than threaded as props because the unit is read by a hook, a
 * table, a trace renderer and an extrema table — threading it through all of them is how
 * one of them silently keeps showing metres.
 *
 * SCOPE: presentation only. Metres remain the wire, buffer, arithmetic and CSV unit, and
 * `convertDistance` is the single place a factor of 100 is introduced. Recorded data is
 * unaffected by this preference, by construction.
 */
interface UnitPreferenceValue {
  distanceUnit: DistanceUnit;
  setDistanceUnit: (unit: DistanceUnit) => void;
}

const UnitPreferenceContext = createContext<UnitPreferenceValue | null>(null);

export function UnitPreferenceProvider({
  children,
  initial = "cm"
}: {
  children: ReactNode;
  initial?: DistanceUnit;
}) {
  const [distanceUnit, setDistanceUnit] = useState<DistanceUnit>(initial);
  const value = useMemo(() => ({ distanceUnit, setDistanceUnit }), [distanceUnit]);
  return <UnitPreferenceContext.Provider value={value}>{children}</UnitPreferenceContext.Provider>;
}

/**
 * The unit a component sees when no provider is mounted.
 *
 * Metres, because metres are the wire, buffer, arithmetic and CSV unit — the raw number.
 * Centimetres are a *presentation choice* the operator makes, so defaulting a provider-less
 * read to `cm` would apply a transformation that nobody selected, to a number that is
 * otherwise untouched. Every live consumer sits under the provider
 * (`main.tsx` mounts it at the root), so this value only ever appears in tests and in a
 * component rendered in isolation.
 */
const NO_PROVIDER_UNIT: DistanceUnit = "m";

/** Defaults to metres outside a provider, so the fallback is the untransformed number. */
export function useDistanceUnit(): DistanceUnit {
  return useContext(UnitPreferenceContext)?.distanceUnit ?? NO_PROVIDER_UNIT;
}

export function useUnitPreference(): UnitPreferenceValue {
  const context = useContext(UnitPreferenceContext);
  if (!context) return { distanceUnit: NO_PROVIDER_UNIT, setDistanceUnit: () => {} };
  return context;
}
