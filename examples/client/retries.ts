import OpenAI from 'openai';

const client = new OpenAI({
  onRetry({ callId, nextAttempt, reason, status, serverDelayMs, plannedDelayMs, delaySource }) {
    console.log('Retry scheduled', {
      callId,
      nextAttempt,
      reason,
      status,
      serverDelayMs,
      plannedDelayMs,
      delaySource,
    });
  },
});

try {
  // A successful call can still have spent time waiting for retries.
  await client.models.list({
    signal: AbortSignal.timeout(30_000),
    onCallFinished({ callId, outcome, stopReason, attemptsSent, retriesSent, totalWaitMs, elapsedMs }) {
      console.log(`Call ${outcome} after ${attemptsSent} attempt(s)`, {
        callId,
        stopReason,
        retriesSent,
        totalWaitMs,
        elapsedMs,
      });
    },
  });
} catch {
  // Avoid logging the error body or headers.
  process.exitCode = 1;
}
