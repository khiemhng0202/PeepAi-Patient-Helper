import type { SensorHealth, SensorSample } from "@peep/types";
import { generateScenario, type GenOptions, type ScenarioName } from "./scenarios.ts";

export interface SensorSource {
  start(onSample: (s: SensorSample) => void, onHealth?: (h: SensorHealth) => void): void;
  stop(): void;
}

export interface SimOptions extends GenOptions {
  /** Replay speed. 1 = real time, >1 = faster. Tests use a large value. */
  speed?: number;
}

/**
 * Replays a generated scenario as a live stream. `disconnect` emits an offline
 * health event and no samples, which the device-health path turns into a
 * caregiver notification (a silent failure is the worst outcome).
 */
export class SimulatedSensorSource implements SensorSource {
  private scenario: ScenarioName;
  private opts: SimOptions;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(scenario: ScenarioName, opts: SimOptions = {}) {
    this.scenario = scenario;
    this.opts = opts;
  }

  start(onSample: (s: SensorSample) => void, onHealth?: (h: SensorHealth) => void): void {
    if (this.scenario === "disconnect") {
      onHealth?.({ connected: false, batteryPct: null, lastSampleT: null });
      return;
    }
    onHealth?.({ connected: true, batteryPct: null, lastSampleT: null });
    const samples = generateScenario(this.scenario, this.opts);
    const speed = this.opts.speed ?? 1;
    const t0 = samples[0]?.t ?? 0;
    let i = 0;
    const emitNext = () => {
      if (i >= samples.length) return;
      const s = samples[i]!;
      onSample(s);
      onHealth?.({ connected: true, batteryPct: null, lastSampleT: s.t });
      i++;
      if (i < samples.length) {
        const delay = Math.max(0, (samples[i]!.t - s.t) / speed);
        this.timer = setTimeout(emitNext, delay);
      }
    };
    void t0;
    emitNext();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

/**
 * Stub for a future ESP32 jaw sensor over Bluetooth Low Energy. Not implemented
 * in v1 (simulated data only). Documented expected wire format:
 *
 *   GATT service:        0x1810 (custom "PEEP sensor")
 *   Sample characteristic (notify): little-endian frame, 10 bytes
 *     [0..3]  uint32  deviceMs   device clock, ms since boot
 *     [4..5]  uint16  raw        12-bit ADC in high bits (0..4095)
 *     [6]     uint8   batteryPct 0..100
 *     [7]     uint8   flags      bit0 = saturated, bit1 = low battery
 *     [8..9]  uint16  seq        frame counter for loss detection
 *
 * The driver normalises `raw` to [0, 1] against the patient's calibration and
 * emits SensorSample { t: hostEpochMs, v }, so the detector stays unchanged.
 */
export class BleSensorSource implements SensorSource {
  start(): void {
    throw new Error("BleSensorSource is a v1 stub. Use SimulatedSensorSource until hardware lands.");
  }

  stop(): void {
    // no-op
  }
}
