import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, rm, stat } from 'node:fs/promises';
import { runExample, requireEnvironment } from '../../scripts/example-process.mts';

const directory = new URL('.', import.meta.url);
async function assertPNG(filename: string) {
  const data = await readFile(new URL(filename, directory));
  assert.ok(data.length > 24, 'Image must contain data');
  assert.ok(data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'Image must be PNG');
  assert.ok(data.readUInt32BE(16) > 0 && data.readUInt32BE(20) > 0, 'Image must have dimensions');
}

test('generate, edit, and stream real images', async () => {
  requireEnvironment('OPENAI_API_KEY');
  const files = [
    'generated.png',
    'edited.png',
    'final_image.png',
    'partial_1.png',
    'partial_2.png',
    'partial_3.png',
  ];
  await Promise.all(
    files.map(async (file) => {
      const exists = await stat(new URL(file, directory))
        .then(() => true)
        .catch(() => false);
      assert.equal(exists, false, `Move existing ${file} before testing`);
    }),
  );
  try {
    await runExample(directory, 'picture', [/Saved image to/u], [], { timeout: 600_000 });
    await assertPNG('generated.png');
    await runExample(directory, 'picture', [/Saved image to/u], ['generated.png'], { timeout: 600_000 });
    await assertPNG('edited.png');
    await runExample(directory, 'image-stream', [/Final image completed!/u], [], { timeout: 600_000 });
    await assertPNG('final_image.png');
  } finally {
    await Promise.all(files.map((file) => rm(new URL(file, directory), { force: true })));
  }
});
