import type { ComputerDriver } from 'openai/helpers/computer';
import type { ComputerAction } from 'openai/resources/responses/responses';
import type { Guest, Execution } from './guest.ts';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import { ComputerToolset } from 'openai/helpers/computer';
import { start, exchange, healthy, remove } from './guest.ts';
import { DesktopStartupError } from './startup-error.ts';

type Action = ComputerAction | { type: 'ready' | 'verify' | 'seal' };
interface Phase {
  signals: AbortSignal[];
  signal: AbortSignal;
  dispatchedInput: boolean;
  promise: Promise<unknown>;
}
interface Reply {
  ok: boolean;
  uncertain?: boolean;
  image_url?: string;
  frame?: Buffer;
  file_matches?: boolean;
  browser_matches?: boolean;
  file_empty?: boolean;
  browser_effects?: number | null;
}
const replyLimit = 4 * 1024;
const screenshotLimit = 6 * 1024 * 1024;
const effectTypes = new Set(['click', 'double_click', 'drag', 'keypress', 'move', 'scroll', 'type', 'wait']);
const createdHere = Symbol('created desktop');

async function screenshotFrame(value: unknown) {
  const prefix = 'data:image/png;base64,';
  if (typeof value !== 'string' || !value.startsWith(prefix)) {
    throw new Error('Private desktop returned no PNG.');
  }
  const encoded = value.slice(prefix.length);
  const frame = Buffer.from(encoded, 'base64');
  if (
    frame.length < 33 ||
    frame.length > 4 * 1024 * 1024 ||
    frame.toString('base64') !== encoded ||
    !frame.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    frame.readUInt32BE(8) !== 13 ||
    frame.toString('ascii', 12, 16) !== 'IHDR' ||
    frame.readUInt32BE(16) !== 1024 ||
    frame.readUInt32BE(20) !== 768
  ) {
    throw new Error('Private desktop returned an invalid bounded PNG.');
  }
  // Optional desktop dependency; importing browser-only examples never needs it.
  const { PNG } = await import('pngjs');
  PNG.sync.read(frame);
  return frame;
}

/**
 * Own one fresh guest from a private runtime selected in trusted launcher setup.
 * Computer actions cannot choose its image, command, display, socket or files.
 */
export class Desktop {
  #id: string;
  #guest: Guest;
  #closed = false;
  #active: Phase | null = null;
  #transport: Promise<void> | null = null;
  #waitingRequest = false;
  #inputPending = false;
  #removal: Promise<void> | undefined;
  #controller = new AbortController();
  uncertainEffects = false;

  constructor(guest: Guest, authority: symbol) {
    if (authority !== createdHere) {
      throw new Error('Use Desktop.create() for a fresh desktop.');
    }
    this.#guest = guest;
    this.#id = guest.id;
  }

  static async create({ runtimeDir, signal }: Execution & { runtimeDir: string }) {
    signal?.throwIfAborted();
    const guest = await start(runtimeDir, { signal });
    const desktop = new Desktop(guest, createdHere);
    try {
      const end = performance.now() + 90_000;
      const deadline = AbortSignal.timeout(90_000);
      const startup = signal ? AbortSignal.any([signal, deadline]) : deadline;
      while (performance.now() < end) {
        startup.throwIfAborted();
        // Readiness waits for this owned guest; concurrent retries could race Stop.
        // oxlint-disable-next-line no-await-in-loop
        if (!(await healthy(guest, { signal: startup }))) {
          throw new Error('Guest stopped during startup.');
        }
        let state;
        try {
          // Only readiness is retried while this exact guest starts.
          // oxlint-disable-next-line no-await-in-loop
          state = await desktop.#request(
            { type: 'ready' },
            Math.min(3000, end - performance.now()),
            false,
            startup,
          );
        } catch {
          // No effects are sent before readiness; allow the guest to start its fixed socket.
          state = { ok: false };
        }
        startup.throwIfAborted();
        if (state.ok === true) {
          return desktop;
        }
        // oxlint-disable-next-line no-await-in-loop
        await delay(200, undefined, { signal: startup });
      }
      throw new Error('Desktop startup timed out.');
    } catch {
      await desktop.stop();
      signal?.throwIfAborted();
      throw new DesktopStartupError();
    }
  }

  /** Safe metadata for local resource receipts, never accepted as input. */
  get id() {
    return this.#id;
  }

  /** The whole SDK call, including approval and final capture, is owned until it settles or is revoked. */
  async withComputer<T>(
    operation: (computer: ComputerToolset, signal: AbortSignal) => Promise<T>,
    { signal }: Execution = {},
  ) {
    return this.#admit((phaseSignal, phase) => {
      const driver: ComputerDriver = {
        click: async (action, options) => {
          await this.#action(phase, action, options);
        },
        double_click: async (action, options) => {
          await this.#action(phase, action, options);
        },
        drag: async (action, options) => {
          await this.#action(phase, action, options);
        },
        keypress: async (action, options) => {
          await this.#action(phase, action, options);
        },
        move: async (action, options) => {
          await this.#action(phase, action, options);
        },
        scroll: async (action, options) => {
          await this.#action(phase, action, options);
        },
        type: async (action, options) => {
          await this.#action(phase, action, options);
        },
        wait: async (action, options) => {
          await this.#action(phase, action, options);
        },
        screenshot: async (options) => {
          const result = await this.#action(phase, { type: 'screenshot' }, options);
          if (!result.image_url) {
            throw new Error('Desktop returned no screenshot.');
          }
          return { type: 'computer_screenshot', image_url: result.image_url };
        },
      };
      return operation(new ComputerToolset(driver), phaseSignal);
    }, signal);
  }

  async verify({ signal }: Execution = {}) {
    return this.#admit(
      (phaseSignal) => this.#request({ type: 'verify' }, undefined, false, phaseSignal),
      signal,
    );
  }

  async seal({ signal }: Execution = {}) {
    return this.#admit((phaseSignal) => this.#request({ type: 'seal' }, 15_000, false, phaseSignal), signal);
  }

  async #admit<T>(
    operation: (signal: AbortSignal, phase: Phase) => Promise<T>,
    signal?: AbortSignal | null,
  ): Promise<T> {
    if (this.#closed || this.#active) {
      throw new Error('Desktop is stopped or another operation is active.');
    }
    // Establish admission before user code, which may synchronously call stop().
    // A microtask must defer synchronous user code until #active owns its promise.
    const signals = signal ? [this.#controller.signal, signal] : [this.#controller.signal];
    const phaseSignal = signal ? AbortSignal.any(signals) : this.#controller.signal;
    const active: Phase & { promise: Promise<T> } = {
      // Keep source signals alive while Node 22 composes their cancellation.
      signals,
      signal: phaseSignal,
      dispatchedInput: false,
      // oxlint-disable-next-line promise/prefer-await-to-then
      promise: Promise.resolve().then(() => {
        phaseSignal.throwIfAborted();
        return operation(phaseSignal, active);
      }),
    };
    this.#active = active;
    try {
      const value = await active.promise;
      phaseSignal.throwIfAborted();
      if (this.#closed) {
        throw new Error('Desktop stopped before its result could be used.');
      }
      return value;
    } finally {
      // Cancellation after dispatch invalidates this guest even if a reply later
      // confirmed the input. Do not mistake that confirmed receipt for uncertainty.
      if (active.dispatchedInput && (phaseSignal.aborted || this.#inputPending) && !this.#closed) {
        if (this.#inputPending) {
          this.uncertainEffects = true;
        }
        this.#closed = true;
        this.#controller.abort();
        await this.#remove();
      }
      if (this.#active === active) {
        this.#active = null;
      }
    }
  }

  /** Return current private pixels, or null when capture would contend with guest work. */
  async captureFrame({ signal }: Execution = {}) {
    if (this.#closed) {
      throw new Error('Desktop is stopped.');
    }
    if (this.#transport || this.#waitingRequest) {
      return null;
    }
    signal?.throwIfAborted();
    const result = await this.#request({ type: 'screenshot' }, undefined, true, signal);
    signal?.throwIfAborted();
    if (this.#closed || !result.ok) {
      throw new Error('Private desktop frame is unavailable.');
    }
    return { frame: result.frame, width: 1024, height: 768 };
  }

  async #action(active: Phase, action: Action, { signal }: Execution = {}) {
    if (this.#closed || this.#active !== active) {
      throw new Error('Desktop no longer owns this action.');
    }
    if (signal) {
      active.signals.push(signal);
    }
    const current = signal ? AbortSignal.any([active.signal, signal]) : active.signal;
    let result;
    try {
      result = await this.#request(action, undefined, false, current);
    } catch (error) {
      const cancelled = current.aborted && error === current.reason;
      if (!this.#closed) {
        this.#closed = true;
        this.#controller.abort();
        await this.#remove();
      }
      if (cancelled) {
        throw error;
      }
      // oxlint-disable-next-line preserve-caught-error -- Never expose raw guest diagnostics outside this owner.
      throw new Error('Desktop operation ended without a usable result.');
    } finally {
      if (signal) {
        active.signals.pop();
      }
    }
    if (this.#closed || this.#active !== active) {
      throw new Error('Desktop stopped or retired before its result could be used.');
    }
    if (!result.ok) {
      throw new Error('Desktop refused the action.');
    }
    return result;
  }

  async #request(
    action: Action,
    deadline?: number,
    viewer = false,
    signal?: AbortSignal | null,
  ): Promise<Reply> {
    const active = this.#active;
    const request = `${JSON.stringify(action)}\n`;
    if (Buffer.byteLength(request) > 16_384) {
      return { ok: false, uncertain: false };
    }
    if (this.#transport) {
      if (viewer || this.#waitingRequest || signal?.aborted) {
        return { ok: false, uncertain: false };
      }
      this.#waitingRequest = true;
      const waiting = new AbortController();
      try {
        await (signal
          ? Promise.race([this.#transport, once(signal, 'abort', { signal: waiting.signal })])
          : this.#transport);
      } finally {
        waiting.abort();
        this.#waitingRequest = false;
      }
    }
    if (
      this.#closed ||
      signal?.aborted ||
      (action.type !== 'ready' && !viewer && (!active || this.#active !== active || active.signal.aborted))
    ) {
      return { ok: false, uncertain: false };
    }
    const transport = Promise.withResolvers<undefined>();
    this.#transport = transport.promise;
    try {
      return await this.#sendRequest(action, request, deadline, signal);
    } finally {
      this.#transport = null;
      transport.resolve(undefined);
    }
  }

  // oxlint-disable-next-line complexity -- Distinguish cancelled read-only verification from uncertain input.
  async #sendRequest(
    action: Action,
    request: string,
    deadline: number | undefined,
    signal: AbortSignal | null | undefined,
  ): Promise<Reply> {
    const screenshot = action.type === 'screenshot';
    const input = effectTypes.has(action.type);
    if (input || action.type === 'seal') {
      if (!this.#active) {
        throw new Error('No desktop operation owns this input.');
      }
      this.#active.dispatchedInput = true;
    }
    if (input) {
      this.#inputPending = true;
    }
    try {
      const raw = await exchange(
        this.#guest,
        request,
        deadline ?? 10_000,
        screenshot ? screenshotLimit : replyLimit,
        { signal },
      );
      let value: unknown;
      try {
        value = JSON.parse(raw);
      } catch {
        throw new Error('Invalid private desktop reply.');
      }
      if (!value || typeof value !== 'object' || !('ok' in value) || typeof value.ok !== 'boolean') {
        throw new Error('Invalid private desktop reply.');
      }
      const result: Reply = { ok: value.ok };
      if ('uncertain' in value && typeof value.uncertain === 'boolean') {
        result.uncertain = value.uncertain;
      }
      if ((action.type === 'verify' || action.type === 'seal') && result.ok) {
        if (
          !('file_matches' in value) ||
          typeof value.file_matches !== 'boolean' ||
          !('browser_matches' in value) ||
          typeof value.browser_matches !== 'boolean' ||
          !('file_empty' in value) ||
          typeof value.file_empty !== 'boolean' ||
          !('browser_effects' in value) ||
          (value.browser_effects !== null &&
            (typeof value.browser_effects !== 'number' ||
              !Number.isSafeInteger(value.browser_effects) ||
              value.browser_effects < 0))
        ) {
          throw new Error('Invalid private desktop reply.');
        }
        return {
          ok: true,
          file_matches: value.file_matches,
          browser_matches: value.browser_matches,
          file_empty: value.file_empty,
          browser_effects: value.browser_effects,
        };
      }
      if (screenshot && result.ok) {
        if (!('image_url' in value) || typeof value.image_url !== 'string') {
          throw new Error('Missing screenshot.');
        }
        result.image_url = value.image_url;
      }
      if (input && !result.ok && result.uncertain !== false) {
        this.uncertainEffects = true;
      }
      if (action.type !== 'ready' && !result.ok && result.uncertain !== false) {
        throw new Error('Private desktop did not confirm the request outcome.');
      }
      if (screenshot && result.ok) {
        result.frame = await screenshotFrame(result.image_url);
      }
      return result;
    } catch (error) {
      if (input) {
        this.uncertainEffects = true;
      }
      if (action.type !== 'ready' && !signal?.aborted && !this.#closed) {
        this.#closed = true;
        this.#controller.abort();
        await this.#remove();
      }
      throw error;
    } finally {
      if (input) {
        this.#inputPending = false;
      }
    }
  }

  #remove() {
    this.#removal ??= (async () => {
      try {
        await remove(this.#guest);
      } catch (error) {
        this.#removal = undefined;
        throw error;
      }
    })();
    return this.#removal;
  }

  async stop() {
    this.#closed = true;
    this.#controller.abort();
    const active = this.#active;
    const transport = this.#transport;
    if (active || transport) {
      const timer = new AbortController();
      try {
        await Promise.race([
          Promise.allSettled([active?.promise, transport]),
          delay(5000, undefined, { signal: timer.signal }),
        ]);
      } finally {
        timer.abort();
      }
    }
    if (this.#inputPending) {
      this.uncertainEffects = true;
    }
    // Reap the owned guest after the bounded drain; stale input cannot outlive it.
    await this.#remove();
  }
}
