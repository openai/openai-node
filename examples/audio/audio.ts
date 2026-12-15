#!/usr/bin/env node

import { createReadStream } from 'node:fs';
import { mkdtempDisposable, open, rename } from 'node:fs/promises';
import path from 'node:path';
import OpenAI from 'openai';
import { streamSpeech } from '../realtime/speech.ts';
import { translateFile } from '../realtime/translation.ts';
import { wavHeader } from './wav.ts';

const openai = new OpenAI();
const speechFile = new URL('speech.wav', import.meta.url);

const header = wavHeader();

// Only replace a previous recording after the stream and its WAV header are complete.
await using temp = await mkdtempDisposable(new URL('.speech-', import.meta.url));
const recording = path.join(temp.path, 'speech.wav');
console.log('Streaming AI-generated speech to speech.wav');
{
  await using file = await open(recording, 'wx');
  await file.write(header);
  const text = 'The quick brown fox jumped over the lazy dogs. The fox ran into the woods.';
  await file.writeFile(streamSpeech(openai, text));
  const { size } = await file.stat();
  await file.write(wavHeader(size - header.length), 0, header.length, 0);
}
await rename(recording, speechFile);
console.log('Finished streaming');

const transcription = await openai.audio.transcriptions.create({
  file: createReadStream(speechFile),
  model: 'gpt-transcribe',
});
console.log(transcription.text);

// Realtime translation expects raw PCM, so skip the WAV header we just wrote.
console.log('French translation:');
await translateFile(openai, speechFile, header.length);
