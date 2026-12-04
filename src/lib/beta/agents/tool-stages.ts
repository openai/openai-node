import type { AgentToolHandler } from '../../agents/agent-session-stream';
import type { AgentToolContext, AgentToolError } from './tool-error';

/** @internal */
export const toolStages = Symbol.for('openai.beta.agents.toolStages');

/**
 * Marks handlers that accept stage updates, including across ESM/CJS imports.
 * @internal
 */
export type StagedToolHandler = ((
  arguments_: Parameters<AgentToolHandler>[0],
  setStage?: (stage: AgentToolError['stage']) => void,
) => ReturnType<AgentToolHandler>) & { [toolStages]?: true };

/** @internal */
export type ContextToolHandler = (
  args: Parameters<AgentToolHandler>[0],
  context: AgentToolContext,
) => ReturnType<AgentToolHandler>;

/** Opt in to receiving call identity without changing existing callbacks' arguments. @internal */
export const toolContext = Symbol.for('openai.beta.agents.toolContext');

/** @internal */
export function acceptsToolContext(
  handler: StagedToolHandler,
): handler is StagedToolHandler & ContextToolHandler {
  return Object.getOwnPropertyDescriptor(handler, toolContext)?.value === true;
}
