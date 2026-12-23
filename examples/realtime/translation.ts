import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { globalAgent } from 'node:https';
import OpenAI from 'openai';
import { OpenAIRealtimeTranslationWS } from 'openai/realtime/translations/ws';

/** Stream 24 kHz mono PCM16 from a file, starting at the first audio byte. */
export async function translateFile(client: OpenAI, audioPath: string | URL, start = 0) {
  const model = process.env['OPENAI_TRANSLATION_MODEL'] ?? 'gpt-realtime-translate';
  const connection = await OpenAIRealtimeTranslationWS.create(client, {
    model,
    options: { agent: globalAgent },
  });
  const abort = new AbortController();
  let hasTranscript = false;
  connection.on('error', (error) => abort.abort(error));
  connection.on('session.output_transcript.delta', ({ delta }) => {
    if (delta.trim()) {
      hasTranscript = true;
    }
    process.stdout.write(delta);
  });
  try {
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(30_000)]);
    await once(connection.socket.platformSocket, 'open', { signal });
    connection.send({ type: 'session.update', session: { audio: { output: { language: 'fr' } } } });
    for await (const chunk of createReadStream(audioPath, { start, highWaterMark: 16 * 1024, signal })) {
      connection.send({ type: 'session.input_audio_buffer.append', audio: chunk.toString('base64') });
    }
    await connection.finish({ timeoutMs: 30_000, signal: abort.signal });
    if (!hasTranscript) {
      throw new Error('Translation completed without a transcript. Check the audio input.');
    }
    process.stdout.write('\n');
  } finally {
    connection.close();
  }
}

if (import.meta.main) {
  const [audioPath] = process.argv.slice(2);
  if (!audioPath) {
    throw new Error('Pass an input audio file path.');
  }
  await translateFile(new OpenAI(), audioPath);
}
