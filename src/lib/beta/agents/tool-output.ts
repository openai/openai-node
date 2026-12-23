import { hasOwn, isObj } from '../../../internal/utils/values';
import type { InputContentParam } from '../../../resources/beta/agents/agents';

/**
 * Recognizes supported content blocks without confusing JSON business data with content.
 * @internal
 */
export function isInputContent(value: unknown): value is InputContentParam {
  if (!isObj(value)) {
    return false;
  }
  const content = value;
  let field: string;
  if (content['type'] === 'input_text') {
    field = 'text';
  } else if (content['type'] === 'input_image') {
    field = 'image_url';
  } else {
    return false;
  }
  return hasOwn(content, 'type') && hasOwn(content, field) && typeof content[field] === 'string';
}

/** Distinguish explicit failures from ordinary JSON across ESM and CJS imports. @internal */
export const failureReason = Symbol.for('openai.beta.agents.toolFailure');

interface AgentToolFailure {
  readonly [failureReason]: string;
}

/**
 * Return this value from a local Agents tool to submit a failed call.
 * The model receives the message verbatim. Only include information safe to share.
 * Throw unexpected errors instead to keep their details local.
 */
export function toolFailure(message: string): AgentToolFailure {
  return Object.freeze({ [failureReason]: message });
}
