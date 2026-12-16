/** Offline demonstration. Neither the sample nor stdin data goes to an API. */
import {
  checkSettings,
  checkResponsesRequest,
  checkImageUrl,
  checkImageContent,
  lintSchema,
} from './job-inputs.ts';
import metadata from './job_input_rules.json' with { type: 'json' };

function sample() {
  const model = Object.entries(metadata.settings).find(
    ([, rule]) =>
      'chat_effort' in rule &&
      rule.chat_effort &&
      'none_only' in rule &&
      rule.none_only.includes('temperature'),
  )?.[0];
  return [
    ...checkSettings(model, { reasoning_effort: 'high', temperature: 0.3 }),
    ...checkImageContent([
      { type: 'image_url', image_url: { url: 'https://example.test/image.png' } },
      { type: 'image_url', image_url: { url: 'file:///private/example.png' } },
    ]),
    ...lintSchema({ type: 'object', properties: { example: { type: 'string' } } }),
  ];
}

function checkJob(job: unknown) {
  if (!job || typeof job !== 'object' || !('value' in job) || !('check' in job)) {
    throw new Error('Expected a check and a value');
  }
  switch (job.check) {
    case 'settings': {
      if (!('model' in job) || typeof job.model !== 'string') {
        throw new Error('Expected a model name');
      }
      return checkSettings(job.model, job.value);
    }
    case 'responses': {
      return checkResponsesRequest(job.value);
    }
    case 'image': {
      return checkImageUrl(job.value);
    }
    case 'content': {
      return checkImageContent(job.value);
    }
    case 'schema': {
      return lintSchema(job.value);
    }
    default: {
      throw new Error('Unknown check');
    }
  }
}

async function checkBatch() {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > 1024 * 1024) {
      throw new Error('Input too large');
    }
    chunks.push(chunk);
  }
  const input = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
  const jobs: unknown = JSON.parse(input);
  if (!Array.isArray(jobs) || jobs.length > 256) {
    throw new Error('Expected up to 256 jobs');
  }

  // A small, deeply nested schema can produce long paths. Bound the whole batch
  // and print nothing until every check succeeds.
  const results: string[] = [];
  // Count both brackets and the final newline.
  let outputBytes = 3;
  for (const job of jobs) {
    const row = JSON.stringify(checkJob(job));
    outputBytes += Buffer.byteLength(row) + (results.length ? 1 : 0);
    if (outputBytes > 4 * 1024 * 1024) {
      throw new Error('Output too large');
    }
    results.push(row);
  }
  return `[${results.join(',')}]`;
}

const args = process.argv.slice(2);
if (!args.length) {
  console.log(JSON.stringify(sample()));
} else if (args.length === 1 && args[0] === '--stdin') {
  try {
    console.log(await checkBatch());
  } catch {
    // Parser messages can include submitted values.
    console.error('Cannot check batch. Check the JSON format and batch limits.');
    process.exitCode = 1;
  }
} else {
  console.error('Usage: check-job-inputs [--stdin]');
  process.exitCode = 1;
}
