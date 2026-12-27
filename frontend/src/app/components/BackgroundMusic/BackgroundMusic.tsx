"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createAmbientEngine, type AmbientEngine } from "./ambientEngine";
import { musicStore, type MusicStore } from "./musicSettings";
import styles from "./BackgroundMusic.module.css";

export const BackgroundMusic = ({ store = musicStore }: { store?: MusicStore }) => {
  const { volume, enabled } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
  const [playing, setPlaying] = useState(false);
  const engineRef = useRef<AmbientEngine | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const engine = createAmbientEngine(setPlaying);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
      setPlaying(false);
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    if (!enabled) engineRef.current?.stop();
  }, [enabled]);

  // Phát ngay khi vào web. Nếu trình duyệt chặn, thử lại ở lần tương tác đầu tiên.
  useEffect(() => {
    if (!enabled || playing) return;
    engineRef.current?.start();

    const unlock = (event: Event) => {
      // Nút nhạc tự xử lý, nếu không một cú bấm sẽ vừa bật vừa tắt.
      if (rootRef.current?.contains(event.target as Node)) return;
      engineRef.current?.start();
    };
    window.addEventListener("pointerup", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerup", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [enabled, playing]);

  const toggle = () => {
    store.update({ enabled: !playing });
    if (!playing) engineRef.current?.start();
  };

  const changeVolume = (value: number) => {
    store.update({ volume: value });
    if (enabled && !playing) engineRef.current?.start();
  };

  return (
    <div ref={rootRef} className={styles.player} role="group" aria-label="Nhạc nền">
      <button
        type="button"
        className={`${styles.toggle} ${enabled ? styles.pulsing : ""}`}
        onClick={toggle}
        aria-label={playing ? "Tắt nhạc nền" : "Bật nhạc nền"}
      >
        <span aria-hidden="true">{playing ? "🎵" : "🔇"}</span>
      </button>
      <input
        type="range"
        className={styles.slider}
        min={0}
        max={100}
        step={5}
        value={volume}
        onChange={(event) => changeVolume(Number(event.target.value))}
        aria-label="Âm lượng nhạc nền"
        aria-valuetext={`${volume}%`}
      />
      {enabled && !playing && <span className={styles.hint}>Chạm để bật nhạc</span>}
    </div>
  );
};
