import type { OpenAI } from '../../../client';
import { OpenAIError } from '../../../core/error';
import { buildHeaders } from '../../../internal/headers';
import type { RequestOptions } from '../../../internal/request-options';
import { sleep } from '../../../internal/utils/sleep';
import type { Turn } from '../../../resources/beta/agents/sessions/turns';
import { sleepUntilAborted } from '../../polling';

export type TurnUsageOptions = Pick<RequestOptions, 'headers' | 'maxRetries' | 'signal' | 'timeout'> & {
  /** Maximum turn retrievals, excluding SDK retries. Defaults to 5. */
  maxAttempts?: number;
  /** Milliseconds between retrievals. The first read starts immediately. Defaults to 500. */
  pollIntervalMs?: number;
};

/**
 * Read the first available usage for a finished Agents turn, or null if still unknown.
 * A turn that already has usage needs no requests. Counts can change later.
 * Request errors propagate. Pass a signal to cancel requests and waits, or set
 * timeout for individual requests. The helper never changes the turn or deletes its session.
 */
export async function waitForTurnUsage(
  client: OpenAI,
  turn: Turn,
  options: TurnUsageOptions = {},
): Promise<Turn['usage']> {
  const { id, session_id, usage } = turn;
  const { maxAttempts = 5, pollIntervalMs = 500, headers, maxRetries, signal, timeout } = options;
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1) {
    throw new OpenAIError('maxAttempts must be a positive safe integer');
  }
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 1 || pollIntervalMs > 2_147_483_647) {
    throw new OpenAIError('pollIntervalMs must be an integer between 1 and 2147483647');
  }
  if (usage) {
    return usage;
  }

  // The helper and client can come from different module builds. Snapshot public
  // header entries, including removals, without passing a module-private brand.
  const { values, nulls } = buildHeaders([headers]);
  const entries: [string, string | null][] = [...values.entries()];
  for (const name of nulls) {
    entries.push([name, null]);
  }
  const request = {
    headers: entries,
    ...(maxRetries === undefined ? {} : { maxRetries }),
    signal,
    ...(timeout === undefined ? {} : { timeout }),
  };
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (attempt > 0) {
      // oxlint-disable-next-line no-await-in-loop -- Space out successive reads of this turn.
      await (signal ? sleepUntilAborted(pollIntervalMs, signal) : sleep(pollIntervalMs));
    }
    // oxlint-disable-next-line no-await-in-loop -- Only read again if the preceding response had no usage.
    const current = await client.beta.agents.sessions.turns.retrieve(id, { session_id }, request);
    if (current.usage) {
      return current.usage;
    }
  }
  return null;
}
