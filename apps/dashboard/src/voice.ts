// The browser's microphone and voice for the SmartBot box. Optional: without it the
// typed box works as before. Same behaviour as the app's voice.ts.

export type VoiceProblem = "denied" | "silent" | "offline" | "failed";

/* eslint-disable @typescript-eslint/no-explicit-any */
const Recognition: any = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null;
const LANG = "vi-VN";
export const canListen = !!Recognition;

export const PROBLEM: Record<VoiceProblem, string> = {
  denied: "Chưa dùng được micro. Cho phép micro trong cài đặt trình duyệt, hoặc gõ câu hỏi.",
  silent: "Chưa nghe thấy gì. Nói lại gần máy hơn, hoặc gõ câu hỏi.",
  offline: "Mất mạng nên chưa nghe được. Gõ câu hỏi giúp mình nha.",
  failed: "Chưa nghe được. Gõ câu hỏi giúp mình nha.",
};

/** Listen to one sentence. Resolves with the text ("" when stopped early); rejects with a VoiceProblem. */
export function listenOnce(onPartial: (text: string) => void): { done: Promise<string>; stop: () => void } {
  speechSynthesis?.cancel(); // never hear our own voice
  let rec: any = null;
  let stopped = false;
  const done = (async () => {
    let local = false;
    try {
      local = (await Recognition.available?.({ langs: [LANG], processLocally: true })) === "available";
    } catch {
      /* older browsers cannot say */
    }
    if (stopped) return "";
    return new Promise<string>((resolve, reject) => {
      rec = new Recognition();
      rec.lang = LANG;
      rec.interimResults = true;
      // Keep the sound on this device whenever the browser is able to.
      if (local) rec.processLocally = true;
      let heard = "";
      let problem: VoiceProblem | null = null;
      const timer = setTimeout(() => rec.stop(), 10_000);
      rec.onresult = (e: any) => {
        const r = e.results[e.results.length - 1];
        heard = String(r[0].transcript).trim();
        onPartial(heard);
        if (r.isFinal) rec.stop();
      };
      rec.onerror = (e: any) => {
        problem = ["not-allowed", "service-not-allowed", "audio-capture"].includes(e.error) ? "denied" : e.error === "network" ? "offline" : e.error === "no-speech" ? "silent" : "failed";
      };
      rec.onend = () => {
        clearTimeout(timer);
        if (heard || stopped) resolve(heard);
        else reject(problem ?? "silent");
      };
      try {
        rec.start();
      } catch {
        clearTimeout(timer);
        reject("failed" as VoiceProblem);
      }
    });
  })();
  return {
    done,
    stop: () => {
      stopped = true;
      try {
        rec?.stop();
      } catch {
        /* already stopped */
      }
    },
  };
}
