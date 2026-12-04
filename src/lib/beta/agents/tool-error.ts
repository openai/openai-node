/** Identifies one function call across session turns, including subagent turns. */
export interface AgentToolContext {
  readonly tool_name: string;
  readonly session_id: string;
  readonly turn_id: string;
  readonly call_id: string;
}

/**
 * Beta diagnostic for logging or monitoring failures from local `toolHandlers`.
 * The original error is local only; API and transport failures propagate separately.
 */
export interface AgentToolError extends AgentToolContext {
  readonly error: unknown;
  readonly stage: 'arguments' | 'execution' | 'output';
}
