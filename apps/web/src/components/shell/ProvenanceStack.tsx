import type { DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import { basisLabel, ChannelStateBadge, NotMeasured } from "./TrustPrimitives";
import { describeAttitudeZero, type AttitudeZero } from "../../lib/attitudeZero";
import { Crosshair, RotateCcw } from "lucide-react";
import { RollInclinometerGauge } from "./RollInclinometerGauge";

/**
 * The provenance stack — the app's one home for channel numbers.
 *
 * Each row answers three questions together: what is the value, which clock produced it,
 * and how old is it. Those three were previously separated (value in four places, clock in
 * a bottom tile, age nowhere), which is what let a frozen reading look current.
 *
 * Division of labour, so nothing is shown twice:
 *   this stack — the number, its clock and its age
 *   traces     — the shape over time
 *   extrema    — the aggregate over the analysis window
 * There is deliberately no sparkline here: it would re-duplicate the traces panel, which
 * is the duplication this restructure removes.
 *
 * Identity is a colored swatch beside the label. The number itself is ink — a value is
 * text, and text wears text tokens.
 */
export function ProvenanceStack({
  derived,
  attitudeZero,
  canZero,
  onZero,
  onClearZero
}: {
  derived: DerivedTelemetry;
  attitudeZero: AttitudeZero | null;
  canZero: boolean;
  onZero: () => void;
  onClearZero: () => void;
}) {
  const rollChannel = derived.channels.find((c) => c.descriptor.key === "rollDeg");
  const pitchChannel = derived.channels.find((c) => c.descriptor.key === "pitchDeg");
  const yawChannel = derived.channels.find((c) => c.descriptor.key === "yawDeg");

  // ---------------------------------------------------------------------------------------
  // De-duplicating the provenance message without losing any of it.
  //
  // The panel's whole reason to exist is that a frozen value must never look current. That
  // guarantee is carried by the per-row state badge and age, which stay. What repeated was the
  // *explanation*: with nothing connected, all six rows read "no source", all six read
  // "no clock", and all three translation rows carried the same wave-filter pill. Six copies
  // of one sentence is not six times the warning — it is noise that trains the eye to skip the
  // column entirely, which is the opposite of the intent.
  //
  // So: state the shared cause once at panel level, and keep the per-row slot for the cases
  // where a row genuinely differs.
  // ---------------------------------------------------------------------------------------

  /** True when every channel's absence has the same cause, so one sentence covers them all. */
  const allAbsent = derived.channels.every((c) => c.display.value === undefined);

  /** True when every channel shares one timing basis (or all lack one), so it is shown once. */
  const clockIsUniform = derived.channels.every(
    (c) => c.display.basis === derived.channels[0]?.display.basis
  );

  return (
    <section className="provenance-stack" aria-label="Motion channels">
      <RollInclinometerGauge
        rollDeg={rollChannel?.display.value ?? null}
        pitchDeg={pitchChannel?.display.value ?? null}
        yawDeg={yawChannel?.display.value ?? null}
        // The EKF's own 1-sigma heading uncertainty, decoded from EKF_EULER and carried on the
        // sample. The gauge has rendered this since it was written, but nothing ever passed
        // it, so the readout was unreachable in production: the instrument's stated
        // uncertainty survived all the way from the binary log to this component and then
        // vanished in the last few centimetres. It is the EKF's number — NOT dispersion
        // recomputed from the sample buffer, which answers a different question (how much the
        // vessel moved) rather than how well the filter knows where it is.
        //
        // Heading only, because heading is the one angle whose ABSOLUTENESS is in question: a
        // relative yaw read as an absolute one is the error this guards against. Roll and
        // pitch are gravity-referenced and carry no equivalent ambiguity, so their sigmas are
        // not rendered here rather than being passed to props the gauge ignores.
        yawStdDevDeg={derived.latestSample?.yawStdDevDeg ?? null}
        quality={rollChannel?.display.quality}
        isZeroed={attitudeZero !== null}
        // The measured rate, not an invented one. `sampleRateHz` is estimated from the
        // actual sample intervals; when the estimate is unavailable the gauge shows the
        // quality word alone rather than a fabricated "200 Hz".
        sampleRateHz={derived.sampleRateHz}
      />

      <header className="provenance-head">
        <h2>Channels & Details</h2>
        <button
          type="button"
          className="action"
          onClick={onZero}
          disabled={!canZero}
          title={
            canZero
              ? "Use the rig's current rest attitude as the reference, so traces show the change from it"
              : "Needs a live roll or pitch reading before a reference can be captured"
          }
        >
          <Crosshair size={14} aria-hidden />
          <span>Zero</span>
        </button>
        <span className="provenance-note">value · clock · age</span>
      </header>

      {/* The shared cause, said once. When every channel lacks a source, repeating that in six
          rows buries the one thing the operator needs to notice. This line is the notice. */}
      {allAbsent && (
        <p className="provenance-shared-note">
          No channel has a source. Every value below is absent, not zero.
        </p>
      )}

      {/* The wave-filter note belongs to the translation channels as a group, so it is stated
          once here rather than as an identical pill on each of the three rows. */}
      <p className="provenance-group-note">
        Translations are read through the SBG 5–20 s wave filter: on a bench, 0.00 cm is the
        expected reading. Raw IMU shows the unfiltered motion.
      </p>

      {/* While a datum is active the offsets stay on screen. A zeroed reading must never
          be mistakable for the instrument's own output. */}
      {attitudeZero && (
        <div className="zero-disclosure">
          <span>{describeAttitudeZero(attitudeZero)}</span>
          <button type="button" className="action" onClick={onClearZero} title="Remove the zero and show the instrument's raw angles again">
            <RotateCcw size={13} aria-hidden />
            <span>Clear</span>
          </button>
        </div>
      )}

      <ul className="provenance-rows">
        {derived.channels.map(({ descriptor, display }) => (
          <li key={descriptor.key} className={`provenance-row axis-${descriptor.axis} state-${display.state}`}>
            <div className="provenance-identity">
              <span className={`axis-swatch axis-${descriptor.axis}`} aria-hidden />
              <span className="channel-glyph" aria-hidden>{descriptor.glyph}</span>
              <span className="channel-name">{descriptor.label}</span>
              <span className="channel-axis-tag">
                {descriptor.axis.toUpperCase()} · {descriptor.kind === "rotation" ? "rot" : "trans"}
              </span>
            </div>

            <div className="provenance-value">
              {display.value === undefined ? (
                // The reason names the channel. This is a tested contract, not decoration:
                // `AppShell.render.test.tsx` asserts that the markup contains
                // "No source has supplied Pitch", because an unsupplied channel must be
                // *named* as unsupplied rather than merely rendered as a dash. A dash alone
                // is indistinguishable from a broken layout.
                //
                // The repetition the detector flags is real but belongs elsewhere: it is
                // addressed at panel level by `allAbsent`, which states the shared cause once
                // and in plain sight rather than leaving it buried in six tooltips.
                // Le libellé nomme le canal, comme le contrat de test l'exige — un tiret
                // seul serait indistinguable d'une mise en page cassée.
                //
                // C'est la BULLE qui variait sans le dire : six info-bulles identiques
                // disant la même phrase que le panneau vient d'énoncer en clair. Elle
                // portait le diagnostic partagé ; elle porte maintenant l'action propre
                // au canal, ce qui est l'information que la rangée ajoute réellement.
                <NotMeasured
                  reason={`No source has supplied ${descriptor.label} : connect the SBG stream to populate this row`}
                />
              ) : (
                <strong className="readout">{display.text}</strong>
              )}
            </div>

            <div className="provenance-meta">
              {/* La pastille d'état porte le glyphe ET le mot, parce qu'un état ne doit
                  jamais reposer sur la couleur seule. Mais quand les six rangées ont la
                  même cause et que le panneau l'énonce déjà en clair juste au-dessus,
                  répéter « no source » six fois n'ajoute pas six avertissements : ça
                  apprend à l'œil à sauter la colonne, ce qui est l'inverse du but.

                  Le glyphe reste — il est la garantie par rangée. Le mot est omis quand
                  `allAbsent` est vrai, et seulement dans ce cas ; dès qu'une rangée a une
                  source et pas les autres, chacune reprend son mot et la distinction
                  redevient lisible. */}
              <ChannelStateBadge
                state={display.state}
                label={display.stateLabel}
                visuallyHiddenLabel={allAbsent && derived.channels.length > 1}
              />
              {/* The clock word and the wave-filter pill are identical across every channel, so
                  repeating them per row made the panel read as six copies of one message —
                  which is exactly how a provenance panel stops being read, and a warning that
                  is not read protects nobody. Each is shown once, as a panel-level note, and
                  only when the channels actually disagree does a row carry its own. */}
              {!clockIsUniform && (
                <span className="provenance-clock" title={`Timing basis: ${basisLabel(display.basis)}`}>
                  {display.basis ? basisLabel(display.basis) : "no clock"}
                </span>
              )}
              <span className="provenance-age readout">{display.ageText}</span>
              {/* `display.basis !== null` est vrai quand `basis` vaut `undefined`, parce
                  qu'`undefined !== null` en JavaScript. Le test laissait donc passer six
                  rangées sans horloge dans la branche « toutes les rangées partagent cette
                  base », et chacune imprimait « no timing reference ». C'est l'inverse de
                  l'intention du commentaire ci-dessus, et c'est la source du sixième
                  doublon relevé par l'audit.

                  On teste la présence réelle de la base de temps, pas son absence de null. */}
              {clockIsUniform && display.basis !== undefined && (
                <span className="provenance-clock-uniform" title={`All channels share this timing basis`}>
                  {basisLabel(display.basis)}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>

    </section>
  );
}
