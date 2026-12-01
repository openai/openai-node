import { OpenAIRealtimeWebSocket } from 'openai/realtime/websocket';
import { AzureOpenAI } from 'openai';
import { DefaultAzureCredential, getBearerTokenProvider } from '@azure/identity';
import 'dotenv/config';

async function main() {
  const cred = new DefaultAzureCredential();
  const scope = 'https://cognitiveservices.azure.com/.default';
  const deploymentName = process.env['AZURE_OPENAI_REALTIME_DEPLOYMENT'];
  if (!deploymentName) {
    throw new Error('Set AZURE_OPENAI_REALTIME_DEPLOYMENT to your current Realtime model deployment name.');
  }
  const azureADTokenProvider = getBearerTokenProvider(cred, scope);
  const client = new AzureOpenAI({
    azureADTokenProvider,
    apiVersion: '2024-10-01-preview',
    deployment: deploymentName,
  });
  const rt = await OpenAIRealtimeWebSocket.azure(client);
  let responseDone = false;

  // access the underlying `ws.WebSocket` instance
  rt.socket.addEventListener('open', () => {
    console.log('Connection opened!');
    rt.send({
      type: 'session.update',
      session: {
        output_modalities: ['text'],
        type: 'realtime',
      },
    });

    rt.send({
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: 'Reply with exactly: REALTIME_EXAMPLE_OK' }],
      },
    });

    rt.send({ type: 'response.create' });
  });

  rt.on('error', (err) => {
    // in a real world scenario this should be logged somewhere as you
    // likely want to continue processing events regardless of any errors
    throw err;
  });

  rt.on('session.created', (event) => {
    console.log('session created!', event.session);
    console.log();
  });

  rt.on('response.output_text.delta', (event) => process.stdout.write(event.delta));
  rt.on('response.output_text.done', () => console.log());

  // response.done also covers failed, cancelled, and incomplete responses.
  rt.on('response.done', (event) => {
    responseDone = true;
    if (event.response.status !== 'completed') {
      console.error('Response did not complete successfully.');
      process.exitCode = 1;
    }
    rt.close();
  });

  rt.socket.addEventListener('close', () => {
    if (!responseDone) {
      console.error('WebSocket closed before the response completed.');
      process.exitCode = 1;
    }
    console.log('\nConnection closed!');
  });
}

main();
