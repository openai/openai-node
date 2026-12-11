import { expectTypeOf, test } from 'vitest';
import type OpenAI from 'openai';
import type {
  BetaResponseInputContent,
  BetaResponseInputItem,
  BetaResponseInputMessageContentList,
  BetaResponsesClientEvent,
} from 'openai/resources/beta/responses/responses';
import type {
  ResponseInputContent,
  ResponseInputItem,
  ResponseInputMessageContentList,
  ResponseMediaUserMessage,
  ResponsesClientEvent,
} from 'openai/resources/responses/responses';

type Input = Parameters<OpenAI['responses']['create']>[0]['input'];
type BetaInput = Parameters<OpenAI['beta']['responses']['create']>[0]['input'];

type SocketInput = ResponsesClientEvent.ResponseCreate['input'];
type BetaSocketInput = BetaResponsesClientEvent.ResponseCreate['input'];

type ConversationItem = NonNullable<
  NonNullable<Parameters<OpenAI['conversations']['create']>[0]>['items']
>[number];
type AppendedItem = Parameters<OpenAI['conversations']['items']['create']>[1]['items'][number];
type TimingItem = Extract<
  ResponseInputItem,
  { type: 'clock_call' | 'clock_call_output' | 'reasoning_deadline' | 'current_time_reminder' }
>;

test('timing items replay in Responses, but cannot be written to Conversations', () => {
  type Update = Extract<ResponseInputItem, { type: 'configuration_update' }>;
  expectTypeOf<Update>().not.toBeNever();
  expectTypeOf<Update[]>().toExtend<Input>();
  expectTypeOf<Update[]>().toExtend<BetaInput>();
  expectTypeOf<Extract<Update, ConversationItem>>().toBeNever();
  expectTypeOf<Extract<Update, AppendedItem>>().toBeNever();
  expectTypeOf<TimingItem['type']>().toEqualTypeOf<
    'clock_call' | 'clock_call_output' | 'reasoning_deadline' | 'current_time_reminder'
  >();
  expectTypeOf<TimingItem[]>().toExtend<Input>();
  expectTypeOf<TimingItem[]>().toExtend<BetaInput>();
  expectTypeOf<TimingItem[]>().toExtend<SocketInput>();
  expectTypeOf<TimingItem[]>().toExtend<BetaSocketInput>();
  expectTypeOf<Extract<TimingItem, ConversationItem>>().toBeNever();
  expectTypeOf<Extract<TimingItem, AppendedItem>>().toBeNever();
  expectTypeOf<{ id: string }>().toExtend<ConversationItem>();
  expectTypeOf<{ id: string }>().toExtend<AppendedItem>();
});

interface Clock {
  type: 'clock';
}
interface Video {
  type: 'video_read';
  execution: 'client';
}
type ReplayTool<Item> = Item extends {
  type: 'additional_tools' | 'tool_search_output';
  tools: (infer Tool)[];
}
  ? Tool
  : never;

test('creation, replay, compaction, and token counting each use their supported tools', () => {
  type Stable = OpenAI['responses'];
  type Beta = OpenAI['beta']['responses'];
  type Replay = ReplayTool<ResponseInputItem> | ReplayTool<BetaResponseInputItem>;
  type Compact = NonNullable<Parameters<Stable['compact']>[0]['tools']>[number];
  type BetaCompact = NonNullable<Parameters<Beta['compact']>[0]['tools']>[number];
  type Count = NonNullable<NonNullable<Parameters<Stable['inputTokens']['count']>[0]>['tools']>[number];
  type BetaCount = NonNullable<NonNullable<Parameters<Beta['inputTokens']['count']>[0]>['tools']>[number];
  expectTypeOf<(Clock | Video)[]>().toExtend<Parameters<Stable['create']>[0]['tools']>();
  expectTypeOf<(Clock | Video)[]>().toExtend<Parameters<Beta['create']>[0]['tools']>();
  expectTypeOf<Clock>().not.toExtend<Replay>();
  expectTypeOf<Video>().not.toExtend<Replay>();
  expectTypeOf<Clock>().toExtend<Compact>();
  expectTypeOf<Clock>().toExtend<BetaCompact>();
  expectTypeOf<Clock>().toExtend<Count>();
  expectTypeOf<Clock>().toExtend<BetaCount>();
  expectTypeOf<Video>().toExtend<Compact>();
  expectTypeOf<Video>().toExtend<BetaCompact>();
  expectTypeOf<Video>().not.toExtend<Count | BetaCount>();
});

interface Audio {
  type: 'input_audio';
}
type Uploaded = Audio & { file_id: string };
type Inline = Audio & { audio_url: string };
interface Message<Part, Role extends string = 'user'> {
  role: Role;
  content: Part[];
}

test('compact accepts video history while Conversations and token counting exclude it', () => {
  type Client = Message<{ type: 'input_video_reference'; execution: 'client'; video_id: string }>;
  type Hosted = Message<{ type: 'input_video_reference'; execution: 'server'; file_id: string }>;
  type VideoReplay = Extract<
    ResponseInputItem,
    {
      type:
        | 'video_metadata_call'
        | 'video_metadata_call_output'
        | 'video_read_call'
        | 'video_read_call_output';
    }
  >;
  expectTypeOf<Client | Hosted>().toExtend<ResponseMediaUserMessage>();
  expectTypeOf<(ResponseMediaUserMessage | VideoReplay)[]>().toExtend<Input>();
  expectTypeOf<VideoReplay>().not.toBeNever();
  type ElementOf<T> = T extends readonly (infer Item)[] ? Item : never;
  type Stable = OpenAI['responses'];
  type Beta = OpenAI['beta']['responses'];
  type VideoHistory = (Client | Hosted | VideoReplay)[];
  expectTypeOf<VideoHistory>().toExtend<Parameters<Stable['compact']>[0]['input']>();
  expectTypeOf<VideoHistory>().toExtend<Parameters<Beta['compact']>[0]['input']>();
  type ContextItem = ElementOf<
    | NonNullable<Parameters<Stable['inputTokens']['count']>[0]>['input']
    | NonNullable<Parameters<Beta['inputTokens']['count']>[0]>['input']
  >;
  expectTypeOf<TimingItem>().toExtend<ContextItem>();
  expectTypeOf<Extract<Client | Hosted | VideoReplay, ContextItem>>().toBeNever();
  expectTypeOf<(Client | Hosted | VideoReplay)[]>().toExtend<BetaInput>();
  expectTypeOf<
    Extract<Client | Hosted | ResponseMediaUserMessage | VideoReplay, ConversationItem>
  >().toBeNever();
  expectTypeOf<Extract<Client | Hosted | ResponseMediaUserMessage | VideoReplay, AppendedItem>>().toBeNever();
});

test('only user messages with a single source per audio part can be submitted', () => {
  type Mixed = Message<
    Uploaded | Inline | { type: 'input_text'; text: string } | { type: 'input_image'; image_url: string }
  >;
  expectTypeOf<Mixed[]>().toExtend<Input>();
  expectTypeOf<Mixed[]>().toExtend<BetaInput>();
  expectTypeOf<Mixed[]>().toExtend<SocketInput>();
  expectTypeOf<Mixed[]>().toExtend<BetaSocketInput>();

  expectTypeOf<Message<Audio>[]>().not.toExtend<Input | SocketInput>();
  expectTypeOf<Message<Uploaded & Inline>[]>().not.toExtend<Input | SocketInput>();
  expectTypeOf<Message<Uploaded, 'developer'>[]>().not.toExtend<Input | SocketInput>();
  expectTypeOf<Message<Audio>[]>().not.toExtend<BetaInput | BetaSocketInput>();
  expectTypeOf<Message<Uploaded & Inline>[]>().not.toExtend<BetaInput | BetaSocketInput>();
  expectTypeOf<Message<Inline, 'system'>[]>().not.toExtend<BetaInput | BetaSocketInput>();
});

test('the ordinary input list keeps its published text, image, and file types', () => {
  expectTypeOf<ResponseInputContent[]>().toEqualTypeOf<ResponseInputMessageContentList>();
  expectTypeOf<BetaResponseInputContent[]>().toEqualTypeOf<BetaResponseInputMessageContentList>();
  expectTypeOf<Audio>().not.toExtend<ResponseInputContent | BetaResponseInputContent>();
});

type StableListedMessage = Extract<
  Awaited<ReturnType<OpenAI['responses']['inputItems']['list']>>['data'][number],
  { type: 'message' }
>;
type BetaListedMessage = Extract<
  Awaited<ReturnType<OpenAI['beta']['responses']['inputItems']['list']>>['data'][number],
  { type: 'message' }
>;

test('stored audio can omit the original source', () => {
  expectTypeOf<Audio>().toExtend<StableListedMessage['content'][number]>();
  expectTypeOf<Audio>().toExtend<BetaListedMessage['content'][number]>();
});

test('client and implicit metadata require a frame rate and only the server can return diagnostics', () => {
  interface Metadata {
    width: number;
    height: number;
    duration_seconds: number;
    has_audio: boolean;
  }
  interface Result<Output> {
    type: 'video_metadata_call_output';
    call_id: string;
    output: Output;
  }
  type Client = Result<Metadata & { source_fps: number }>;
  type Hosted = Result<(Metadata & { source_fps?: number | null }) | string> & { execution: 'server' };
  type Valid = Client | (Client & { execution: 'client' }) | Hosted;
  expectTypeOf<Valid[]>().toExtend<Input>();
  expectTypeOf<Valid[]>().toExtend<BetaInput>();
  expectTypeOf<Valid[]>().toExtend<SocketInput>();
  expectTypeOf<Valid[]>().toExtend<BetaSocketInput>();
  type BetaMetadata = Extract<BetaResponseInputItem, { type: 'video_metadata_call_output' }>;
  expectTypeOf<NonNullable<BetaMetadata['agent']>>().toExtend<{ agent_name: string }>();

  type InvalidOutput = Result<Metadata> | Result<Metadata & { source_fps: null }> | Result<string>;
  type Invalid = InvalidOutput | (InvalidOutput & { execution: 'client' });
  type ElementOf<T> = T extends readonly (infer Item)[] ? Item : never;
  type Accepted =
    | ResponseInputItem
    | BetaResponseInputItem
    | ElementOf<Input | BetaInput | SocketInput | BetaSocketInput>;
  expectTypeOf<Extract<Invalid, Accepted>>().toBeNever();
});
