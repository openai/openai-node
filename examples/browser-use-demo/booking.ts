import type { BrowserContext, Page, Locator } from 'playwright';
import type { BrowserArguments, BrowserReadV1 } from 'openai/helpers/browser';

import { randomUUID } from 'node:crypto';
import { BrowserError } from 'openai/helpers/browser';

type InputMember = 'click' | 'fill' | 'selectOption';
interface Execution {
  signal?: AbortSignal | undefined;
}

export function exampleBrowserChannel() {
  const channel = process.env['OPENAI_EXAMPLE_BROWSER_CHANNEL'];
  if (channel !== undefined && channel !== 'chrome') {
    throw new TypeError('OPENAI_EXAMPLE_BROWSER_CHANNEL must be unset or chrome.');
  }
  return channel;
}

/** A partial driver for the local booking fixture only, never an arbitrary or borrowed page. */
export function createBrowserDriver(
  context: BrowserContext,
  { ownedFixture }: { ownedFixture: { urls: string[]; publicValues: string[][]; publicViewports: string[] } },
) {
  const [fixtureURL] = ownedFixture.urls;
  if (!fixtureURL) {
    throw new Error('A fixture URL is required.');
  }
  const id = randomUUID();
  let page: Page | undefined;
  let sequence = 0;
  let uncertain = false;
  const refs = new Map<string, { locator: Locator; members: InputMember[] }>();
  const guards = (async () => {
    await context.route('**/*', async (route) => {
      await (route.request().url() === fixtureURL && route.request().method() === 'GET'
        ? route.continue()
        : route.abort());
    });
    await context.routeWebSocket('**/*', (route) => route.close());
    context.on('page', (opened) => {
      opened.on('popup', async (popup) => {
        await popup.close();
      });
    });
  })();
  function invalidateReferences() {
    refs.clear();
    sequence += 1;
  }
  function requirePage(tabId: string | null, signal: AbortSignal | undefined) {
    signal?.throwIfAborted();
    if (
      !page ||
      page.isClosed() ||
      page.url() !== fixtureURL ||
      uncertain ||
      (tabId !== null && tabId !== id)
    ) {
      throw new BrowserError('The booking page is not current. Start a fresh task.');
    }
    return page;
  }
  async function act(
    { tab_id, target }: { tab_id: string | null; target: string | null },
    signal: AbortSignal | undefined,
    member: InputMember,
    value?: string | string[],
  ) {
    requirePage(tab_id, signal);
    const item = target === null ? undefined : refs.get(target);
    if (!item || !item.members.includes(member)) {
      throw new BrowserError('Read the current booking form before acting on it.');
    }
    try {
      signal?.throwIfAborted();
      if (member === 'click') {
        await item.locator.click({ timeout: 5000 });
      } else if (member === 'fill' && typeof value === 'string') {
        await item.locator.fill(value, { timeout: 5000 });
      } else if (member === 'selectOption' && value !== undefined) {
        await item.locator.selectOption(value, { timeout: 5000 });
      } else {
        throw new BrowserError('Invalid form input.');
      }
      signal?.throwIfAborted();
    } catch {
      uncertain = true;
      invalidateReferences();
      throw new BrowserError('The booking input outcome is uncertain; close this task.');
    }
    invalidateReferences();
  }
  return {
    invalidateReferences,
    hasUncertainEffects: () => uncertain,
    currentOwnedView: () => (page && !page.isClosed() ? { page, tabId: id, sequence } : null),
    async new_tab({ url }: BrowserArguments<'new_tab'>, { signal }: Execution = {}) {
      signal?.throwIfAborted();
      if (page || url !== fixtureURL) {
        throw new BrowserError('This driver owns one booking page only.');
      }
      await guards;
      signal?.throwIfAborted();
      page = await context.newPage();
      page.on('framenavigated', (frame) => {
        if (frame === page?.mainFrame()) {
          invalidateReferences();
        }
      });
      page.once('close', invalidateReferences);
      await page.goto(fixtureURL, { waitUntil: 'domcontentloaded', timeout: 5000 });
      signal?.throwIfAborted();
      return id;
    },
    async state({ signal }: Execution = {}) {
      requirePage(id, signal);
      return { tabs: [{ id, title: 'Book a table', url: fixtureURL, active: true }] };
    },
    async read_page(
      { tab_id }: BrowserArguments<'read_page'>,
      { signal }: Execution = {},
    ): Promise<BrowserReadV1> {
      const currentPage = requirePage(tab_id, signal);
      refs.clear();
      const version = sequence;
      const elements: BrowserReadV1['elements'] = [];
      // oxlint-disable-next-line no-await-in-loop -- Each read below checks the same four fixed controls in display order.
      const controls: [string, 'textbox' | 'combobox', InputMember[]][] = [
        ['Guest name', 'textbox', ['fill']],
        ['Party size', 'combobox', ['selectOption']],
        ['Time', 'combobox', ['selectOption']],
        ['Seating', 'combobox', ['selectOption']],
      ];
      for (const [label, role, members] of controls) {
        const locator = currentPage.getByLabel(label, { exact: true });
        const ref = randomUUID();
        // oxlint-disable-next-line no-await-in-loop -- Snapshot the four fixed controls in order.
        const value = await locator.inputValue({ timeout: 5000 });
        refs.set(ref, { locator, members });
        const element: BrowserReadV1['elements'][number] = { ref, role, label, value };
        if (role === 'combobox') {
          // oxlint-disable-next-line no-await-in-loop -- Associate options with the same fixed control.
          element.options = await locator.locator('option').evaluateAll((options) =>
            options.map((option) => {
              if (!(option instanceof HTMLOptionElement)) {
                throw new TypeError('Expected a form option.');
              }
              return { label: option.label, value: option.value };
            }),
          );
        }
        elements.push(element);
      }
      const button = currentPage.getByRole('button', { name: 'Reserve table', exact: true });
      if (await button.isEnabled()) {
        const ref = randomUUID();
        refs.set(ref, { locator: button, members: ['click'] });
        elements.push({ ref, role: 'button', label: 'Reserve table' });
      }
      const text =
        (await requirePage(tab_id, signal).locator('[role=status]').textContent({ timeout: 5000 })) ?? '';
      requirePage(tab_id, signal);
      if (sequence !== version) {
        throw new BrowserError('The booking page changed. Read it again.');
      }
      return { version: 1, text, elements, omitted: [] };
    },
    async get_page_text(
      { tab_id }: BrowserArguments<'get_page_text'>,
      { signal }: Execution = {},
    ): Promise<BrowserReadV1> {
      requirePage(tab_id, signal);
      const text =
        (await requirePage(tab_id, signal).locator('[role=status]').textContent({ timeout: 5000 })) ?? '';
      requirePage(tab_id, signal);
      return { version: 1, text, elements: [], omitted: [] };
    },
    click(args: BrowserArguments<'click'>, { signal }: Execution = {}) {
      return act(args, signal, 'click');
    },
    type(args: BrowserArguments<'type'>, { signal }: Execution = {}) {
      return act(args, signal, 'fill', args.text);
    },
    select_option(args: BrowserArguments<'select_option'>, { signal }: Execution = {}) {
      return act(args, signal, 'selectOption', args.values);
    },
  };
}

export async function waitForDecision<T>(work: () => T | Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) {
    return work();
  }
  signal.throwIfAborted();
  const onAbort = () => interrupted.reject(new Error('Browser observation interrupted.'));
  const interrupted = Promise.withResolvers<never>();
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    // oxlint-disable-next-line promise/prefer-await-to-then -- Observe synchronous callback failures before cancellation can reject the race.
    const deciding = Promise.resolve().then(() => {
      signal.throwIfAborted();
      return work();
    });
    const result = await Promise.race([deciding, interrupted.promise]);
    signal.throwIfAborted();
    return result;
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}
