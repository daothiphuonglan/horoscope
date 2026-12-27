// Nhạc ambient sinh trực tiếp bằng Web Audio: các hợp âm dài, êm, chồng lên nhau,
// thỉnh thoảng có vài nốt chuông. Không dùng file nhạc nên không vướng bản quyền.

const CHORD_SECONDS = 8;
const LOOKAHEAD_SECONDS = 2;
// Đủ to để nghe rõ ở mức mặc định mà vẫn không vỡ tiếng khi kéo lên 100%.
const LEVEL = 1.8;

// Số nốt MIDI. Fmaj7 – Em7 – Am7 – Cmaj7
const CHORDS = [
  [41, 53, 57, 60, 64],
  [40, 52, 55, 59, 62],
  [45, 52, 57, 60, 67],
  [36, 52, 55, 59, 64],
];
// Âm giai ngũ cung Đô: nốt nào đi với nốt nào cũng êm.
const BELL_NOTES = [72, 74, 76, 79, 81, 84];

const midiToFrequency = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Tiếng vang của một căn phòng rộng: nhiễu trắng tắt dần. */
function createReverb(ctx: BaseAudioContext) {
  const length = ctx.sampleRate * 3;
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    }
  }
  const reverb = ctx.createConvolver();
  reverb.buffer = buffer;
  return reverb;
}

export function createAmbientMusic(ctx: BaseAudioContext, output: AudioNode) {
  // Lọc bớt âm cao để tiếng ấm và không chói.
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 1400;
  const level = ctx.createGain();
  level.gain.value = LEVEL;
  level.connect(output);
  tone.connect(level);
  const wet = ctx.createGain();
  wet.gain.value = 0.5;
  tone.connect(createReverb(ctx)).connect(wet).connect(level);

  const playNote = (
    frequency: number,
    type: OscillatorType,
    start: number,
    attack: number,
    duration: number,
    peak: number,
    detune = 0,
  ) => {
    const oscillator = ctx.createOscillator();
    const envelope = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    oscillator.detune.value = detune;
    // Lên và xuống từ từ để không có tiếng "bụp".
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(peak, start + attack);
    envelope.gain.linearRampToValueAtTime(0, start + duration);
    oscillator.connect(envelope).connect(tone);
    oscillator.start(start);
    oscillator.stop(start + duration);
    oscillator.onended = () => envelope.disconnect();
  };

  let chordIndex = 0;
  let nextChordAt = ctx.currentTime + 0.1;

  return {
    /** Lên lịch trước các nốt sắp tới. Gọi đều đặn. */
    schedule(now = ctx.currentTime) {
      // Máy bị ngủ hoặc tab bị chậm: chơi tiếp từ hiện tại, không dồn nốt cũ.
      nextChordAt = Math.max(nextChordAt, now);
      while (nextChordAt < now + LOOKAHEAD_SECONDS) {
        for (const note of CHORDS[chordIndex % CHORDS.length]) {
          const frequency = midiToFrequency(note);
          // Hai tiếng lệch nhau rất nhẹ tạo cảm giác dày và bồng bềnh.
          playNote(frequency, "triangle", nextChordAt, 3, CHORD_SECONDS + 4, 0.06, -4);
          playNote(frequency, "sine", nextChordAt, 3, CHORD_SECONDS + 4, 0.06, 4);
        }
        for (let beat = 1; beat < CHORD_SECONDS; beat += 2) {
          if (Math.random() < 0.6) {
            const note = BELL_NOTES[Math.floor(Math.random() * BELL_NOTES.length)];
            playNote(midiToFrequency(note), "sine", nextChordAt + beat, 0.02, 3, 0.05);
          }
        }
        chordIndex++;
        nextChordAt += CHORD_SECONDS;
      }
    },
  };
}
