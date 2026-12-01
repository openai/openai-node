import type { Page } from 'playwright';
import taskData from './tasks.json' with { type: 'json' };

export const tasks = taskData;

/** Verify the recorded submission and visible form values against the local brief. */
export async function inspectTask(page: Page) {
  const state = await page.locator('body').evaluate((body) => ({
    revision: Number(body.dataset['revision']),
    finished: body.dataset['finished'] === 'true',
    results: JSON.parse(body.dataset['results'] ?? '{}'),
    fields: Object.fromEntries(
      [...body.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')].map((field) => [
        field.getAttribute('aria-label'),
        field.value,
      ]),
    ),
  }));
  const verified =
    state.results.confirmation === 'TABLE-204' &&
    Object.entries(tasks.reservation.fields).every(
      ([name, value]) => state.results.fields?.[name] === value && state.fields[name] === value,
    );
  return { ...state, verified };
}
