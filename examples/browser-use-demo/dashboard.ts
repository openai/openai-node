import type { DashboardState } from './server.ts';

type Snapshot = NonNullable<DashboardState['run']>;
type RequestBody = Record<string, string | number | boolean | null>;

function element<T extends HTMLElement>(id: string, expected: new () => T) {
  const node = document.querySelector(`#${id}`);
  if (!(node instanceof expected)) {
    throw new TypeError(`Unexpected or missing dashboard element #${id}`);
  }
  return node;
}

const byId = (id: string) => element(id, HTMLElement);
const api = element('api', HTMLSelectElement);
const mode = element('mode', HTMLSelectElement);
const start = element('start', HTMLButtonElement);
const screen = element('screen', HTMLImageElement);
const controls = element('human-controls', HTMLFieldSetElement);
const approve = element('approve', HTMLButtonElement);
const token = new URLSearchParams(location.hash.slice(1)).get('token') || '';
history.replaceState(null, '', location.pathname);

let current: DashboardState['run'] = null;
let liveAvailable: DashboardState['liveAvailable'] = { decisions: false, responses: false };
let busy = false;
let pictureURL: string | null = null;
let displayed: ReturnType<typeof binding> | null = null;
let polling = false;

const binding = (run: Snapshot) => ({
  runId: run.id,
  ownerVersion: run.ownerVersion,
  tabId: run.browser?.tabId ?? null,
  sequence: run.browser?.sequence ?? null,
});

function request(path: '/api/state'): Promise<DashboardState>;
function request(path: '/api/start', body: RequestBody): Promise<Snapshot>;
function request(path: string, body: RequestBody): Promise<{ accepted: boolean } | { stopped: boolean }>;
async function request(path: string, body?: RequestBody) {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'X-Demo-Token': token,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: 'no-store',
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || 'The request did not finish.');
  }
  return result;
}

function showError(error: unknown) {
  byId('message').textContent = error instanceof Error ? error.message : 'The request did not finish.';
}

function discardFrame() {
  screen.removeAttribute('src');
  if (pictureURL) {
    URL.revokeObjectURL(pictureURL);
  }
  pictureURL = null;
  displayed = null;
  byId('empty').hidden = false;
}

function renderSetup() {
  const active = Boolean(current && (current.owner !== 'stopped' || current.closing));
  const configured = (api.value === 'responses' || api.value === 'decisions') && liveAvailable[api.value];
  mode.disabled = active || busy;
  api.disabled = active || busy || mode.value === 'rehearsal';
  start.disabled = active || busy || (mode.value === 'live' && !configured);
  element('stop', HTMLButtonElement).disabled = !active || busy;
  const liveMessage = configured
    ? 'Live API configured on the local server.'
    : 'Configure a server key and model, or choose rehearsal.';
  byId('availability').textContent =
    mode.value === 'rehearsal' ? 'Scripted locally. No API key or request.' : liveMessage;
}

function matchesFrame() {
  return Boolean(
    current?.browser &&
    displayed?.runId === current.id &&
    displayed.ownerVersion === current.ownerVersion &&
    displayed.tabId === current.browser.tabId &&
    displayed.sequence === current.browser.sequence,
  );
}

function renderControls(human: boolean) {
  const frameCurrent = matchesFrame();
  element('take-control', HTMLButtonElement).disabled =
    busy || current?.owner !== 'agent' || current?.humanInputBusy || !frameCurrent;
  element('return-control', HTMLButtonElement).disabled = busy || !human;
  controls.hidden = !human;
  controls.disabled = busy || !human || !frameCurrent;
  screen.setAttribute('aria-disabled', String(!human || busy || !frameCurrent));
  byId('approval').hidden = !current?.approval;
  approve.disabled = busy || !current?.approval || !frameCurrent;
  element('refuse', HTMLButtonElement).disabled = busy || !current?.approval;
}

function renderDetails(run: Snapshot, human: boolean) {
  byId('status').textContent =
    run.status === 'complete' && run.owner === 'stopped' && !run.closing && run.result === 'verified'
      ? 'Verified'
      : run.status;
  byId('elapsed').textContent = `${(run.elapsedMs / 1000).toFixed(1)}s`;
  byId('requests').textContent = String(run.requests);
  byId('owner-status').textContent =
    {
      agent: 'Agent working',
      human: 'You control the browser',
      'draining-to-human': 'Waiting for agent work to finish…',
      'draining-to-agent': 'Reading the current page…',
      stopped: 'Session ended',
    }[run.owner] ?? run.owner;
  byId('session-expiry').textContent = run.sessionExpiresAt
    ? `Human control expires at ${new Date(run.sessionExpiresAt).toLocaleTimeString()}.`
    : '';
  const view = run.owner === 'stopped' ? 'Final checked browser image' : 'Live browser · view only';
  byId('view-kind').textContent = human ? 'Live browser · click to interact' : view;
  byId('snapshot-time').textContent = run.screenshotAt ? new Date(run.screenshotAt).toLocaleTimeString() : '';
  byId('approval-text').textContent = run.approval
    ? `Approve “${run.approval.label}” for this synthetic reservation?`
    : '';
  byId('timeline').replaceChildren(
    ...run.events.map((event) => {
      const line = document.createElement('li');
      const at = document.createElement('small');
      line.textContent = event.text;
      at.textContent = `${event.kind} · ${(event.atMs / 1000).toFixed(1)}s`;
      line.append(at);
      return line;
    }),
  );
}

function render() {
  renderSetup();
  const human = current?.owner === 'human' && !current.humanInputBusy && !current.uncertainEffects;
  renderControls(human);
  if (current) {
    renderDetails(current, human);
  }
}

async function refreshFrame(run: Snapshot) {
  const pair = run.owner === 'stopped' ? run.screenshotBinding : run.browser;
  if (!pair) {
    discardFrame();
    return;
  }
  const endpoint = run.owner === 'stopped' ? 'screenshot' : 'view';
  const response = await fetch(
    `/api/${endpoint}?run=${encodeURIComponent(run.id)}&tabId=${encodeURIComponent(pair.tabId)}&sequence=${pair.sequence}`,
    { headers: { 'X-Demo-Token': token }, cache: 'no-store' },
  );
  if (!response.ok) {
    if (current?.id === run.id) {
      discardFrame();
    }
    return;
  }
  const image = await response.blob();
  if (
    current?.id !== run.id ||
    current.ownerVersion !== run.ownerVersion ||
    (current.owner !== 'stopped' &&
      (current.browser?.tabId !== pair.tabId || current.browser?.sequence !== pair.sequence))
  ) {
    return;
  }
  const previous = pictureURL;
  const next = URL.createObjectURL(image);

  displayed = null;
  render();
  pictureURL = next;
  screen.src = next;
  if (previous) {
    URL.revokeObjectURL(previous);
  }
  await screen.decode();
  if (current !== run || pictureURL !== next) {
    return;
  }
  displayed = binding(run);
  byId('empty').hidden = true;
  render();
}

async function poll() {
  if (polling) {
    return;
  }
  polling = true;
  try {
    const state = await request('/api/state');
    const previous = current;
    ({ liveAvailable, run: current } = state);
    if (!current || previous?.id !== current.id || previous.ownerVersion !== current.ownerVersion) {
      discardFrame();
    }
    render();
    if (current) {
      await refreshFrame(current);
    }
  } catch (error) {
    showError(error);
    discardFrame();
  } finally {
    polling = false;
  }
}

async function control(path: string, extra: Record<string, string | number | boolean> = {}) {
  let frameControl;
  if (path === '/api/input') {
    frameControl = controls;
  } else if (path === '/api/approval' && extra['approved'] === true) {
    frameControl = approve;
  }
  if (!current || busy || frameControl?.disabled) {
    return;
  }
  busy = true;
  const run = current;
  render();
  try {
    await request(path, { ...(frameControl ? displayed : binding(run)), ...extra });
    byId('message').textContent = '';
  } catch (error) {
    showError(error);
  } finally {
    busy = false;
    await poll();
    render();
  }
}

mode.addEventListener('change', () => {
  api.value = mode.value === 'rehearsal' ? 'decisions' : 'responses';
  render();
});
api.addEventListener('change', render);
start.addEventListener('click', async () => {
  if (busy || start.disabled) {
    return;
  }
  busy = true;
  render();
  try {
    current = await request('/api/start', {
      taskId: 'reservation',
      api: api.value,
      mode: mode.value,
    });
    byId('message').textContent = '';
  } catch (error) {
    showError(error);
  } finally {
    busy = false;
    await poll();
    render();
  }
});
element('stop', HTMLButtonElement).addEventListener('click', () => control('/api/stop'));
element('take-control', HTMLButtonElement).addEventListener('click', () => control('/api/take-control'));
element('return-control', HTMLButtonElement).addEventListener('click', () => control('/api/return-control'));
async function submitApproval(approved: boolean) {
  if (current?.approval) {
    await control('/api/approval', { approvalId: current.approval.id, approved });
  }
}
approve.addEventListener('click', () => submitApproval(true));
element('refuse', HTMLButtonElement).addEventListener('click', () => submitApproval(false));
screen.addEventListener('click', (event) => {
  if (screen.getAttribute('aria-disabled') !== 'false') {
    return;
  }
  const rect = screen.getBoundingClientRect();
  return control('/api/input', {
    action: 'click',
    x: Math.floor(((event.clientX - rect.left) * 1024) / rect.width),
    y: Math.floor(((event.clientY - rect.top) * 720) / rect.height),
  });
});
byId('send-text').addEventListener('click', () =>
  control('/api/input', { action: 'type', text: element('human-text', HTMLTextAreaElement).value }),
);
byId('send-key').addEventListener('click', () =>
  control('/api/input', { action: 'key', key: element('human-key', HTMLSelectElement).value }),
);
byId('send-scroll').addEventListener('click', () =>
  control('/api/input', {
    action: 'scroll',
    direction: element('scroll-direction', HTMLSelectElement).value,
    amount: Number(element('scroll-amount', HTMLInputElement).value),
  }),
);
addEventListener('pagehide', discardFrame);
if (token) {
  await poll();
  setInterval(poll, 300);
} else {
  byId('message').textContent = 'Open the private link printed in your server terminal.';
  for (const input of [start, mode, api]) {
    input.disabled = true;
  }
}
