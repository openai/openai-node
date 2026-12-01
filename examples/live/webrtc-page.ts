import { connectLiveAudio } from './webrtc-browser.ts';

const connect = document.querySelector('#connect');
const stop = document.querySelector('#stop');
const status = document.querySelector('#status');
const transcript = document.querySelector('#transcript');
if (!(connect instanceof HTMLButtonElement) || !stop || !status || !transcript) {
  throw new Error('The Live example page is missing its controls.');
}
let connection: Awaited<ReturnType<typeof connectLiveAudio>> | undefined;
let input: MediaStream | undefined;
let attempt: AbortController | undefined;
const audio = new Audio();
audio.autoplay = true;
function close() {
  attempt?.abort();
  attempt = undefined;
  connection?.close();
  connection = undefined;
  for (const track of input?.getTracks() ?? []) {
    track.stop();
  }
  input = undefined;
  audio.srcObject = null;
}
connect.addEventListener('click', async () => {
  if (attempt) {
    return;
  }
  const current = new AbortController();
  attempt = current;
  connect.disabled = true;
  status.textContent = 'Connecting';
  const segments = new Map<string, HTMLDivElement>();
  transcript.replaceChildren();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    // Microphone permission cannot be aborted; dispose of a late result after Stop.
    if (current.signal.aborted) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      return;
    }
    input = stream;
    const connected = await connectLiveAudio(
      stream,
      (segment) => {
        if (!current.signal.aborted) {
          let row = segments.get(segment.id);
          if (!row) {
            row = document.createElement('div');
            row.dataset['segmentId'] = segment.id;
            segments.set(segment.id, row);
            transcript.append(row);
          }
          row.textContent = segment.text;
        }
      },
      (event) => {
        if (!current.signal.aborted) {
          audio.srcObject = event.streams[0] ?? new MediaStream([event.track]);
        }
      },
      current.signal,
    );
    if (current.signal.aborted) {
      connected.close();
      return;
    }
    connection = connected;
    status.textContent = 'Connected';
  } catch {
    if (attempt === current) {
      close();
      connect.disabled = false;
      status.textContent = 'Connection failed';
    }
  }
});
stop.addEventListener('click', () => {
  close();
  connect.disabled = false;
  status.textContent = 'Closed';
});
window.addEventListener('pagehide', close);
