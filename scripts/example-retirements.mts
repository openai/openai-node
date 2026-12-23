import ts from 'typescript';

// Offline snapshot of the shutdown schedule on 2026-12-15.
// Refresh exact IDs and dates from the schedule when it changes.
const schedule = 'https://developers.openai.com/api/docs/deprecations';
const shutdownDates = new Map([
  ['gpt-5', '2026-12-11'],
  ['gpt-5-2025-08-07', '2026-12-11'],
  ['gpt-5-mini', '2026-12-11'],
  ['gpt-5-mini-2025-08-07', '2026-12-11'],
  ['gpt-5-nano', '2026-12-11'],
  ['gpt-5-nano-2025-08-07', '2026-12-11'],
  ['gpt-5-pro', '2026-12-11'],
  ['gpt-5-pro-2025-10-06', '2026-12-11'],
  ['o3', '2026-12-11'],
  ['o3-2025-04-16', '2026-12-11'],
  ['o3-pro', '2026-12-11'],
  ['o3-pro-2025-06-10', '2026-12-11'],
  ['gpt-4o-mini-tts', '2027-01-06'],
  ['gpt-4o-mini-tts-2025-03-20', '2027-01-06'],
  ['gpt-4o-mini-tts-2025-12-15', '2027-01-06'],
  ['tts-1', '2027-01-06'],
  ['tts-1-hd', '2027-01-06'],
  ['gpt-4.1', '2027-01-14'],
  ['gpt-4.1-2025-04-14', '2027-01-14'],
  ['gpt-4.1-mini', '2027-01-14'],
  ['gpt-4.1-mini-2025-04-14', '2027-01-14'],
  ['gpt-4o', '2027-01-14'],
  ['gpt-4o-2024-08-06', '2027-01-14'],
  ['gpt-4o-2024-11-20', '2027-01-14'],
  ['gpt-4o-mini', '2027-01-14'],
  ['gpt-4o-mini-2024-07-18', '2027-01-14'],
  ['gpt-4o-audio', '2027-01-20'],
  ['gpt-4o-mini-audio', '2027-01-20'],
  ['gpt-4o-mini-realtime', '2027-01-20'],
  ['gpt-4o-mini-transcribe-2025-03-20', '2027-01-20'],
  ['gpt-4o-realtime', '2027-01-20'],
  ['gpt-audio', '2027-01-20'],
  ['gpt-audio-2025-08-28', '2027-01-20'],
  ['gpt-audio-mini', '2027-01-20'],
  ['gpt-audio-mini-2025-12-15', '2027-01-20'],
  ['gpt-realtime', '2027-01-20'],
  ['gpt-realtime-2025-08-28', '2027-01-20'],
  ['gpt-realtime-mini', '2027-01-20'],
  ['gpt-realtime-mini-2025-12-15', '2027-01-20'],
  ['gpt-5.5-cyber-preview', '2027-02-01'],
  ['gpt-image-2', '2027-02-10'],
  ['gpt-image-2-2026-04-21', '2027-02-10'],
  ['gpt-4o-mini-transcribe', '2027-02-26'],
  ['gpt-4o-mini-transcribe-2025-12-15', '2027-02-26'],
  ['gpt-4o-transcribe', '2027-02-26'],
  ['gpt-4o-transcribe-diarize', '2027-02-26'],
  ['whisper-1', '2027-02-26'],
  ['gpt-5.1', '2027-04-01'],
  ['gpt-5.1-2025-11-13', '2027-04-01'],
  ['gpt-5.3-codex', '2027-04-01'],
  ['gpt-5.4-nano', '2027-04-01'],
  ['gpt-5.4-nano-2026-03-17', '2027-04-01'],
  ['gpt-live-1', '2027-06-01'],
  ['gpt-realtime-2', '2027-06-01'],
]);

// Flag exact literals for review without running the example or changing its model.
export function warnAboutRetirements(filename: string, code: string): void {
  const source = ts.createSourceFile(filename, code, ts.ScriptTarget.Latest);
  function visit(node: ts.Node): void {
    if (ts.isStringLiteralLike(node)) {
      const shutdown = shutdownDates.get(node.text);
      if (shutdown) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        console.warn(
          `${filename}:${line}: ${node.text} has a scheduled shutdown on ${shutdown}. See ${schedule}`,
        );
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
