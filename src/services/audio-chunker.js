/**
 * Client-side Audio Chunker for long recordings (10-60+ minutes).
 * Decodes audio via Web Audio API, downsamples to 16kHz Mono PCM WAV,
 * and splits into ~75-second chunks (~2.4MB each) so every chunk fits safely
 * under serverless payload limits and transcribes reliably with live progress.
 */

import { MAX_DIRECT_AUDIO_BYTES } from '../config/constants.js';

const TARGET_SAMPLE_RATE = 16000;
const CHUNK_DURATION_SEC = 75; // 75s * 16000 * 2 bytes ≈ 2.4MB WAV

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
 * Small files (<= 2.8MB) are sent directly as 1 chunk.
 * Larger/long recordings are decoded and split into clean 16kHz mono WAV chunks.
 * Returns { chunks: [{ blob, mimeType, index, total }], durationSec }.
 */
export async function prepareAudioChunks(blob, originalMimeType) {
  if (blob.size <= MAX_DIRECT_AUDIO_BYTES) {
    return {
      chunks: [{ blob, mimeType: originalMimeType || 'audio/webm', index: 0, total: 1, offsetSec: 0 }],
      durationSec: null,
      chunked: false,
    };
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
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

  const monoSamples = downsampleToMono(decoded, TARGET_SAMPLE_RATE);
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
    chunked: true,
  };
}
