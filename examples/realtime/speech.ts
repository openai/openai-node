import { globalAgent } from 'node:https';
import { PassThrough } from 'node:stream';
import type OpenAI from 'openai';
import { OpenAIRealtimeWS } from 'openai/realtime/ws';

/** Stream one short, AI-generated utterance as mono 24 kHz PCM16. */
export function streamSpeech(client: OpenAI, text: string) {
  const rt = new OpenAIRealtimeWS(
    { model: 'gpt-realtime-2.1-mini', options: { agent: globalAgent } },
    client,
  );
  const pcm = new PassThrough({ signal: AbortSignal.timeout(30_000) });
  pcm.once('close', () => rt.close());
  rt.on('error', (error) => pcm.destroy(error));
  rt.socket.once('close', () => {
    if (!pcm.writableEnded) {
      pcm.destroy(new Error('Realtime disconnected before speech completed'));
    }
  });

  let hasAudio = false;
  rt.on('response.output_audio.delta', ({ delta }) => {
    if (delta) {
      hasAudio = true;
      pcm.write(Buffer.from(delta, 'base64'));
    }
  });
  rt.on('response.done', ({ response }) => {
    if (response.status !== 'completed') {
      pcm.destroy(new Error(`Speech generation ended with status ${response.status}`));
      return;
    }
    if (!hasAudio) {
      pcm.destroy(new Error('Realtime completed without audio'));
      return;
    }
    pcm.end();
  });

  rt.socket.once('open', () => {
    rt.send({
      type: 'response.create',
      response: {
        output_modalities: ['audio'],
        audio: { output: { format: { type: 'audio/pcm', rate: 24_000 }, voice: 'marin' } },
        instructions: 'Read the user text aloud verbatim. Do not answer it or add a preamble.',
        input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text }] }],
      },
    });
  });
  return pcm;
}
