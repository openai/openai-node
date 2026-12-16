import { spawnSync } from 'node:child_process';

function checkExample(code: string) {
  const result = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
        import { warnAboutRetirements } from './scripts/example-retirements.mts';
        warnAboutRetirements('example.ts', ${JSON.stringify(code)});
      `,
    ],
    { encoding: 'utf-8' },
  );
  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
  return result.stderr;
}

describe('example retirement warnings', () => {
  test('reports the file, line, date and schedule for exact literals without executing the example', () => {
    const warnings = checkExample(
      [
        'throw new Error("this example must never run");',
        'const model: string = process.env.MODEL ?? "gpt-4o-mini-tts";',
        'const fallback = `whisper-1`;',
        'const snapshot = "gpt-4.1-2025-04-14";',
      ].join('\n'),
    );
    expect(warnings).toContain('example.ts:2: gpt-4o-mini-tts has a scheduled shutdown on 2027-01-06');
    expect(warnings).toContain('example.ts:3: whisper-1 has a scheduled shutdown on 2027-02-26');
    expect(warnings).toContain('example.ts:4: gpt-4.1-2025-04-14 has a scheduled shutdown on 2027-01-14');
    expect(warnings).toContain('https://developers.openai.com/api/docs/deprecations');
    expect(warnings.trim().split('\n')).toHaveLength(3);
  });

  test('warns when examples reintroduce retired aliases or snapshots', () => {
    const warnings = checkExample(
      'const models = ["gpt-5-mini", "gpt-5-nano-2025-08-07", "o3", "o3-pro-2025-06-10", "ft:o3:org:name:id", "gpt-5-preview"];',
    );
    for (const id of ['gpt-5-mini', 'gpt-5-nano-2025-08-07', 'o3', 'o3-pro-2025-06-10']) {
      expect(warnings).toContain(`example.ts:1: ${id} has a scheduled shutdown on 2026-12-11`);
    }
    expect(warnings.trim().split('\n')).toHaveLength(4);
  });

  test('skips comments, computed IDs, fine-tunes, lookalikes and unknown values', () => {
    expect(
      checkExample(
        [
          '// model: "whisper-1"',
          `const computed = \`gpt-\${version}\`;`,
          'const models = ["ft:gpt-4.1:example", "gpt-live-1.1", "gpt-4.1-extra", "future-model", "toString"];',
        ].join('\n'),
      ),
    ).toBe('');
  });
});
