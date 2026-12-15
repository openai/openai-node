import { buffer } from 'node:stream/consumers';
import OpenAI, { toFile } from 'openai';
import { playAudio } from 'openai/helpers/audio';
import { streamSpeech } from '../realtime/speech.ts';
import { wavHeader } from './wav.ts';

const openai = new OpenAI();
const pcm = await buffer(streamSpeech(openai, 'The quick brown fox jumped over the lazy dogs.'));

// playAudio detects the format from the WAV header.
const wav = Buffer.concat([wavHeader(pcm.length), pcm]);
console.log('Playing AI-generated speech.');
await playAudio(await toFile(wav, 'speech.wav', { type: 'audio/wav' }));
console.log('Finished playback');
