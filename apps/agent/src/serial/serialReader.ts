import { EventEmitter } from "node:events";
import { performance } from "node:perf_hooks";
import { SerialPort } from "serialport";

export interface SerialSettings {
  port: string;
  baudRate: number;
  dataBits?: 7 | 8;
  parity?: "none" | "even" | "odd";
  stopBits?: 1 | 2;
}

export interface SerialChunk {
  /** Monotonic sequence assigned by this reader instance. */
  sequence: number;
  /** Host wall-clock receive time. */
  timestampMs: number;
  /** Host monotonic receive time for reliable interval calculations. */
  monotonicMs: number;
  bytes: Uint8Array;
}

export interface ISerialReader extends EventEmitter {
  isOpen: boolean;
  settings?: SerialSettings;
  open(settings: SerialSettings): Promise<void>;
  close(): Promise<void>;
  write(data: Uint8Array | string): Promise<void>;
}

export class NodeSerialReader extends EventEmitter implements ISerialReader {
  private port?: SerialPort;
  private isOpening = false;
  private openPromise?: Promise<void>;
  public settings?: SerialSettings;
  private chunkSequence = 0;

  get isOpen(): boolean {
    return !!this.port?.isOpen;
  }

  async open(settings: SerialSettings): Promise<void> {
    if (this.port?.isOpen) {
      if (
        this.settings?.port === settings.port &&
        this.settings?.baudRate === settings.baudRate &&
        this.settings?.dataBits === settings.dataBits &&
        this.settings?.parity === settings.parity &&
        this.settings?.stopBits === settings.stopBits
      ) {
        return;
      }
      await this.close();
    }

    this.settings = settings;
    this.chunkSequence = 0;
    this.isOpening = true;

    this.openPromise = new Promise((resolve, reject) => {
      try {
        this.port = new SerialPort({
          path: settings.port,
          baudRate: settings.baudRate,
          dataBits: (settings.dataBits ?? 8) as 5 | 6 | 7 | 8,
          parity: settings.parity ?? "none",
          stopBits: (settings.stopBits ?? 1) as 1 | 1.5 | 2,
          autoOpen: false
        });

        this.port.on("open", () => {
          this.isOpening = false;
          this.emit("open");
          resolve();
        });

        this.port.on("data", (buffer: Buffer) => {
          const chunk: SerialChunk = {
            sequence: this.chunkSequence++,
            timestampMs: Date.now(),
            monotonicMs: performance.now(),
            bytes: new Uint8Array(buffer)
          };
          this.emit("chunk", chunk);
        });

        this.port.on("error", (err: Error) => {
          this.isOpening = false;
          this.emit("error", err);
        });

        this.port.on("close", () => {
          this.isOpening = false;
          this.emit("close");
        });

        this.port.open((err) => {
          if (err) {
            this.isOpening = false;
            reject(err);
          }
        });
      } catch (err) {
        this.isOpening = false;
        reject(err);
      }
    });

    return this.openPromise;
  }

  async close(): Promise<void> {
    if (this.isOpening && this.openPromise) {
      try {
        await this.openPromise;
      } catch {
        return;
      }
    }

    if (!this.port || !this.port.isOpen) return;

    return new Promise((resolve) => {
      this.port?.close(() => resolve());
    });
  }

  async write(data: Uint8Array | string): Promise<void> {
    if (!this.port || !this.port.isOpen) {
      throw new Error("Serial port not open for write");
    }

    return new Promise((resolve, reject) => {
      this.port?.write(data, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
}
