import { useEffect, useState } from "react";

// What the EEG view needs. There is no EEG endpoint yet, so the shape lives here
// and not in @peep/types; move it there once the backend sends it.

export type EegContact = "good" | "poor" | "off";

export interface EegChannel {
  /** Electrode name, 10-20 system. */
  name: string;
  contact: EegContact;
  /** Microvolts, oldest first. Same length and sample rate for every channel. */
  samples: number[];
}

export interface EegFrame {
  sampleRateHz: number;
  /** Time of the newest sample, epoch ms. */
  at: number;
  /** True for generated data. The view then says so; never set it to false for made-up data. */
  simulated: boolean;
  channels: EegChannel[];
}

/** "offline" keeps showing the last frame, marked as old. */
export type EegState = "loading" | "live" | "offline" | "error";

export interface EegFeed {
  state: EegState;
  frame: EegFrame | null;
}

const RATE = 128;
const SECONDS = 6;
const TICK_MS = 200;
const CHANNELS = ["Fp1", "Fp2", "T7", "T8"];

/**
 * Generated trace for building and showing the screen. It is a sum of waves, not
 * a recording and not modelled on any patient or condition.
 *
 * To connect a real sensor, return the same EegFeed from a hook that reads the
 * backend and use it in EegSection (EegMonitor.tsx). Nothing else changes.
 */
export function useSimulatedEeg(): EegFeed {
  const [at, setAt] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAt(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);
  return { state: "live", frame: simulate(at) };
}

function simulate(at: number): EegFrame {
  const last = Math.floor((at / 1000) * RATE);
  const count = RATE * SECONDS;
  return {
    sampleRateHz: RATE,
    at,
    simulated: true,
    channels: CHANNELS.map((name, c) => ({
      name,
      contact: "good",
      samples: Array.from({ length: count }, (_, i) => wave((last - count + 1 + i) / RATE, c)),
    })),
  };
}

function wave(t: number, c: number): number {
  const s = (hz: number, phase = 0) => Math.sin(2 * Math.PI * hz * t + phase + c * 1.7);
  return 13 * (0.65 + 0.35 * s(0.21)) * s(10.1 + c * 0.15) + 7 * s(5.7, 0.9) + 5 * s(1.3, 2) + 4 * s(19.3, 0.4) + 2.5 * s(31.7, 1.1);
}
