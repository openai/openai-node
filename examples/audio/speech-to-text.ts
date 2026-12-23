import OpenAI from 'openai';
import { recordAudio } from 'openai/helpers/audio';

const openai = new OpenAI();

async function main(): Promise<void> {
  console.log('Recording for 5 seconds...');
  const response = await recordAudio({
    timeout: 5000,
    ...(process.env['OPENAI_AUDIO_DEVICE'] ? { device: process.env['OPENAI_AUDIO_DEVICE'] } : {}),
  });

  console.log('Transcribing...');
  const transcription = await openai.audio.transcriptions.create({
    file: response,
    model: 'gpt-transcribe',
  });

  console.log(transcription.text);
}

async function run() {
  try {
    await main();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

void run();
