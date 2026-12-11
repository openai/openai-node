import type {
  FunctionTool,
  ResponseCreateParamsBase,
  ResponseInputItem,
  ResponseOutputItem,
  ResponseToolSearchOutputItem,
  ResponseToolSearchOutputItemParam,
  ResponsesClientEvent,
  Tool,
} from 'openai/resources/responses/responses';
import type { InputTokenCountParams } from 'openai/resources/responses/input-tokens';
import type {
  BetaFunctionTool,
  BetaResponseToolSearchOutputItem,
  BetaResponseToolSearchOutputItemParam,
  BetaResponseInputItem,
  BetaResponseOutputItem,
  BetaResponsesClientEvent,
  BetaTool,
  ResponseCreateParamsBase as BetaResponseCreateParamsBase,
} from 'openai/resources/beta/responses/responses';
import type { InputTokenCountParams as BetaInputTokenCountParams } from 'openai/resources/beta/responses/input-tokens';
import type { ChatCompletionTool } from 'openai/resources/chat/completions';
import type {
  AutoParseableResponseTool,
  ParseableToolsParams,
  ResponseCreateParamsWithTools,
} from 'openai/lib/ResponsesParser';

type Assert<Condition extends true> = Condition;
type IsAssignable<Source, Target> = [Source] extends [Target] ? true : false;
type IsEqual<Left, Right> =
  (<T>() => T extends Left ? 1 : 2) extends <T>() => T extends Right ? 1 : 2 ? true : false;

// Every previously supported tool remains available. Only response creation
// supports video reads, and replaying a tool list also excludes the clock.
type ContextTools<T> = Exclude<T, { type: 'video_read' }>;
type ReplayTools<T> = Exclude<T, { type: 'clock' | 'video_read' }>;
type _StableInputTokenTools = Assert<
  IsEqual<NonNullable<InputTokenCountParams['tools']>[number], ContextTools<Tool>>
>;
type _StableCreateToolsStayShared = Assert<
  IsEqual<NonNullable<ResponseCreateParamsBase['tools']>[number], Tool>
>;
type _StableClientEventToolsStayShared = Assert<
  IsEqual<NonNullable<ResponsesClientEvent.ResponseCreate['tools']>[number], Tool>
>;
type _StableToolSearchOutputTools = Assert<
  IsEqual<ResponseToolSearchOutputItemParam['tools'][number], ReplayTools<Tool>>
>;
type _StableAdditionalTools = Assert<
  IsEqual<ResponseInputItem.AdditionalTools['tools'][number], ReplayTools<Tool>>
>;

type _BetaInputTokenTools = Assert<
  IsEqual<NonNullable<BetaInputTokenCountParams['tools']>[number], ContextTools<BetaTool>>
>;
type _BetaCreateToolsStayShared = Assert<
  IsEqual<NonNullable<BetaResponseCreateParamsBase['tools']>[number], BetaTool>
>;
type _BetaClientEventToolsStayShared = Assert<
  IsEqual<NonNullable<BetaResponsesClientEvent.ResponseCreate['tools']>[number], BetaTool>
>;
type _BetaToolSearchOutputTools = Assert<
  IsEqual<BetaResponseToolSearchOutputItemParam['tools'][number], ReplayTools<BetaTool>>
>;

// An equivalent array element union can still lose the published nested names.
type _StableToolSearchNames = Assert<
  IsAssignable<
    | ResponseToolSearchOutputItemParam.Mcp
    | ResponseToolSearchOutputItemParam.CodeInterpreter
    | ResponseToolSearchOutputItemParam.ProgrammaticToolCalling
    | ResponseToolSearchOutputItemParam.ImageGeneration
    | ResponseToolSearchOutputItemParam.LocalShell,
    ResponseToolSearchOutputItemParam['tools'][number]
  >
>;
type _BetaToolSearchNames = Assert<
  IsAssignable<
    | BetaResponseToolSearchOutputItemParam.Mcp
    | BetaResponseToolSearchOutputItemParam.CodeInterpreter
    | BetaResponseToolSearchOutputItemParam.ProgrammaticToolCalling
    | BetaResponseToolSearchOutputItemParam.ImageGeneration
    | BetaResponseToolSearchOutputItemParam.LocalShell,
    BetaResponseToolSearchOutputItemParam['tools'][number]
  >
>;
type _BetaAdditionalTools = Assert<
  IsEqual<BetaResponseInputItem.AdditionalTools['tools'][number], ReplayTools<BetaTool>>
>;

// output_schema remains public, typed, and optional-nullable on the shared tool.
type _StableFunctionToolMayOmitOutputSchema = Assert<
  IsAssignable<
    {
      name: string;
      parameters: Record<string, unknown> | null;
      strict: boolean | null;
      type: 'function';
    },
    FunctionTool
  >
>;
type _StableAdditionalToolsAreReplayable = Assert<
  IsAssignable<
    Pick<ResponseOutputItem.AdditionalTools, 'tools'>,
    Pick<ResponseInputItem.AdditionalTools, 'tools'>
  >
>;

type _BetaFunctionToolMayOmitOutputSchema = Assert<
  IsAssignable<
    {
      name: string;
      parameters: Record<string, unknown> | null;
      strict: boolean | null;
      type: 'function';
    },
    BetaFunctionTool
  >
>;
type _BetaAdditionalToolsAreReplayable = Assert<
  IsAssignable<
    Pick<BetaResponseOutputItem.AdditionalTools, 'tools'>,
    Pick<BetaResponseInputItem.AdditionalTools, 'tools'>
  >
>;

// Preserve the hand-written parser helper's public source compatibility.
type ParserToolOptions = { name: string; arguments: unknown };
type _AutoParseableToolRemainsFunctionTool = Assert<
  IsAssignable<AutoParseableResponseTool<ParserToolOptions>, FunctionTool>
>;
type _ParseableToolsStillAcceptNull = Assert<IsAssignable<null, ParseableToolsParams>>;
type _ParseableToolsStillAcceptChatTools = Assert<IsAssignable<ChatCompletionTool, ParseableToolsParams>>;
type _ResponseCreateParamsWithToolsStillAcceptSharedTools = Assert<
  IsAssignable<{ tools?: Tool[] }, Pick<ResponseCreateParamsWithTools, 'tools'>>
>;

test('response tools and parser helpers stay backwards compatible', () => {
  expect(true).toBe(true);
});

test('returned tool-search items can be replayed in stable and beta create requests', () => {
  const returned: ResponseToolSearchOutputItem = {
    type: 'tool_search_output',
    id: 'tso_1',
    call_id: 'call_1',
    execution: 'server',
    status: 'completed',
    tools: [{ type: 'local_shell' }],
  };
  const betaReturned: BetaResponseToolSearchOutputItem = { ...returned, tools: [{ type: 'local_shell' }] };
  const stable: ResponseCreateParamsBase = { model: 'test-model', input: [returned] };
  const beta: BetaResponseCreateParamsBase = { model: 'test-model', input: [betaReturned] };
  expect(stable.input).toEqual([returned]);
  expect(beta.input).toEqual([betaReturned]);
});
