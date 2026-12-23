// Types shared by the local server and the API runner; each run owns its browser and cleanup.
import type { BrowserContext, BrowserContextOptions, Page } from 'playwright';
import type { BrowserToolset } from 'openai/helpers/browser';
import type { createBrowserDriver } from './booking.ts';
import type { createLiveView } from './live-view.ts';
import type { inspectTask } from './tasks.ts';

export interface Binding {
  tabId: string;
  sequence: number;
}
export interface View extends Binding {
  role: string;
  tabs: { id: string | null; role: string }[];
}
export interface Execution {
  signal?: AbortSignal | undefined;
}
export interface Session {
  context: BrowserContext;
  base: ReturnType<typeof createBrowserDriver>;
  invalidateReferences: () => void;
  hasUncertainEffects: () => boolean;
  taskPage: Page | null;
  taskTabId: string | null;
  viewBinding: View | null;
  readonly page: Page | null | undefined;
  readonly closed: boolean;
  readonly refreshing: boolean;
  browser: () => View | null;
  matches: (binding: unknown) => boolean;
  checkTarget: (args: { tab_id?: string | null }) => void;
  refreshView: (execution?: Execution) => Promise<void>;
  capture: (execution?: Execution) => Promise<void>;
  close: () => Promise<void>;
  toolset?: (owner?: string) => BrowserToolset;
}
export interface StartBody {
  taskId: 'reservation';
  api: 'responses' | 'decisions';
  mode: 'live' | 'rehearsal';
  environment?: 'browser';
}
export interface Models {
  responses?: string;
  decisions?: string;
}
export interface Run extends StartBody {
  id: string;
  environment: 'browser';
  status: string;
  owner: string;
  ownerVersion: number;
  stopReason: string | null;
  result: string | null;
  requests: number;
  turns: number;
  stepLimit: number;
  requestHeadersMs: number;
  events: { kind: string; text: string; atMs: number }[];
  eventsDropped: number;
  controller: AbortController;
  started: number;
  elapsedMs: number;
  session?: Session;
  liveView?: Awaited<ReturnType<typeof createLiveView>> | null;
  apiFailure?: { status: number; requestId: string | null; code: string | null; message: string };
  apiStatus?: number;
  screenshot?: Buffer;
  screenshotAt?: number;
  screenshotBinding?: View | null;
  fixture?: Awaited<ReturnType<typeof inspectTask>>;
  finalText?: string;
  cleanup?: string;
  agentActive?: boolean;
  humanPromise?: Promise<void> | null;
  transferActive?: boolean;
  transferController?: AbortController | null;
  transferPromise?: Promise<void>;
  expiryTimer?: ReturnType<typeof setTimeout>;
  expiryVersion?: number;
  sessionExpiresAt?: number | null;
  refused?: boolean;
  approvalExpired?: boolean;
  uncertainEffects?: boolean;
  approval?: { id: string; label: string; expiresAt?: number } | null;
  promise?: Promise<void>;
  initialization?: Promise<Session | null>;
  launchRetirement?: Promise<void>;
  closePromise?: Promise<void>;
  sessionCloseSettled?: boolean;
  setOwner: (owner: string) => void;
  addEvent: (kind: string, text: string) => void;
  settleApproval: (value: boolean) => void;
  askApproval: (label: string, expiresAt?: number, owner?: string) => Promise<boolean>;
  stop: (reason?: string) => void;
  close: () => Promise<void>;
}
export interface BrowserOwner {
  newContext: (options: BrowserContextOptions, run: Run) => Promise<BrowserContext>;
}
export interface RunOptions {
  origin: string;
  apiKey: string | undefined;
  models: Models;
  run: Run;
}
export function requireSession(run: Run): Session {
  if (!run.session) {
    throw new Error('The run has no browser session.');
  }
  return run.session;
}
export function requirePage(page: Page | null | undefined): Page {
  if (!page) {
    throw new Error('The browser page is unavailable.');
  }
  return page;
}
