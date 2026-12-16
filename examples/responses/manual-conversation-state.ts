#!/usr/bin/env node

import OpenAI from 'openai';
import { toResponseInputItems } from 'openai/lib/responses/ResponseInputItems';
import type {
  Response,
  ResponseInputItem,
  ResponseOutputText,
  ResponseReasoningItem,
} from 'openai/resources/responses/responses';

// A disconnect can leave the outcome unknown. Check it before repeating a turn.
// Debug logs can include private error bodies, even when a response isn't JSON.
const client = new OpenAI({ maxRetries: 0, logLevel: 'off' });

function validCitationIndex(index: number) {
  return Number.isInteger(index) && index >= -(2 ** 31) && index < 2 ** 31;
}

function validAnnotation(annotation: ResponseOutputText['annotations'][number]) {
  if (typeof annotation?.type !== 'string' || !annotation.type.trim()) {
    return false;
  }
  if (annotation.type === 'file_path') {
    return typeof annotation.file_id === 'string' && Number.isInteger(annotation.index);
  }
  if (annotation.type === 'file_citation') {
    return (
      typeof annotation.file_id === 'string' &&
      typeof annotation.filename === 'string' &&
      validCitationIndex(annotation.index)
    );
  }
  if (annotation.type === 'url_citation' || annotation.type === 'container_file_citation') {
    if (!validCitationIndex(annotation.start_index) || !validCitationIndex(annotation.end_index)) {
      return false;
    }
    if (annotation.type === 'url_citation') {
      return typeof annotation.url === 'string' && typeof annotation.title === 'string';
    }
    return (
      typeof annotation.container_id === 'string' &&
      typeof annotation.file_id === 'string' &&
      typeof annotation.filename === 'string'
    );
  }
  // Preserve future annotation types without interpreting them.
  return true;
}

function validReasoningContent(content: ResponseReasoningItem['content']) {
  if (content === undefined) {
    return true;
  }
  return (
    Array.isArray(content) &&
    content.every(
      (part) =>
        typeof part?.type === 'string' &&
        part.type.trim().length > 0 &&
        (part.type !== 'reasoning_text' || typeof part.text === 'string'),
    )
  );
}

// Prefer explicit answers. Older models can omit the phase.
function answers(response: Response) {
  const messages = response.output.filter((item) => item?.type === 'message');
  const final = messages.filter((item) => item.phase === 'final_answer');
  return final.length > 0
    ? final
    : messages.filter((item) => item.phase === undefined || item.phase === null);
}

function completed(response: Response) {
  if (
    response.status !== 'completed' ||
    (response.error !== undefined && response.error !== null) ||
    (response.incomplete_details !== undefined && response.incomplete_details !== null) ||
    !Array.isArray(response.output) ||
    answers(response).length === 0
  ) {
    return false;
  }
  return response.output.every((item) => {
    if (item?.type === 'reasoning') {
      return (
        (item.status === undefined || item.status === 'completed') &&
        typeof item.id === 'string' &&
        validReasoningContent(item.content) &&
        Array.isArray(item.summary) &&
        item.summary.every((part) => part?.type === 'summary_text' && typeof part.text === 'string')
      );
    }
    // This example requests text without tools.
    if (item?.type !== 'message') {
      return false;
    }
    return (
      item.status === 'completed' &&
      item.role === 'assistant' &&
      typeof item.id === 'string' &&
      Array.isArray(item.content) &&
      item.content.length > 0 &&
      item.content.every(
        (part) =>
          (part?.type === 'output_text' &&
            typeof part.text === 'string' &&
            Array.isArray(part.annotations) &&
            part.annotations.every(validAnnotation)) ||
          (part?.type === 'refusal' && typeof part.refusal === 'string'),
      )
    );
  });
}

async function main() {
  const input: ResponseInputItem[] = [
    {
      role: 'user',
      content: 'Write a short Python prime checker.',
    },
  ];

  const response = await client.responses.create({
    model: 'gpt-6.2-sol',
    input,
    store: false,
    include: ['reasoning.encrypted_content'],
    reasoning: { effort: 'high' },
  });

  if (
    !completed(response) ||
    response.output.some(
      (item) =>
        item.type === 'message' &&
        item.phase !== undefined &&
        item.phase !== null &&
        item.phase !== 'commentary' &&
        item.phase !== 'final_answer',
    )
  ) {
    console.error('The first turn has no usable history. Skipping the follow-up.');
    process.exitCode = 1;
    return;
  }

  // The helper can omit items that cannot be replayed. Never send partial history.
  const history = toResponseInputItems(response.output);
  const missingReasoning = history.some(
    (item) =>
      item.type === 'reasoning' &&
      (typeof item.encrypted_content !== 'string' || item.encrypted_content.length === 0),
  );
  if (missingReasoning || history.length !== response.output.length) {
    console.error('Cannot replay the full first response. Skipping the follow-up.');
    process.exitCode = 1;
    return;
  }
  input.push(...history);
  input.push({
    role: 'user',
    content: 'Add type hints.',
  });

  const followup = await client.responses.create({
    model: 'gpt-6.2-sol',
    input,
    store: false,
    include: ['reasoning.encrypted_content'],
    reasoning: { effort: 'high' },
  });

  if (!completed(followup)) {
    console.error('The follow-up did not return a completed response with output.');
    process.exitCode = 1;
    return;
  }
  // Check the answer in memory. Either turn can contain private text.
  // output_text also includes intermediate commentary.
  const hasCode = answers(followup).some((message) => {
    const text = message.content.map((part) => (part.type === 'output_text' ? part.text : '')).join('');
    return text.includes('def ') && text.includes('prime');
  });
  console.log(hasCode ? 'Second turn returned Python code about primes.' : 'Second turn completed.');
}

main().catch(() => {
  console.error('Request failed. Check the outcome before retrying.');
  process.exitCode = 1;
});
