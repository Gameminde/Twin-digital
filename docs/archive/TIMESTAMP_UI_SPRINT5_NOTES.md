# Sprint 5 notes

- Added normalized CSV columns: `timestampUtcIso`, `timestampUs`, `timestampSource`, `sampleSequence`.
- Start Recording is no longer blocked only because UTC is not precise; timestamp provenance is preserved instead.
- UTC quality degradation during a run now raises a warning instead of force-stopping the session.
- Improved 3D water/visual presentation and guarded visual zero capture.
- Added adjustable signals window handle in the live dashboard.
