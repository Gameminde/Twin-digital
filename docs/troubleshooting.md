# SBG Troubleshooting — V2

## sbgCenter does not auto-detect on RS232

If the Ekinox port is configured to output TSS1/NMEA instead of sbgECom, sbgCenter serial discovery may not see the binary protocol it expects. Verify the actual SBG output configuration rather than changing parser assumptions in the workstation.

## Heave direction looks reversed

1. Confirm which wire protocol is active.
2. TSS1 is normalized by V2 from its native `+UP` convention to application `+DOWN`.
3. For `$PASHR`, confirm the selected profile in **I/O & recording**. SBG and WASSP-compatible PASHR use opposite heave signs.
4. Perform a controlled physical up/down test. Never repair an apparent sign problem by flipping the Three.js axes; the canonical conversion belongs at the protocol boundary.

## Roll/pitch/heave briefly disappear when heading arrives

This was a V1 failure mode. V2 uses `MotionFusionEngine`; a heading-only HDT/PASHR observation must not zero unrelated channels. If this occurs after local modifications, run the fusion tests before field use.

## A value remains marked STALE

A channel is marked stale when it has not received a current measurement within the configured threshold (default 1500 ms). Check the actual output rate and which message contains that channel. Increasing the threshold can hide a missing stream, so diagnose the source before changing it.

## sbgECom is detected but no motion appears

V2 only publishes supported logs/channels when a complete frame passes CRC and the relevant SBG validity bits allow the measurement. Verify that `EKF_EULER (06)` and/or `SHIP_MOTION (09)` are enabled on the SBG at a suitable rate.

## Surge/sway/acceleration interpretation

For `SHIP_MOTION`, verify the SBG output monitoring point. Heave/vertical velocity follow the selected monitoring point; other ship-motion components have stricter validity requirements. Treat the SBG status bits and device configuration as part of the measurement, not optional metadata.

## Serial port access denied / locked

Close other applications using the same COM port (for example sbgCenter, PuTTY or TeraTerm), then reconnect. Only one process should own a normal serial port at a time.

## Ethernet connection issues

The agent binds its local control service to `127.0.0.1` by default. The SBG Ethernet target itself is configurable in the UI/configuration. Verify the PC adapter address/subnet and the actual device address before changing routes or disabling other interfaces.
