// Execute one validated action inside the disposable guest. The launcher holds the
// guest-wide flock for this process; input cannot choose a display, command, or path.
import { constants, fstatSync, read, write } from 'node:fs';
import { open, readFile, stat, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createConnection } from 'node:net';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const root = '/run/desktop';
const owner = '/run/desktop-owner';
const modifiers = {
  CTRL: 'Control_L',
  CONTROL: 'Control_L',
  SHIFT: 'Shift_L',
  ALT: 'Alt_L',
  META: 'Super_L',
  CMD: 'Super_L',
  SUPER: 'Super_L',
};
const keys = {
  ...modifiers,
  ENTER: 'Return',
  TAB: 'Tab',
  BACKSPACE: 'BackSpace',
  DELETE: 'Delete',
  ESC: 'Escape',
  ESCAPE: 'Escape',
  SPACE: 'space',
  ARROWUP: 'Up',
  ARROWDOWN: 'Down',
  ARROWLEFT: 'Left',
  ARROWRIGHT: 'Right',
  HOME: 'Home',
  END: 'End',
  PAGEUP: 'Page_Up',
  PAGEDOWN: 'Page_Down',
};
const buttons = { left: 1, wheel: 2, right: 3, back: 8, forward: 9 };
const fields = {
  click: ['x', 'y', 'button', 'keys'],
  double_click: ['x', 'y', 'keys'],
  drag: ['path', 'keys'],
  keypress: ['keys'],
  move: ['x', 'y', 'keys'],
  scroll: ['x', 'y', 'scroll_x', 'scroll_y', 'keys'],
  type: ['text'],
  wait: [],
  screenshot: [],
  ready: [],
  verify: [],
  seal: [],
};
function own<T extends object>(value: T, key: PropertyKey): key is keyof T {
  return Object.hasOwn(value, key);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function object(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new TypeError('Expected an action.');
  }
  return value;
}
function number(value: unknown, minimum: number, maximum: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum || value > maximum) {
    throw new TypeError('Invalid coordinate or amount.');
  }
  return value;
}
function point(value: Record<string, unknown>): [number, number] {
  return [number(value['x'], 0, 1023), number(value['y'], 0, 767)];
}
function string(value: unknown): string {
  if (typeof value !== 'string') {
    throw new TypeError('Expected a string.');
  }
  return value;
}
// oxlint-disable-next-line complexity -- Keep the fixed guest validation and its ownership checks together at the effect boundary.
function validate(raw: unknown) {
  const value = object(raw);
  const kind = string(value['type']);
  if (!own(fields, kind)) {
    throw new Error('Unsupported action.');
  }
  const allowed = fields[kind];
  if (
    !Object.hasOwn(fields, kind) ||
    !allowed ||
    Object.keys(value).some((key) => !['type', ...allowed].includes(key))
  ) {
    throw new Error('Unsupported action.');
  }
  if (['click', 'double_click', 'move', 'scroll'].includes(kind)) {
    point(value);
  }
  if (kind === 'click' && !Object.hasOwn(buttons, string(value['button']))) {
    throw new Error('Unsupported button.');
  }
  if (kind === 'scroll') {
    number(value['scroll_x'], -2048, 2048);
    number(value['scroll_y'], -2048, 2048);
  }
  const path: [number, number][] = [];
  if (kind === 'drag') {
    const supplied: unknown = value['path'];
    if (!Array.isArray(supplied) || supplied.length < 2 || supplied.length > 100) {
      throw new Error('Drag requires 2..100 points.');
    }
    for (const item of supplied) {
      const entry = object(item);
      if (Object.keys(entry).length !== 2) {
        throw new Error('Invalid drag point.');
      }
      path.push(point(entry));
    }
  }
  if (kind === 'type') {
    const text = string(value['text']);
    if (text.includes('\0') || !text.isWellFormed()) {
      throw new Error('Text must contain Unicode scalar values without NUL.');
    }
  }
  const suppliedKeys: unknown = value['keys'] ?? [];
  if (
    !Array.isArray(suppliedKeys) ||
    suppliedKeys.length > 5 ||
    (kind === 'keypress' && !suppliedKeys.length)
  ) {
    throw new Error('Invalid held keys.');
  }
  const mapped: string[] = [];
  for (const [index, key] of suppliedKeys.entries()) {
    const name = string(key).toUpperCase();
    const terminal = kind === 'keypress' && index === suppliedKeys.length - 1;
    const choices = terminal ? keys : modifiers;
    if (terminal && Object.hasOwn(modifiers, name)) {
      throw new Error('Keypress requires a final nonmodifier key.');
    }
    let actual: string | undefined;
    if (own(choices, name)) {
      actual = choices[name];
    } else if (terminal && /^[A-Z]$/u.test(name)) {
      actual = name.toLowerCase();
    }
    if (!actual || mapped.includes(actual)) {
      throw new Error('Unsupported or duplicate key.');
    }
    mapped.push(actual);
  }
  return { kind, value, keys: mapped, path };
}
async function cmd(binary: string, ...args: string[]) {
  const { stdout } = await promisify(execFile)(binary, args, {
    timeout: 5000,
    maxBuffer: 1024 * 1024,
    encoding: 'buffer',
  });
  return stdout;
}
async function xdo(...args: (string | number)[]) {
  await cmd('xdotool', ...args.map(String));
}
async function receipt(path: string): Promise<Buffer | null> {
  try {
    // oxlint-disable-next-line no-bitwise -- Refuse symlinks and nonblocking special files.
    const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > 8192) {
        return null;
      }
      const data = Buffer.alloc(8193);
      const { bytesRead } = await file.read(data, 0, data.length, 0);
      return bytesRead <= 8192 ? data.subarray(0, bytesRead) : null;
    } finally {
      await file.close();
    }
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'ENOENT' ? Buffer.alloc(0) : null;
  }
}
export async function inspectOutputs() {
  const [text, raw] = await Promise.all([receipt(`${root}/result.txt`), receipt(`${owner}/events.jsonl`)]);
  const expected = `${JSON.stringify({ id: 'D-2201', action: 'route' })}\n`;
  return {
    ok: true,
    file_matches:
      text?.toString() === 'Desktop receipt D-2201' || text?.toString() === 'Desktop receipt D-2201\n',
    browser_matches: raw?.toString() === expected,
    file_empty: text?.length === 0,
    browser_effects: raw === null ? null : raw.toString().split('\n').filter(Boolean).length,
  };
}
async function exists(path: string) {
  try {
    const info = await stat(path);
    return info.isFile();
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
      throw error;
    }
    return false;
  }
}
async function sealWriters() {
  const socket = createConnection(`${owner}/owner.sock`);
  socket.setTimeout(7000, () => socket.destroy(new Error('Fixture seal timed out.')));
  // oxlint-disable-next-line promise/avoid-new -- Await the fixed owner acknowledgement before reading final receipts.
  await new Promise<void>((resolve, reject) => {
    let acknowledgement = '';
    socket.on('connect', () => socket.write('seal\n'));
    socket.on('error', reject);
    socket.on('data', (data) => {
      acknowledgement += data.toString();
      if (acknowledgement === 'sealed\n') {
        resolve();
        socket.destroy();
      } else if (acknowledgement.length >= 7) {
        socket.destroy(new Error('Invalid fixture seal acknowledgement.'));
      }
    });
    socket.on('close', () => {
      if (acknowledgement !== 'sealed\n') {
        reject(new Error('Fixture did not stop its writers.'));
      }
    });
  });
}
// oxlint-disable-next-line complexity -- Keep the fixed guest validation and its ownership checks together at the effect boundary.
async function reply(action: ReturnType<typeof validate>) {
  const { kind, value, keys: held, path } = action;
  if (kind === 'ready') {
    return { ok: await exists(`${owner}/display-ready`) };
  }
  const sealed = `${owner}/sealed`;
  if ((await exists(sealed)) && !['seal', 'verify', 'screenshot'].includes(kind)) {
    return { ok: false, uncertain: false };
  }
  if (kind === 'seal' && !(await exists(sealed))) {
    await cmd('scrot', '--overwrite', `${owner}/final-frame.png`);
    await sealWriters();
    await writeFile(sealed, '', { flag: 'wx', mode: 0o600 });
  }
  if (kind === 'verify' || kind === 'seal') {
    return inspectOutputs();
  }
  if (kind === 'screenshot') {
    const directory = await mkdtemp(`${owner}/capture-`);
    try {
      const final = await exists(sealed);
      const screenshotPath = final ? `${owner}/final-frame.png` : `${directory}/frame.png`;
      if (!final) {
        await cmd('scrot', '--overwrite', screenshotPath);
      }
      const { size } = await stat(screenshotPath);
      if (size < 24 || size > 4 * 1024 * 1024) {
        throw new Error('Screenshot size limit.');
      }
      const png = await readFile(screenshotPath);
      if (
        !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
        png.readUInt32BE(16) !== 1024 ||
        png.readUInt32BE(20) !== 768
      ) {
        throw new Error('Screenshot viewport mismatch.');
      }
      return { ok: true, image_url: `data:image/png;base64,${png.toString('base64')}` };
    } finally {
      await rm(directory, { recursive: true });
    }
  }
  if (kind !== 'wait') {
    const proof = await inspectOutputs();
    if (proof.file_matches && proof.browser_matches) {
      return { ok: false, uncertain: false };
    }
  }
  const down: string[] = [];
  let mouseDown = false;
  const failures: unknown[] = [];
  try {
    for (const key of held) {
      down.push(key);
      // oxlint-disable-next-line no-await-in-loop -- Guest input and key release must execute in order within one held guest lock.
      await xdo('keydown', '--', key);
    }
    if (['click', 'double_click', 'move', 'scroll'].includes(kind)) {
      await xdo('mousemove', ...point(value));
    }
    if (kind === 'click') {
      const button = string(value['button']);
      if (!own(buttons, button)) {
        throw new Error('Unsupported button.');
      }
      await xdo('click', buttons[button]);
    } else if (kind === 'double_click') {
      await xdo('click', '--repeat', 2, '--delay', 80, 1);
    } else if (kind === 'drag') {
      const [first, ...rest] = path;
      if (!first) {
        throw new Error('Missing drag origin.');
      }
      await xdo('mousemove', ...first);
      mouseDown = true;
      await xdo('mousedown', 1);
      for (const item of rest) {
        // oxlint-disable-next-line no-await-in-loop -- Guest input and key release must execute in order within one held guest lock.
        await xdo('mousemove', ...item);
      }
    } else if (kind === 'scroll') {
      for (const [amount, negative, positive] of [
        [number(value['scroll_y'], -2048, 2048), 4, 5],
        [number(value['scroll_x'], -2048, 2048), 6, 7],
      ]) {
        if (amount && negative && positive) {
          // oxlint-disable-next-line no-await-in-loop -- Guest input and key release must execute in order within one held guest lock.
          await xdo(
            'click',
            '--repeat',
            Math.ceil(Math.abs(amount) / 120),
            '--delay',
            5,
            amount < 0 ? negative : positive,
          );
        }
      }
    } else if (kind === 'type') {
      await xdo(
        'type',
        '--delay',
        0,
        '--clearmodifiers',
        '--',
        string(value['text']).replaceAll('\r\n', '\r').replaceAll('\n', '\r'),
      );
    } else if (kind === 'wait') {
      await delay(250);
    }
  } finally {
    if (mouseDown) {
      try {
        await xdo('mouseup', 1);
      } catch (error) {
        failures.push(error);
      }
    }
    for (const key of down.toReversed()) {
      try {
        // oxlint-disable-next-line no-await-in-loop -- Guest input and key release must execute in order within one held guest lock.
        await xdo('keyup', '--', key);
      } catch (error) {
        failures.push(error);
      }
    }
  }
  if (failures.length) {
    throw new Error('Could not release guest input.');
  }
  return { ok: true };
}
async function main() {
  const service = process.argv[2] === '--service';
  if (!service && process.argv[2] !== '--stdio') {
    throw new Error('Use the fixed service or container bridge.');
  }
  const fd = service ? 3 : 0;
  if (service) {
    if (
      process.env['LISTEN_PID'] !== String(process.pid) ||
      process.env['LISTEN_FDS'] !== '1' ||
      !fstatSync(fd).isSocket()
    ) {
      throw new Error('One service-manager stream is required.');
    }
    // Match this process and inherited descriptor in kernel vsock diagnostics.
    // The peer filter admits only CID 2 (the host); another socket cannot authorize fd 3.
    const socketTable = await cmd(
      'ss',
      '--vsock',
      '--all',
      '--numeric',
      '--processes',
      '--no-header',
      'dst',
      '2',
    );
    const sockets = socketTable.toString();
    if (!sockets.includes(`pid=${process.pid},fd=3)`)) {
      throw new Error('Only the host may request desktop actions.');
    }
  }
  let result:
    | Awaited<ReturnType<typeof reply>>
    | { ok: false; uncertain: boolean; error: string }
    | undefined;
  let action: ReturnType<typeof validate> | undefined;
  try {
    const chunks: Buffer[] = [];
    let length = 0;
    const buffer = Buffer.alloc(16_385);
    while (true) {
      // oxlint-disable-next-line no-await-in-loop -- Guest input and key release must execute in order within one held guest lock.
      const { bytesRead } = await promisify(read)(fd, buffer, 0, buffer.length, null);
      if (!bytesRead) {
        break;
      }
      const chunk = Buffer.from(buffer.subarray(0, bytesRead));
      chunks.push(chunk);
      length += chunk.length;
      if (length > 16_384) {
        throw new Error('Action size limit exceeded.');
      }
      if (chunk.includes(10)) {
        break;
      }
    }
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    action = validate(JSON.parse(raw.split('\n')[0] ?? ''));
  } catch {
    result = { ok: false, uncertain: false, error: 'Unsupported or invalid action.' };
  }
  if (action) {
    try {
      result = await reply(action);
    } catch {
      result = {
        ok: false,
        uncertain: !['ready', 'verify', 'screenshot'].includes(action.kind),
        error: 'Desktop operation failed.',
      };
    }
  }
  const payload = Buffer.from(`${JSON.stringify(result)}\n`);
  if (payload.length > 6 * 1024 * 1024) {
    throw new Error('Action reply size limit exceeded.');
  }
  let sent = 0;
  while (sent < payload.length) {
    // oxlint-disable-next-line no-await-in-loop -- Guest input and key release must execute in order within one held guest lock.
    const { bytesWritten } = await promisify(write)(
      service ? fd : 1,
      payload,
      sent,
      payload.length - sent,
      null,
    );
    sent += bytesWritten;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
