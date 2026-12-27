import { createAmbientMusic } from "./ambientMusic";
import { volumeToGain } from "./musicSettings";

export const FADE_SECONDS = 0.6;
const TICK_MS = 500;

/**
 * Điều khiển phát nhạc. onPlayingChange cho biết nhạc có THẬT SỰ đang kêu không,
 * vì trình duyệt có thể chặn cho tới khi người dùng tương tác với trang.
 */
export function createAmbientEngine(onPlayingChange: (playing: boolean) => void) {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let music: ReturnType<typeof createAmbientMusic> | null = null;
  let ticker: ReturnType<typeof setInterval> | undefined;
  let suspendTimer: ReturnType<typeof setTimeout> | undefined;
  let gain = 0;
  let wanted = false;
  let reported = false;

  const report = () => {
    const playing = wanted && ctx?.state === "running";
    if (playing !== reported) {
      reported = playing;
      onPlayingChange(playing);
    }
  };

  /** Đưa âm lượng tới đích một cách mượt, tránh tiếng lách tách. */
  const applyGain = (smoothing: number) => {
    if (ctx && master) {
      master.gain.setTargetAtTime(wanted ? gain : 0, ctx.currentTime, smoothing);
    }
  };

  const setup = () => {
    if (ctx || typeof AudioContext === "undefined") return;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    music = createAmbientMusic(ctx, master);
    ctx.addEventListener("statechange", report);
  };

  return {
    /** Gọi nhiều lần cũng được; nếu đang bị chặn, hãy gọi lại sau tương tác. */
    start() {
      setup();
      if (!ctx || !music) return;
      clearTimeout(suspendTimer);
      wanted = true;
      music.schedule();
      ticker ??= setInterval(() => music?.schedule(), TICK_MS);
      applyGain(0.8);
      if (ctx.state !== "running") void ctx.resume().catch(() => {});
      report();
    },

    stop() {
      if (!ctx || !wanted) return;
      wanted = false;
      clearInterval(ticker);
      ticker = undefined;
      applyGain(FADE_SECONDS / 5);
      suspendTimer = setTimeout(() => void ctx?.suspend(), FADE_SECONDS * 1000);
      report();
    },

    setVolume(volume: number) {
      gain = volumeToGain(volume);
      applyGain(0.05);
    },

    dispose() {
      clearInterval(ticker);
      clearTimeout(suspendTimer);
      ctx?.removeEventListener("statechange", report);
      void ctx?.close();
      ctx = master = music = null;
      wanted = false;
    },
  };
}

export type AmbientEngine = ReturnType<typeof createAmbientEngine>;
