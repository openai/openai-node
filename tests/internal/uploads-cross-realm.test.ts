import { runInNewContext } from 'node:vm';
import OpenAI, { toFile, toStreamingFile } from 'openai';
import type { Fetch } from 'openai/internal/builtin-types';

interface BufferCase {
  name: string;
  make: () => ArrayBuffer | Uint8Array | DataView;
  expected: number[];
}

const cases: BufferCase[] = [
  {
    name: 'foreign ArrayBuffer',
    // SAFETY: The controlled VM expression constructs this cross-realm fixture; the test keeps its foreign prototype while inspecting the declared value.
    make: () => runInNewContext('new Uint8Array([0, 1, 127, 255]).buffer') as ArrayBuffer,
    expected: [0, 1, 127, 255],
  },
  {
    name: 'empty foreign ArrayBuffer',
    // SAFETY: The controlled VM expression constructs this cross-realm fixture; the test keeps its foreign prototype while inspecting the declared value.
    make: () => runInNewContext('new ArrayBuffer(0)') as ArrayBuffer,
    expected: [],
  },
  {
    name: 'native ArrayBuffer',
    make: () => new Uint8Array([0, 1, 127, 255]).buffer,
    expected: [0, 1, 127, 255],
  },
  {
    name: 'foreign typed-array slice',
    make: () =>
      // SAFETY: The controlled VM expression constructs this cross-realm fixture; the test keeps its foreign prototype while inspecting the declared value.
      runInNewContext('new Uint8Array(new Uint8Array([0, 1, 127, 255]).buffer, 1, 2)') as Uint8Array,
    expected: [1, 127],
  },
  {
    name: 'foreign DataView slice',
    // SAFETY: The controlled VM expression constructs this cross-realm fixture; the test keeps its foreign prototype while inspecting the declared value.
    make: () => runInNewContext('new DataView(new Uint8Array([0, 1, 127, 255]).buffer, 1, 2)') as DataView,
    expected: [1, 127],
  },
];

function uploadClient() {
  const files: File[] = [];
  const transport: Fetch = async (_input, init) => {
    const form = await new Response(init?.body, { headers: new Headers(init?.headers) }).formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      throw new Error('Expected a multipart file');
    }
    expect(form.get('purpose')).toBe('assistants');
    files.push(file);
    return Response.json({ id: 'file_test', object: 'file' });
  };
  return {
    files,
    client: new OpenAI({
      apiKey: 'synthetic-test-key',
      baseURL: 'https://example.test',
      fetch: Object.assign(transport, { Response }),
      maxRetries: 0,
    }),
  };
}

describe.each(cases)('$name upload bytes', ({ make, expected }) => {
  test.each(['direct', 'chunked'])('buffers %s input with toFile', async (mode) => {
    const value = make();
    const chunks = {
      async *[Symbol.asyncIterator]() {
        yield value;
      },
    };
    const file = await toFile(mode === 'direct' ? value : chunks, 'bytes.bin', {
      type: 'application/octet-stream',
      lastModified: 123,
    });

    expect(file.name).toBe('bytes.bin');
    expect(file.type).toBe('application/octet-stream');
    expect(file.lastModified).toBe(123);
    expect([...new Uint8Array(await file.arrayBuffer())]).toEqual(expected);
  });

  test.each(['wrapped', 'iterable', 'readable'] as const)(
    'streams %s input through files.create',
    async (mode) => {
      const value = make();
      const chunks = {
        name: 'bytes.bin',
        async *[Symbol.asyncIterator]() {
          yield value;
        },
      };
      const inputs = {
        wrapped: () => toStreamingFile(chunks, 'bytes.bin'),
        iterable: () => chunks,
        readable: () =>
          Object.assign(
            new ReadableStream({
              start(controller) {
                controller.enqueue(value);
                controller.close();
              },
            }),
            { name: 'bytes.bin' },
          ),
      };
      const { client, files } = uploadClient();
      const input = inputs[mode]();
      await expect(client.files.create({ file: input, purpose: 'assistants' })).resolves.toHaveProperty(
        'id',
        'file_test',
      );

      expect(files).toHaveLength(1);
      const [uploaded] = files;
      if (!uploaded) {
        throw new Error('The transport did not receive an uploaded file');
      }
      expect(uploaded.name).toBe('bytes.bin');
      expect([...new Uint8Array(await uploaded.arrayBuffer())]).toEqual(expected);
    },
  );
});

async function* reusedChunks() {
  const bytes = new Uint8Array([1, 2]);
  yield bytes.buffer;
  bytes.set([3, 4]);
  yield new DataView(bytes.buffer, 1, 1);
  bytes.set([5, 6]);
  yield Object.assign(bytes.subarray(0, 1), { type: 'application/x-bytes' });
  bytes.fill(0);
}

async function* transferredChunks() {
  const first = new Uint8Array([11, 22]).buffer;
  yield first;
  structuredClone(first, { transfer: [first] });
  const second = new Uint8Array([33, 44, 55, 66]).buffer;
  yield new DataView(second, 1, 2);
  structuredClone(second, { transfer: [second] });
}

describe.each([
  { kind: 'reused', chunks: reusedChunks, expected: [1, 2, 4, 5] },
  { kind: 'transferred', chunks: transferredChunks, expected: [11, 22, 44, 55] },
])('$kind byte ranges', ({ kind, chunks, expected }) => {
  test.each(['buffered', 'streamed', 'iterable'] as const)(
    'preserves bytes during %s uploads',
    async (mode) => {
      const inputs = {
        buffered: () => toFile(chunks(), 'bytes.bin'),
        streamed: () => toStreamingFile(chunks(), 'bytes.bin'),
        iterable: chunks,
      };
      const { client, files } = uploadClient();
      await client.files.create({ file: await inputs[mode](), purpose: 'assistants' });

      expect(files).toHaveLength(1);
      const [uploaded] = files;
      if (!uploaded) {
        throw new Error('The transport did not receive an uploaded file');
      }
      if (mode === 'buffered' && kind === 'reused') {
        expect(uploaded.type).toBe('application/x-bytes');
      }
      expect([...new Uint8Array(await uploaded.arrayBuffer())]).toEqual(expected);
    },
  );
});

test.each([
  { name: 'a string-tag lookalike', value: { byteLength: 4, [Symbol.toStringTag]: 'ArrayBuffer' } },
  { name: 'a SharedArrayBuffer', value: new SharedArrayBuffer(4) },
])('does not accept $name as an ArrayBuffer', async ({ value }) => {
  // @ts-expect-error Neither input is a supported ArrayBuffer upload part.
  await expect(toFile(value, 'invalid.bin')).rejects.toThrow('Unexpected data type');

  const chunks = {
    async *[Symbol.asyncIterator]() {
      yield value;
    },
  };
  const { client, files } = uploadClient();
  // @ts-expect-error Invalid chunks are deliberately supplied to the public streaming boundary.
  const file = toStreamingFile(chunks, 'invalid.bin');
  await expect(client.files.create({ file, purpose: 'assistants' })).rejects.toHaveProperty(
    'cause.message',
    expect.stringContaining('Invalid streaming file chunk'),
  );
  expect(files).toHaveLength(0);
});
