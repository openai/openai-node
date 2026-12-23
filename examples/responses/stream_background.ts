#!/usr/bin/env node

import OpenAI from 'openai';

const openai = new OpenAI();

async function main() {
  const initial = openai.responses.stream(
    {
      model: 'gpt-6.2-sol',
      input: 'solve 8x + 31 = 2',
      background: true,
    },
    { maxRetries: 0 },
  );

  let responseId: string | undefined;
  let lastSequenceNumber = -1;
  let completion: 'response.completed' | undefined;

  function trackEvent(event: OpenAI.Responses.ResponseStreamEvent) {
    if (!Number.isSafeInteger(event.sequence_number) || event.sequence_number <= lastSequenceNumber) {
      throw new Error('Expected increasing sequence numbers.');
    }
    lastSequenceNumber = event.sequence_number;

    if (event.type === 'response.failed' || event.type === 'response.incomplete') {
      throw new Error(`Response ended with ${event.type}.`);
    }
    if (event.type === 'response.completed') {
      completion = event.type;
    }
  }

  for await (const event of initial) {
    trackEvent(event);
    if (event.type === 'response.created') {
      responseId = event.response.id;
    }

    // Simulate an interruption unless the response has already finished.
    if (lastSequenceNumber === 10 && !completion) {
      break;
    }
  }

  if (!responseId?.trim()) {
    throw new Error('The response ID was not received.');
  }

  let finalStream = initial;
  if (!completion) {
    console.log('Interrupted. Continuing...');
    finalStream = openai.responses.stream({
      response_id: responseId,
      starting_after: lastSequenceNumber,
    });
    for await (const event of finalStream) {
      trackEvent(event);
    }
  }

  const response = await finalStream.finalResponse();
  if (
    !completion ||
    response.id !== responseId ||
    (response.status !== undefined && response.status !== 'completed') ||
    response.error ||
    response.incomplete_details
  ) {
    throw new Error('The requested background response did not complete successfully.');
  }
  for (const item of response.output) {
    if (item.type === 'message' && item.content.some((part) => part.type === 'refusal')) {
      throw new Error('The model declined to answer. Do not retry this request.');
    }
  }
  if (finalStream === initial) {
    console.log('Completed on the initial stream.');
  }
  console.log(completion);
  console.log(response.output_text);
}

main();
