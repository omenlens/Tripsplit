/**
 * Generate original, CC0-licensed tactile WAV sound effects for TripSplit.
 * Pure Node.js DSP — no external dependencies, RMS loudness-balanced.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '..', 'public', 'sounds');
fs.mkdirSync(OUT_DIR, { recursive: true });

const SAMPLE_RATE = 44100;

function clamp(v) {
  return Math.max(-1, Math.min(1, v));
}

function normalizeRms(samples, targetRms, peakLimit = 0.65) {
  if (!samples.length) return samples;
  let sq = 0;
  for (let i = 0; i < samples.length; i++) sq += samples[i] * samples[i];
  const rms = sq > 0 ? Math.sqrt(sq / samples.length) : 1e-9;
  let gain = targetRms / rms;
  let maxAbs = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs * gain > peakLimit) {
    gain *= peakLimit / (maxAbs * gain);
  }
  return samples.map((s) => clamp(s * gain));
}

function writeWav(filename, samples, targetRms) {
  const balanced = normalizeRms(samples, targetRms);
  const fadeN = Math.min(Math.floor(0.003 * SAMPLE_RATE), Math.floor(balanced.length / 4));
  for (let i = 0; i < fadeN; i++) {
    const w = i / Math.max(1, fadeN);
    balanced[i] *= w;
    balanced[balanced.length - 1 - i] *= w;
  }

  const dataByteLength = balanced.length * 2;
  const buffer = Buffer.alloc(44 + dataByteLength);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataByteLength, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM
  buffer.writeUInt16LE(1, 20); // Linear PCM
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataByteLength, 40);

  for (let i = 0; i < balanced.length; i++) {
    buffer.writeInt16LE(Math.round(clamp(balanced[i]) * 32767), 44 + i * 2);
  }

  fs.writeFileSync(path.join(OUT_DIR, filename), buffer);
}

function lowpass(samples, cutoffHz) {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / SAMPLE_RATE;
  const alpha = dt / (rc + dt);
  const out = new Array(samples.length);
  let y = 0;
  for (let i = 0; i < samples.length; i++) {
    y = y + alpha * (samples[i] - y);
    out[i] = y;
  }
  return out;
}

function highpass(samples, cutoffHz) {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / SAMPLE_RATE;
  const alpha = rc / (rc + dt);
  const out = new Array(samples.length);
  let y = 0;
  let prevX = 0;
  for (let i = 0; i < samples.length; i++) {
    y = alpha * (y + samples[i] - prevX);
    prevX = samples[i];
    out[i] = y;
  }
  return out;
}

function bandpass(samples, lowHz, highHz) {
  return highpass(lowpass(samples, highHz), lowHz);
}

function makeNoise(durS, seed) {
  let s = seed >>> 0;
  const n = Math.floor(durS * SAMPLE_RATE);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    out[i] = (s / 0xffffffff) * 2 - 1;
  }
  return out;
}

function makePaperTap(durS, baseHz, endHz, seed) {
  const n = Math.floor(durS * SAMPLE_RATE);
  const noise = bandpass(makeNoise(durS, seed), 700, 3200);
  const out = new Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const frac = i / Math.max(1, n - 1);
    const freq = baseHz * Math.pow(endHz / baseHz, frac);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    out[i] =
      0.62 * Math.sin(phase) * Math.exp(-t * 58) +
      0.38 * noise[i] * Math.exp(-t * 95);
  }
  return out;
}

function makeNavTab(baseHz, endHz, seed) {
  const durS = 0.075;
  const n = Math.floor(durS * SAMPLE_RATE);
  const rustle = bandpass(makeNoise(durS, seed), 1100, 4200);
  const out = new Array(n);
  let p1 = 0;
  let p2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const frac = i / Math.max(1, n - 1);
    const f1 = baseHz * Math.pow(endHz / baseHz, frac);
    const f2 = f1 * 1.5;
    p1 += (2 * Math.PI * f1) / SAMPLE_RATE;
    p2 += (2 * Math.PI * f2) / SAMPLE_RATE;
    const env = t < 0.014 ? Math.sin((Math.PI * t) / 0.014) : Math.exp(-(t - 0.014) * 42);
    const rEnv = Math.exp(-t * 55);
    out[i] = (0.68 * Math.sin(p1) + 0.18 * Math.sin(p2)) * env + 0.24 * rustle[i] * rEnv;
  }
  return out;
}

function makeTabNavB() {
  const durS = 0.07;
  const n = Math.floor(durS * SAMPLE_RATE);
  const noise = bandpass(makeNoise(durS, 19), 500, 1800);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 62);
    const tone = Math.sin(2 * Math.PI * 290 * t) + 0.35 * Math.sin(2 * Math.PI * 580 * t);
    out[i] = (0.72 * tone + 0.28 * noise[i]) * env;
  }
  return out;
}

function makePaperSlide(durS = 0.125, lowHz = 900, highHz = 2800, seed = 31) {
  const n = Math.floor(durS * SAMPLE_RATE);
  const noise = bandpass(makeNoise(durS, seed), lowHz, highHz);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const frac = i / Math.max(1, n - 1);
    out[i] = noise[i] * Math.pow(Math.sin(Math.PI * frac), 1.35);
  }
  return out;
}

function makePageOpen() {
  const durS = 0.14;
  const n = Math.floor(durS * SAMPLE_RATE);
  const out = makePaperSlide(durS, 1000, 3600, 41);
  const tap = makePaperTap(0.045, 320, 190, 42);
  const offset = Math.floor(0.015 * SAMPLE_RATE);
  for (let i = 0; i < tap.length && offset + i < n; i++) {
    out[offset + i] += 0.45 * tap[i];
  }
  return out;
}

function makeCoinClink() {
  const durS = 0.17;
  const n = Math.floor(durS * SAMPLE_RATE);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const att = Math.min(1, t / 0.004);
    out[i] =
      0.55 * Math.sin(2 * Math.PI * 1318.5 * t) * att * Math.exp(-t * 24) +
      0.32 * Math.sin(2 * Math.PI * 1975.5 * t) * att * Math.exp(-t * 34) +
      0.18 * Math.sin(2 * Math.PI * 2637.0 * t) * Math.exp(-t * 48);
  }
  return out;
}

function makeReceiptOnTable() {
  const durS = 0.15;
  const n = Math.floor(durS * SAMPLE_RATE);
  const paper = bandpass(makeNoise(durS, 55), 1400, 4500);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const wood = Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t * 50);
    const pEnv = Math.sin(Math.PI * Math.min(1, t / 0.06)) * Math.exp(-t * 22);
    out[i] = 0.45 * wood + 0.55 * paper[i] * pEnv;
  }
  return out;
}

function makeSettlementStamp() {
  const durS = 0.13;
  const n = Math.floor(durS * SAMPLE_RATE);
  const noise = bandpass(makeNoise(durS, 61), 400, 1800);
  const out = new Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 165 * Math.exp(-t * 14) + 62;
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    out[i] = 0.75 * Math.sin(phase) * Math.exp(-t * 36) + 0.25 * noise[i] * Math.exp(-t * 45);
  }
  return out;
}

function makeSettlementCompletedA() {
  const durS = 0.25;
  const n = Math.floor(durS * SAMPLE_RATE);
  const out = new Array(n).fill(0);
  const notes = [
    [987.77, 0.0, 20.0, 0.55],
    [1318.51, 0.065, 16.0, 0.72],
  ];
  for (const [freq, startS, decay, amp] of notes) {
    const sIdx = Math.floor(startS * SAMPLE_RATE);
    for (let i = sIdx; i < n; i++) {
      const t = (i - sIdx) / SAMPLE_RATE;
      const att = Math.min(1, t / 0.006);
      const env = att * Math.exp(-t * decay);
      const val =
        Math.sin(2 * Math.PI * freq * t) +
        0.25 * Math.sin(2 * Math.PI * freq * 2 * t) * Math.exp(-t * 30);
      out[i] += amp * val * env;
    }
  }
  return out;
}

function makeSettlementCompletedB() {
  const stamp = makeSettlementStamp();
  const durS = 0.24;
  const n = Math.floor(durS * SAMPLE_RATE);
  const out = new Array(n).fill(0);
  for (let i = 0; i < stamp.length; i++) out[i] += 0.55 * stamp[i];
  const sIdx = Math.floor(0.055 * SAMPLE_RATE);
  for (let i = sIdx; i < n; i++) {
    const t = (i - sIdx) / SAMPLE_RATE;
    const env = Math.min(1, t / 0.005) * Math.exp(-t * 17);
    out[i] += 0.7 * Math.sin(2 * Math.PI * 1174.66 * t) * env;
  }
  return out;
}

function makeDestPinA() {
  const durS = 0.105;
  const n = Math.floor(durS * SAMPLE_RATE);
  const click = bandpass(makeNoise(durS, 71), 1800, 5000);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const wood =
      Math.sin(2 * Math.PI * 680 * t) * Math.exp(-t * 68) +
      0.4 * Math.sin(2 * Math.PI * 1020 * t) * Math.exp(-t * 90);
    out[i] = 0.75 * wood + 0.25 * click[i] * Math.exp(-t * 110);
  }
  return out;
}

function makeDestPinB() {
  const durS = 0.105;
  const n = Math.floor(durS * SAMPLE_RATE);
  const felt = bandpass(makeNoise(durS, 72), 600, 2200);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const body = Math.sin(2 * Math.PI * 420 * t) * Math.exp(-t * 58);
    out[i] = 0.6 * body + 0.4 * felt[i] * Math.exp(-t * 70);
  }
  return out;
}

function makeTransportCar() {
  const durS = 0.19;
  const n = Math.floor(durS * SAMPLE_RATE);
  const road = lowpass(makeNoise(durS, 81), 360);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const frac = i / Math.max(1, n - 1);
    const env = Math.pow(Math.sin(Math.PI * frac), 0.9);
    const hum = 0.45 * Math.sin(2 * Math.PI * 112 * t) + 0.25 * Math.sin(2 * Math.PI * 168 * t);
    out[i] = (hum + 0.75 * road[i]) * env;
  }
  return out;
}

function makeTransportTrain() {
  const durS = 0.21;
  const n = Math.floor(durS * SAMPLE_RATE);
  const click = bandpass(makeNoise(durS, 82), 1400, 4200);
  const out = new Array(n).fill(0);
  for (const [offsetS, pitch] of [
    [0.0, 740],
    [0.085, 620],
  ]) {
    const sIdx = Math.floor(offsetS * SAMPLE_RATE);
    const endIdx = Math.min(n, sIdx + Math.floor(0.065 * SAMPLE_RATE));
    for (let i = sIdx; i < endIdx; i++) {
      const t = (i - sIdx) / SAMPLE_RATE;
      const env = Math.exp(-t * 72);
      out[i] += (0.65 * Math.sin(2 * Math.PI * pitch * t) + 0.35 * click[i]) * env;
    }
  }
  return out;
}

function makeTransportFlight() {
  const durS = 0.24;
  const n = Math.floor(durS * SAMPLE_RATE);
  const raw = makeNoise(durS, 83);
  const lo = bandpass(raw, 400, 1400);
  const hi = bandpass(raw, 1200, 3600);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const frac = i / Math.max(1, n - 1);
    const env = Math.pow(Math.sin(Math.PI * frac), 1.2);
    out[i] = ((1 - frac) * lo[i] + frac * hi[i]) * env;
  }
  return out;
}

function makeTransportWalk() {
  const durS = 0.14;
  const n = Math.floor(durS * SAMPLE_RATE);
  const gravel = bandpass(makeNoise(durS, 84), 600, 2600);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    out[i] =
      0.55 * Math.sin(2 * Math.PI * 140 * t) * Math.exp(-t * 48) +
      0.45 * gravel[i] * Math.exp(-t * 36);
  }
  return out;
}

function makeBulletinPin() {
  const durS = 0.095;
  const n = Math.floor(durS * SAMPLE_RATE);
  const tack = bandpass(makeNoise(durS, 91), 2200, 5600);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    out[i] =
      0.5 * Math.sin(2 * Math.PI * 240 * t) * Math.exp(-t * 58) +
      0.5 * tack[i] * Math.exp(-t * 120);
  }
  return out;
}

function makeThemeSwatch() {
  const durS = 0.115;
  const n = Math.floor(durS * SAMPLE_RATE);
  const card = bandpass(makeNoise(durS, 101), 1300, 4400);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const frac = i / Math.max(1, n - 1);
    const snap = Math.sin(2 * Math.PI * 520 * t) * Math.exp(-t * 75);
    const env = Math.pow(Math.sin(Math.PI * frac), 1.1);
    out[i] = 0.42 * snap + 0.58 * card[i] * env;
  }
  return out;
}

function makeTodoCheck() {
  const durS = 0.115;
  const n = Math.floor(durS * SAMPLE_RATE);
  const graphite = bandpass(makeNoise(durS, 111), 1700, 5200);
  const out = new Array(n).fill(0);
  for (const [startS, lenS] of [
    [0.0, 0.036],
    [0.042, 0.068],
  ]) {
    const sIdx = Math.floor(startS * SAMPLE_RATE);
    const lN = Math.floor(lenS * SAMPLE_RATE);
    for (let j = 0; j < lN && sIdx + j < n; j++) {
      const frac = j / Math.max(1, lN - 1);
      out[sIdx + j] += graphite[sIdx + j] * Math.sin(Math.PI * frac);
    }
  }
  return out;
}

function makeCopyConfirm() {
  const durS = 0.11;
  const n = Math.floor(durS * SAMPLE_RATE);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const s1 = Math.sin(2 * Math.PI * 880 * t) * Math.exp(-t * 42);
    const t2 = Math.max(0, t - 0.025);
    const s2 = t >= 0.025 ? Math.sin(2 * Math.PI * 1320 * t2) * Math.exp(-t2 * 34) : 0;
    out[i] = 0.45 * s1 + 0.55 * s2;
  }
  return out;
}

writeWav('tap-paper.wav', makePaperTap(0.048, 360, 165, 11), 0.055);
writeWav('tap-soft.wav', makePaperTap(0.042, 290, 145, 12), 0.04);

writeWav('nav-home.wav', makeNavTab(310, 400, 21), 0.075);
writeWav('nav-journey.wav', makeNavTab(350, 455, 22), 0.075);
writeWav('nav-spending.wav', makeNavTab(395, 515, 23), 0.075);
writeWav('nav-tools.wav', makeNavTab(440, 570, 24), 0.075);
writeWav('tab-nav-b.wav', makeTabNavB(), 0.07);

writeWav('sheet-slide.wav', makePaperSlide(0.125, 900, 2800, 31), 0.055);
writeWav('page-open.wav', makePageOpen(), 0.068);

writeWav('expense-saved.wav', makeCoinClink(), 0.095);
writeWav('expense-saved-b.wav', makeReceiptOnTable(), 0.09);

writeWav('settlement-recorded.wav', makeSettlementStamp(), 0.088);
writeWav('settlement-completed.wav', makeSettlementCompletedA(), 0.105);
writeWav('settlement-completed-b.wav', makeSettlementCompletedB(), 0.1);

writeWav('dest-pin.wav', makeDestPinA(), 0.085);
writeWav('dest-pin-b.wav', makeDestPinB(), 0.08);
writeWav('transport-car.wav', makeTransportCar(), 0.082);
writeWav('transport-train.wav', makeTransportTrain(), 0.085);
writeWav('transport-flight.wav', makeTransportFlight(), 0.08);
writeWav('transport-walk.wav', makeTransportWalk(), 0.082);

writeWav('bulletin-pin.wav', makeBulletinPin(), 0.085);
writeWav('theme-swatch.wav', makeThemeSwatch(), 0.072);
writeWav('todo-check.wav', makeTodoCheck(), 0.075);
writeWav('todo-add.wav', makePaperTap(0.06, 410, 210, 112), 0.065);
writeWav('copy-confirm.wav', makeCopyConfirm(), 0.075);

console.log('Generated WAV files:', fs.readdirSync(OUT_DIR).filter((f) => f.endsWith('.wav')).length);
