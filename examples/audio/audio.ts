#!/usr/bin/env node

import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import OpenAI from 'openai';
import { streamSpeech } from '../realtime/speech.ts';
import { translateFile } from '../realtime/translation.ts';
import { wavHeader } from './wav.ts';

const openai = new OpenAI();
const speechFile = new URL('speech.wav', import.meta.url);

// Reserve space for the WAV header, then fill in the lengths once all PCM chunks have arrived.
const file = await open(speechFile, 'w');
const header = wavHeader();
try {
  console.log('Streaming AI-generated speech to speech.wav');
  await file.write(header);
  await file.writeFile(streamSpeech(openai, 'The quick brown fox jumped over the lazy dogs.'));
  const { size } = await file.stat();
  await file.write(wavHeader(size - header.length), 0, header.length, 0);
  console.log('Finished streaming');
} finally {
  await file.close();
}

const transcription = await openai.audio.transcriptions.create({
  file: createReadStream(speechFile),
  model: 'gpt-transcribe',
});
console.log(transcription.text);

// Realtime translation expects raw PCM, so skip the WAV header we just wrote.
console.log('French translation:');
await translateFile(openai, speechFile, header.length);
