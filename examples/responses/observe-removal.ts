// Test preload for manual-conversation-state. The last SDK call is the follow-up.
// Read its cached result after the command finishes and report only a yes or no.
import { promiseHooks } from 'node:v8';
import { APIPromise } from 'openai';

let last: APIPromise<unknown> | undefined;
const stop = promiseHooks.onInit((promise) => {
  if (promise instanceof APIPromise) {
    last = promise;
  }
});

process.once('beforeExit', async (code) => {
  stop();
  if (code !== 0 || !last) {
    return;
  }
  const response = await last.catch(() => null);
  if (
    !response ||
    typeof response !== 'object' ||
    !('object' in response) ||
    response.object !== 'response'
  ) {
    return;
  }
  const items = 'input_transformations' in response && response.input_transformations;
  const removed =
    Array.isArray(items) && items.some((item) => item?.action === 'removed' && item.type === 'reasoning');
  process.stderr.write(removed ? 'removal reported\n' : 'no removal reported\n');
});
