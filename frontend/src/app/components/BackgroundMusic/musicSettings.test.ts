import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  STORAGE_KEY,
  createMusicStore,
  parseSettings,
  volumeToGain,
} from "./musicSettings";

beforeEach(() => localStorage.clear());

describe("parseSettings", () => {
  it("S1: chưa lưu gì thì dùng mặc định", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("S2: nhớ việc đã tắt nhạc, còn âm lượng luôn về mặc định", () => {
    expect(parseSettings('{"volume":70,"enabled":false}')).toEqual({
      ...DEFAULT_SETTINGS,
      enabled: false,
    });
  });

  it.each(["không phải json", "null", "5", "[]", '{"volume":"to","enabled":"có"}'])(
    "S3: dữ liệu hỏng (%s) thì dùng mặc định",
    (raw) => {
      expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS);
    },
  );

});

describe("volumeToGain", () => {
  it.each([
    [-5, 0],
    [999, 1],
  ])("S4: âm lượng ngoài khoảng (%d) bị chặn ở %d", (volume, expected) => {
    expect(volumeToGain(volume)).toBe(expected);
  });

  it("S5: 0% là im lặng, 100% là to nhất", () => {
    expect(volumeToGain(0)).toBe(0);
    expect(volumeToGain(100)).toBe(1);
  });

  it("S6: tăng dần, và 50% nhỏ hơn một nửa để khớp với tai người", () => {
    expect(volumeToGain(20)).toBeLessThan(volumeToGain(40));
    expect(volumeToGain(50)).toBeLessThan(0.5);
  });
});

describe("createMusicStore", () => {
  it("S7: mở lại trang thì vẫn nhớ đã tắt, âm lượng về mặc định", () => {
    const store = createMusicStore();
    store.update({ volume: 80, enabled: false });
    expect(store.getSnapshot().volume).toBe(80);
    expect(createMusicStore().getSnapshot()).toEqual({ ...DEFAULT_SETTINGS, enabled: false });
  });

  it("S8: báo cho nơi đăng ký, và ngừng báo sau khi huỷ", () => {
    const store = createMusicStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.update({ enabled: false });
    unsubscribe();
    store.update({ enabled: true });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("S9: snapshot giữ nguyên tham chiếu khi không có thay đổi", () => {
    const store = createMusicStore();
    expect(store.getSnapshot()).toBe(store.getSnapshot());
  });

  it("S10: localStorage bị chặn thì vẫn chỉnh được trong phiên", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    const store = createMusicStore();
    store.update({ volume: 10 });
    expect(store.getSnapshot().volume).toBe(10);
  });

  it("S11: phía server không đọc localStorage và để nhạc tắt", () => {
    localStorage.setItem(STORAGE_KEY, '{"volume":90,"enabled":true}');
    expect(createMusicStore().getServerSnapshot()).toEqual({
      ...DEFAULT_SETTINGS,
      enabled: false,
    });
  });
});
