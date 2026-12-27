import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FADE_SECONDS, createAmbientEngine } from "./ambientEngine";

type FakeParam = { value: number; setTargetAtTime: ReturnType<typeof vi.fn> };

const param = (): FakeParam & Record<string, unknown> => ({
  value: 0,
  setTargetAtTime: vi.fn(),
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(),
  cancelScheduledValues: vi.fn(),
});

/** AudioContext giả: allowed=false mô phỏng trình duyệt chặn tự phát. */
class FakeAudioContext extends EventTarget {
  static allowed = true;
  static last: FakeAudioContext;
  state = "suspended";
  currentTime = 0;
  sampleRate = 100;
  destination = {};
  gains: { gain: FakeParam }[] = [];
  oscillators = 0;

  constructor() {
    super();
    FakeAudioContext.last = this;
  }
  private node() {
    return {
      connect: (next: unknown) => next,
      disconnect: vi.fn(),
      gain: param(),
      frequency: param(),
      detune: param(),
      Q: param(),
      delayTime: param(),
      start: vi.fn(),
      stop: vi.fn(),
    };
  }
  createGain() {
    const node = this.node();
    this.gains.push(node);
    return node;
  }
  createOscillator() {
    this.oscillators++;
    return this.node();
  }
  createBiquadFilter = () => this.node();
  createConvolver = () => this.node();
  createDynamicsCompressor = () => this.node();
  createBuffer = (_: number, length: number) => ({
    getChannelData: () => new Float32Array(length),
  });
  private setState(state: string) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
  resume() {
    // Chrome để promise treo mãi khi chưa có tương tác.
    if (!FakeAudioContext.allowed) return new Promise<void>(() => {});
    this.setState("running");
    return Promise.resolve();
  }
  suspend() {
    this.setState("suspended");
    return Promise.resolve();
  }
  close() {
    this.setState("closed");
    return Promise.resolve();
  }
  /** Gain cuối cùng được yêu cầu trên nút âm lượng tổng. */
  get masterTarget() {
    return this.gains[0].gain.setTargetAtTime.mock.lastCall?.[0];
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeAudioContext.allowed = true;
  vi.stubGlobal("AudioContext", FakeAudioContext);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createAmbientEngine", () => {
  it("E1: được phép thì phát ngay và báo đang chạy", () => {
    const onChange = vi.fn();
    createAmbientEngine(onChange).start();
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(FakeAudioContext.last.oscillators).toBeGreaterThan(0);
  });

  it("E2: bị chặn thì không báo đang chạy, gọi lại sau tương tác thì chạy", () => {
    FakeAudioContext.allowed = false;
    const onChange = vi.fn();
    const engine = createAmbientEngine(onChange);
    engine.start();
    expect(onChange).not.toHaveBeenCalledWith(true);

    FakeAudioContext.allowed = true;
    engine.start();
    expect(onChange).toHaveBeenLastCalledWith(true);
  });

  it("E3: tắt thì nhỏ dần rồi mới dừng hẳn", () => {
    const onChange = vi.fn();
    const engine = createAmbientEngine(onChange);
    engine.start();
    engine.stop();
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(FakeAudioContext.last.masterTarget).toBe(0);
    expect(FakeAudioContext.last.state).toBe("running");
    vi.advanceTimersByTime(FADE_SECONDS * 1000 + 50);
    expect(FakeAudioContext.last.state).toBe("suspended");
  });

  it("E4: tắt rồi bật lại ngay thì không bị dừng nhầm", () => {
    const onChange = vi.fn();
    const engine = createAmbientEngine(onChange);
    engine.start();
    engine.stop();
    engine.start();
    vi.advanceTimersByTime(FADE_SECONDS * 1000 + 50);
    expect(FakeAudioContext.last.state).toBe("running");
    expect(onChange).toHaveBeenLastCalledWith(true);
  });

  it("E5: âm lượng đặt trước khi phát vẫn có tác dụng, chỉnh lúc phát đổi ngay", () => {
    const engine = createAmbientEngine(vi.fn());
    engine.setVolume(100);
    engine.start();
    const loud = FakeAudioContext.last.masterTarget;
    engine.setVolume(0);
    expect(loud).toBeGreaterThan(0);
    expect(FakeAudioContext.last.masterTarget).toBe(0);
  });

  it("E6: chỉnh âm lượng khi đang tắt không làm nhạc kêu lại", () => {
    const engine = createAmbientEngine(vi.fn());
    engine.start();
    engine.stop();
    engine.setVolume(100);
    expect(FakeAudioContext.last.masterTarget).toBe(0);
  });

  it("E7: nhạc tiếp tục theo thời gian, bấm bật nhiều lần không bị chồng tiếng", () => {
    const engine = createAmbientEngine(vi.fn());
    engine.start();
    const ctx = FakeAudioContext.last;
    const first = ctx.oscillators;
    engine.start();
    engine.start();
    vi.advanceTimersByTime(1000);
    expect(ctx.oscillators).toBe(first);

    ctx.currentTime = 9;
    vi.advanceTimersByTime(1000);
    expect(ctx.oscillators).toBeGreaterThan(first);
  });

  it("E8: huỷ thì đóng AudioContext và không báo gì nữa", () => {
    const onChange = vi.fn();
    const engine = createAmbientEngine(onChange);
    engine.start();
    engine.start(); // bật nhiều lần cũng không được để sót bộ hẹn giờ
    onChange.mockClear();
    engine.dispose();
    expect(FakeAudioContext.last.state).toBe("closed");
    expect(onChange).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("E9: trình duyệt không có Web Audio thì không lỗi", () => {
    vi.stubGlobal("AudioContext", undefined);
    const onChange = vi.fn();
    const engine = createAmbientEngine(onChange);
    expect(() => {
      engine.start();
      engine.setVolume(50);
      engine.stop();
      engine.dispose();
    }).not.toThrow();
    expect(onChange).not.toHaveBeenCalledWith(true);
  });
});
