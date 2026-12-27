export interface MusicSettings {
  /** 0–100 */
  volume: number;
  /** Người dùng có muốn nghe nhạc không (khác với nhạc có đang kêu không). */
  enabled: boolean;
}

export const STORAGE_KEY = "horoscope:music";
export const DEFAULT_SETTINGS: MusicSettings = { volume: 50, enabled: true };
const SERVER_SNAPSHOT: MusicSettings = { ...DEFAULT_SETTINGS, enabled: false };

const clampVolume = (volume: number) => Math.min(100, Math.max(0, volume));

/**
 * Cài đặt khi mở trang: chỉ nhớ người dùng có tắt nhạc không,
 * còn âm lượng luôn bắt đầu ở mức mặc định.
 */
export function parseSettings(raw: string | null): MusicSettings {
  let data: { enabled?: unknown } | null = null;
  try {
    data = JSON.parse(raw ?? "null");
  } catch {
    // Dữ liệu hỏng: coi như chưa lưu gì.
  }
  const enabled = data?.enabled;
  return {
    ...DEFAULT_SETTINGS,
    ...(typeof enabled === "boolean" && { enabled }),
  };
}

/** Tai người nghe theo thang gần logarit, nên bình phương để thanh trượt đều tay hơn. */
export const volumeToGain = (volume: number) => (clampVolume(volume) / 100) ** 2;

/** Store nhỏ dùng với useSyncExternalStore, tự lưu việc bật/tắt vào localStorage. */
export function createMusicStore() {
  let settings: MusicSettings | null = null;
  const listeners = new Set<() => void>();

  const getSnapshot = () => {
    if (!settings) {
      let raw: string | null = null;
      try {
        raw = localStorage.getItem(STORAGE_KEY);
      } catch {
        // Trình duyệt chặn localStorage: dùng mặc định.
      }
      settings = parseSettings(raw);
    }
    return settings;
  };

  return {
    getSnapshot,
    // Server không biết người dùng đã lưu gì, nên để tắt cho tới khi trang sẵn sàng.
    getServerSnapshot: () => SERVER_SNAPSHOT,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(patch: Partial<MusicSettings>) {
      settings = { ...getSnapshot(), ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled: settings.enabled }));
      } catch {
        // Không lưu được thì cài đặt vẫn có tác dụng trong phiên này.
      }
      listeners.forEach((listener) => listener());
    },
  };
}

export type MusicStore = ReturnType<typeof createMusicStore>;
export const musicStore = createMusicStore();
