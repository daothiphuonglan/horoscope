import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackgroundMusic } from "./BackgroundMusic";
import { createMusicStore, DEFAULT_SETTINGS, STORAGE_KEY } from "./musicSettings";

const engine = vi.hoisted(() => ({
  allowed: true,
  onChange: (() => {}) as (playing: boolean) => void,
  start: vi.fn(),
  stop: vi.fn(),
  setVolume: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock("./ambientEngine", () => ({
  createAmbientEngine: (onChange: (playing: boolean) => void) => {
    engine.onChange = onChange;
    return engine;
  },
}));

const setup = () => {
  const store = createMusicStore();
  return { store, ...render(<BackgroundMusic store={store} />) };
};
const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
const slider = () => screen.getByRole("slider") as HTMLInputElement;

beforeEach(() => {
  localStorage.clear();
  engine.allowed = true;
  engine.start.mockReset().mockImplementation(() => {
    if (engine.allowed) engine.onChange(true);
  });
  engine.stop.mockReset().mockImplementation(() => engine.onChange(false));
  engine.setVolume.mockReset();
  engine.dispose.mockReset();
});
afterEach(cleanup);

describe("BackgroundMusic", () => {
  it("C1: vào web là phát nhạc với âm lượng mặc định", () => {
    setup();
    expect(engine.start).toHaveBeenCalled();
    expect(engine.setVolume).toHaveBeenLastCalledWith(DEFAULT_SETTINGS.volume);
    expect(screen.getByRole("button", { name: "Tắt nhạc nền" })).toBeTruthy();
  });

  it.each([
    ["chạm vào trang", () => fireEvent.pointerUp(document.body)],
    ["nhấn phím", () => fireEvent.keyDown(document.body, { key: "Tab" })],
  ])("C2: bị chặn tự phát thì phát khi người dùng %s", (_, gesture) => {
    engine.allowed = false;
    setup();
    expect(screen.getByRole("button", { name: "Bật nhạc nền" })).toBeTruthy();

    engine.allowed = true;
    gesture();
    expect(screen.getByRole("button", { name: "Tắt nhạc nền" })).toBeTruthy();
  });

  it("C3: đang bị chặn mà bấm đúng nút nhạc thì bật, không bật rồi tắt ngay", () => {
    engine.allowed = false;
    setup();
    engine.allowed = true;
    const button = screen.getByRole("button");
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    expect(engine.stop).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Tắt nhạc nền" })).toBeTruthy();
  });

  it("C4: tắt nhạc thì được ghi nhớ, bấm chỗ khác không tự kêu lại", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Tắt nhạc nền" }));
    expect(saved().enabled).toBe(false);

    engine.start.mockClear();
    fireEvent.pointerUp(document.body);
    expect(engine.start).not.toHaveBeenCalled();
  });

  it("C5: lần trước đã tắt thì lần này vào web không phát", () => {
    localStorage.setItem(STORAGE_KEY, '{"volume":60,"enabled":false}');
    setup();
    fireEvent.pointerUp(document.body);
    expect(engine.start).not.toHaveBeenCalled();
    expect(slider().value).toBe(String(DEFAULT_SETTINGS.volume));
  });

  it("C6: tắt rồi bật lại bằng nút", () => {
    setup();
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByRole("button", { name: "Bật nhạc nền" }));
    expect(saved().enabled).toBe(true);
    expect(screen.getByRole("button", { name: "Tắt nhạc nền" })).toBeTruthy();
  });

  it("C7: kéo thanh trượt đổi âm lượng ngay", () => {
    setup();
    fireEvent.change(slider(), { target: { value: "75" } });
    expect(engine.setVolume).toHaveBeenLastCalledWith(75);
    expect(slider().getAttribute("aria-valuetext")).toBe("75%");
  });

  it("C9: nút nhấp nháy khi đang phát và khi chờ chạm, tắt nhạc thì thôi", () => {
    engine.allowed = false;
    setup();
    const button = screen.getByRole("button");
    expect(button.className).toMatch(/pulsing/);

    engine.allowed = true;
    fireEvent.click(button);
    expect(button.className).toMatch(/pulsing/);

    fireEvent.click(button);
    expect(button.className).not.toMatch(/pulsing/);
  });

  it("C8: rời trang thì dừng nhạc và gỡ trình lắng nghe", () => {
    engine.allowed = false;
    const { unmount } = setup();
    unmount();
    engine.start.mockClear();
    fireEvent.pointerUp(document.body);
    expect(engine.dispose).toHaveBeenCalledTimes(1);
    expect(engine.start).not.toHaveBeenCalled();
  });
});
