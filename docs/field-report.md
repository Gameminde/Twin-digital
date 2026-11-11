# SBG Ekinox Field Investigation Report

## 1. Physical Device & Interface
- **Model:** SBG Systems Ekinox-A-G4A2
- **Main Connector:** `CA-AEK-MAIN-RS232-3M` + Ethernet breakout
- **Serial Host Interface:** FTDI USB-RS232 Adapter -> `COM4`
- **Ethernet Host Interface:** Link-local `169.254.92.69/16` on Ethernet adapter

## 2. Serial Port Analysis & Findings
- **Port:** `COM4`
- **Baud Rate:** `38400`, 8 Data Bits, Parity None, 1 Stop Bit (`38400 8N1`)
- **Observed Stream:** Clean ASCII TSS1 output (`:00FFF0  0000U 0013 -0035\r\n`)
- **Protocol Discovery:** `0` binary `0xFF 0x5A` frames observed.
- **Root Cause for sbgCenter RS232 Non-Detection:**
  sbgCenter sends binary configuration probes to identify the product model and firmware. Because the port is currently set to stream TSS1 ASCII sentences continuously, it does not reply to binary discovery queries.

## 3. Ethernet Verification
- **Web UI URL:** `http://169.254.92.68/`
- **Port:** 80 (HTTP)
- **Status:** HTTP 200 OK
- **Note:** HTTPS (`https://169.254.92.68/`) fails because TLS is not enabled on device web server.
