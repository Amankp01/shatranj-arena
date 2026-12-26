/* Crisp synthesized Web Audio chess SFX — zero external audio files needed */

let ctx: AudioContext | null = null;
let soundOn = true;

export function setSoundEnabled(enabled: boolean) {
  soundOn = enabled;
}

function getCtx(): AudioContext | null {
  if (!soundOn || typeof window === 'undefined') return null;
  if (!ctx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

function playTone(
  freq: number,
  endFreq: number,
  durationSec: number,
  volume: number,
  type: OscillatorType = 'triangle',
  delaySec = 0,
) {
  const ac = getCtx();
  if (!ac) return;
  const t = ac.currentTime + delaySec;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + durationSec);

  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);

  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(t);
  osc.stop(t + durationSec + 0.02);
}

export const sound = {
  move: () => {
    playTone(210, 95, 0.07, 0.16, 'triangle');
    playTone(540, 260, 0.03, 0.06, 'sine');
  },
  capture: () => {
    playTone(170, 62, 0.11, 0.24, 'sawtooth');
    playTone(420, 120, 0.06, 0.12, 'triangle');
  },
  castle: () => {
    playTone(200, 95, 0.06, 0.14, 'triangle', 0);
    playTone(240, 110, 0.07, 0.16, 'triangle', 0.08);
  },
  check: () => {
    playTone(520, 440, 0.11, 0.16, 'sine', 0);
    playTone(660, 560, 0.14, 0.16, 'sine', 0.09);
  },
  win: () => {
    playTone(523.25, 523.25, 0.15, 0.16, 'triangle', 0);
    playTone(659.25, 659.25, 0.15, 0.16, 'triangle', 0.11);
    playTone(783.99, 783.99, 0.32, 0.18, 'triangle', 0.22);
  },
  lose: () => {
    playTone(392, 330, 0.2, 0.14, 'triangle', 0);
    playTone(330, 240, 0.32, 0.14, 'triangle', 0.14);
  },
  illegal: () => {
    playTone(140, 95, 0.1, 0.12, 'square');
  },
  click: () => {
    playTone(620, 480, 0.03, 0.05, 'sine');
  },
};
