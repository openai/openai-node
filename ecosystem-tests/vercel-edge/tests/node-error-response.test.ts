import { expect, it, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';
import handler from '../src/pages/api/node-test';

it('does not expose stack traces from unexpected Node runtime errors', async () => {
  const apiKey = process.env.OPENAI_API_KEY;
  const adminKey = process.env.OPENAI_ADMIN_KEY;
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  const end = vi.fn();
  const status = vi.fn(() => ({ end }));
  delete process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_ADMIN_KEY;

  try {
    // SAFETY: The isolated route fixture supplies only the request or response methods this error/cleanup path touches; assertions verify the recorded effects.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- This error-path response fake implements only status/end, the operations the handler may call.
    await handler({} as NextApiRequest, { status } as unknown as NextApiResponse);

    expect(status).toHaveBeenCalledWith(500);
    expect(end).toHaveBeenCalledWith('Internal Server Error');
  } finally {
    if (apiKey === undefined) {
      delete process.env.OPENAI_API_KEY;
    } else {
      process.env.OPENAI_API_KEY = apiKey;
    }
    if (adminKey === undefined) {
      delete process.env.OPENAI_ADMIN_KEY;
    } else {
      process.env.OPENAI_ADMIN_KEY = adminKey;
    }
    consoleError.mockRestore();
  }
});

it('does not expose stack traces from failed Node test handlers', async () => {
  const apiKey = process.env.OPENAI_API_KEY;
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('sensitive stack trace'));
  const end = vi.fn();
  const status = vi.fn(() => ({ end }));
  process.env.OPENAI_API_KEY = 'test-key';

  try {
    // SAFETY: The isolated route fixture supplies only the request or response methods this error/cleanup path touches; assertions verify the recorded effects.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- This error-path response fake implements only status/end, the operations the handler may call.
    await handler({} as NextApiRequest, { status } as unknown as NextApiResponse);

    expect(status).toHaveBeenCalledWith(500);
    expect(end).toHaveBeenCalledWith('Internal Server Error');
  } finally {
    if (apiKey === undefined) {
      delete process.env.OPENAI_API_KEY;
    } else {
      process.env.OPENAI_API_KEY = apiKey;
    }
    fetch.mockRestore();
    consoleError.mockRestore();
  }
});
