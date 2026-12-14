/**
 * Client-side Audio Chunker & Beit Midrash Noise Reduction DSP for recordings.
 * - Optional Beit Midrash noise filter (Web Audio OfflineAudioContext:
 *   High-pass 95Hz for AC hum/rumble, Low-pass 7.2kHz for hiss,
 *   Speech presence EQ ~2.5kHz, DynamicsCompressor + gentle noise gate).
 * - Decodes audio via Web Audio API, downsamples to 16kHz Mono PCM WAV,
 *   and splits into ~75-second chunks (~2.4MB each) so every chunk fits safely
 *   under serverless payload limits and transcribes reliably with live progress.
 */

import { MAX_DIRECT_AUDIO_BYTES } from '../config/constants.js';

const TARGET_SAMPLE_RATE = 16000;
const CHUNK_DURATION_SEC = 75; // 75s * 16000 * 2 bytes ≈ 2.4MB WAV

/**
 * Applies a Beit Midrash speech-enhancement & reverb/hum-reduction filter chain
 * using OfflineAudioContext (100% client-side, zero external dependencies).
 */
async function applyBeitMidrashNoiseFilter(audioBuffer) {
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineCtx) return audioBuffer;

  try {
    const offline = new OfflineCtx(1, audioBuffer.length, audioBuffer.sampleRate);
    const src = offline.createBufferSource();
    src.buffer = audioBuffer;

    // 1. High-pass filter: cuts low-frequency air conditioner hum & table thumps (<95Hz)
    const highpass = offline.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 95;
    highpass.Q.value = 0.7;

    // 2. Low-pass filter: cuts high-frequency static/hiss (>7200Hz)
    const lowpass = offline.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 7200;
    lowpass.Q.value = 0.7;

    // 3. Muddy room-reverb attenuation (~320Hz notch)
    const reverbCut = offline.createBiquadFilter();
    reverbCut.type = 'peaking';
    reverbCut.frequency.value = 320;
    reverbCut.Q.value = 1.2;
    reverbCut.gain.value = -3.5;

    // 4. Speech clarity boost (~2600Hz presence)
    const speechBoost = offline.createBiquadFilter();
    speechBoost.type = 'peaking';
    speechBoost.frequency.value = 2600;
    speechBoost.Q.value = 1.0;
    speechBoost.gain.value = 4.0;

    // 5. Dynamics compressor to level quiet speakers & loud room echoes
    const compressor = offline.createDynamicsCompressor();
    compressor.threshold.value = -26;
    compressor.knee.value = 20;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.18;

    src.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(reverbCut);
    reverbCut.connect(speechBoost);
    speechBoost.connect(compressor);
    compressor.connect(offline.destination);

    src.start(0);
    return await offline.startRendering();
  } catch {
    return audioBuffer;
  }
}

/**
 * Simple RMS noise gate on 16kHz mono samples to suppress quiet background chatter
 * between spoken phrases in a Beit Midrash.
 */
function applyGentleNoiseGate(samples, sampleRate) {
  const frameSize = Math.floor(sampleRate * 0.02); // 20ms frames
  const out = new Float32Array(samples.length);
  // Estimate noise floor from 15th percentile of frame RMS
  const rmsList = [];
  for (let i = 0; i < samples.length; i += frameSize) {
    let sumSq = 0;
    const end = Math.min(samples.length, i + frameSize);
    for (let j = i; j < end; j++) sumSq += samples[j] * samples[j];
    rmsList.push(Math.sqrt(sumSq / Math.max(1, end - i)));
  }
  const sorted = [...rmsList].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.15)] || 0.005;
  const threshold = Math.min(0.035, Math.max(0.008, floor * 1.9));

  let frameIdx = 0;
  for (let i = 0; i < samples.length; i += frameSize) {
    const rms = rmsList[frameIdx++] || 0;
    const gain = rms < threshold ? 0.25 : 1.0;
    const end = Math.min(samples.length, i + frameSize);
    for (let j = i; j < end; j++) {
      out[j] = samples[j] * gain;
    }
  }
  return out;
}

function writeString(view, offset, str) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeMonoWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function downsampleToMono(audioBuffer, targetRate) {
  const numChannels = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;
  const mono = new Float32Array(length);

  for (let ch = 0; ch < numChannels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += data[i] / numChannels;
    }
  }

  if (audioBuffer.sampleRate === targetRate) {
    return mono;
  }

  const ratio = audioBuffer.sampleRate / targetRate;
  const newLength = Math.floor(length / ratio);
  const result = new Float32Array(newLength);

  for (let i = 0; i < newLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += mono[j];
      count++;
    }
    result[i] = count > 0 ? sum / count : mono[start];
  }
  return result;
}

/**
 * Prepares audio for transcription.
 * Small files (<= 2.8MB) without noise reduction are sent directly as 1 chunk.
 * Larger recordings or files with Beit Midrash noise reduction enabled are decoded,
 * optionally filtered, and split into clean 16kHz mono WAV chunks.
 * Returns { chunks: [{ blob, mimeType, index, total, offsetSec }], durationSec, chunked, noiseFiltered }.
 */
export async function prepareAudioChunks(blob, originalMimeType, { noiseReduction = false } = {}) {
  if (!noiseReduction && blob.size <= MAX_DIRECT_AUDIO_BYTES) {
    return {
      chunks: [{ blob, mimeType: originalMimeType || 'audio/webm', index: 0, total: 1, offsetSec: 0 }],
      durationSec: null,
      chunked: false,
      noiseFiltered: false,
    };
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    if (blob.size <= MAX_DIRECT_AUDIO_BYTES) {
      return {
        chunks: [{ blob, mimeType: originalMimeType || 'audio/webm', index: 0, total: 1, offsetSec: 0 }],
        durationSec: null,
        chunked: false,
        noiseFiltered: false,
      };
    }
    throw new Error('הדפדפן אינו תומך בפיצול קבצי שמע ארוכים. נסה דפדפן Chrome / Edge עדכני.');
  }

  const arrayBuffer = await blob.arrayBuffer();
  const ctx = new AudioCtx();
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    await ctx.close().catch(() => {});
  }

  let processedBuffer = decoded;
  if (noiseReduction) {
    processedBuffer = await applyBeitMidrashNoiseFilter(decoded);
  }

  let monoSamples = downsampleToMono(processedBuffer, TARGET_SAMPLE_RATE);
  if (noiseReduction) {
    monoSamples = applyGentleNoiseGate(monoSamples, TARGET_SAMPLE_RATE);
  }

  const samplesPerChunk = TARGET_SAMPLE_RATE * CHUNK_DURATION_SEC;
  const totalChunks = Math.ceil(monoSamples.length / samplesPerChunk);
  const chunks = [];

  for (let i = 0; i < totalChunks; i++) {
    const start = i * samplesPerChunk;
    const end = Math.min(monoSamples.length, start + samplesPerChunk);
    const slice = monoSamples.subarray(start, end);
    const wavBlob = encodeMonoWav(slice, TARGET_SAMPLE_RATE);
    chunks.push({
      blob: wavBlob,
      mimeType: 'audio/wav',
      index: i,
      total: totalChunks,
      offsetSec: i * CHUNK_DURATION_SEC,
    });
  }

  return {
    chunks,
    durationSec: Math.round(decoded.duration),
    chunked: totalChunks > 1,
    noiseFiltered: Boolean(noiseReduction),
  };
}
