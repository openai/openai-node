# Check job inputs without sending requests

Use `job-inputs.ts` to warn about selected incompatible settings, image URL syntax and common strict-schema mistakes before starting a job. These checks are optional examples. They do not change SDK behavior or block requests.

From the repository root, with the Node version in `.nvmrc`, run `node examples/client/job-input-demo.ts` or `pnpm --dir examples/client run check-job-inputs`. The offline demo prints four diagnostics, `requires_none_effort`, `image_url_syntax`, `schema_additional_properties` and `schema_required`. It needs no API key or network connection.

## Check your own inputs

To check several inputs without sending them to the API, pass one JSON array on standard input. For example, compare a Responses body that uses a retired prompt with one that supplies the input directly:

```sh
pnpm --dir examples/client --silent run check-job-inputs --stdin <<'JSON'
[
  {"check":"responses","value":{"prompt":{"id":"example"}}},
  {"check":"responses","value":{"input":"Hello"}}
]
JSON
```

The command prints one list of warnings per entry, in order. The first list contains `saved_prompts_deprecated` at `/prompt`. The second is empty. A warning does not set a failure exit code.

Each entry needs a `check` and a `value`. Use `responses` for the retired prompt check, `image` for a URL, `content` for a message's content array and `schema` for a strict schema. For `settings`, put the settings in `value` and add a `model` string beside `check`. To check both settings and a retired prompt, include two entries for the same request.

Use UTF-8 JSON. Limit each batch to 256 entries and 1 MiB of input. The command exits with an error and prints no results if it cannot read the batch, encounters an unknown check, or would print more than 4 MiB of output. Correct the entry format or split a large batch into smaller ones.

## Use the checks in your program

Import `checkSettings`, `checkResponsesRequest`, `checkImageUrl`, `checkImageContent` and `lintSchema` from `job-inputs.ts` in your own program. Each function returns diagnostic objects with `code`, `path`, `allowed`, `source` and `metadata_version`. Decide how your application displays warnings. Correct the input and run the check again. An empty list means these checks found no known issue. The API still validates requests.

Pass `reasoning_effort` for Chat Completions or `reasoning.effort` for Responses. The demo flags `temperature` with high effort. For that model, omit `temperature` or set `reasoning_effort` to `"none"` in Chat Completions. If you supply both `reasoning_effort` and `reasoning`, the check warns instead of choosing one.

`checkSettings` covers only the exact model IDs in `job_input_rules.json`. Only rules marked `chat_effort` cover Chat Completions. A missing rule or an unlisted effort produces a warning. Check the linked guide before changing your request. The example ignores unknown fields.

If you omit the effort setting, include `messages` for Chat Completions or `input` for Responses. Null and undefined values do not identify the API. The check warns if you mix fields from both APIs. It skips API-specific advice when it cannot identify the API.

If you get `omit_null_field`, remove the key at `path`. Some Chat Completions configurations reject a null `reasoning_effort`. Omit the key to use the default. In Responses, remove top-level `logprobs` even when its value is null. A `reasoning` object identifies Responses even without `input`. Check that the full request includes all required fields before sending it.

Both APIs allow null `temperature`, `top_p` and `top_logprobs`.

If you get `invalid_type`, check the field at `path`. Use finite JSON numbers for `temperature` and `top_p`, an integer for `top_logprobs` and a boolean for Chat Completions `logprobs`.

If you get `out_of_range`, check `path` first. For `/top_logprobs`, use the count limits for your API below. The numeric ranges are 0 to 2 for `temperature` and 0 to 1 for `top_p`. Your model can restrict them further.

If the model rule omits effort `"none"`, the example suggests removing an invalid `temperature` or `top_p`. Even a number in range can fail. For example, changing `temperature` from `"0.5"` to `0.5` can still fail if the model only accepts its default. Omit the field if the default suits your job. Check the other settings again before submitting the request.

In Chat Completions, `out_of_range` at `/presence_penalty` means the number is below -2 or above 2. Omit `presence_penalty` if you are unsure whether your model supports it.

Some Chat models reject `top_p` values that equal zero after truncation to 16 decimal places. Omit `top_p` to use the default. If the rule lists effort `"none"`, you can also use `top_p=0.5` with that effort.

Node sends `1.0` as the integer `1`. The example also warns about `NaN` and infinite numbers because JSON encoding would replace them with `null`.

Chat Completions requires `logprobs=true` when you set `top_logprobs`, even to zero. The flag alone does not make the model support log probabilities. If the rule does not list `"none"`, the check warns even if you omit effort. Omit both fields only if your job can run without log probabilities. Otherwise, choose a model that supports them. Use `reasoning_effort="none"` only if the model supports it and changing effort suits your job.

[Responses](https://developers.openai.com/api/reference/resources/responses/methods/create) accepts integers from 0 to 20 for `top_logprobs` when the model supports log probabilities. [Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) documents the same range. The Chat example checks for a nonnegative value that fits in a signed 64-bit integer. The model can set a lower limit. To get just the sampled token's log probability, set `logprobs=true` and omit `top_logprobs` or set it to `0`.

The check allows `temperature=1` on both APIs. It also allows Chat Completions `top_p=1` and `logprobs=false` without a count.

In Responses, a `top_p` value that truncates to zero uses the model default. The default varies by model. An explicit value such as `top_p=1` can trigger a warning even if it matches your model's default. Omit `top_p` to use the default.

Responses does not accept a top-level `logprobs` field. If the model restricts log probabilities at your chosen effort, omit `top_logprobs` or set it to `0`. Also remove every `message.output_text.logprobs` entry from `include`. Keep the other entries.

For the Responses models in this example, log probabilities require `reasoning.effort="none"`. If the model does not support `"none"`, remove the log probability settings even when you omit effort. Changing `"2"` to `2` alone still triggers the warning at high effort. Drop these fields only if your job can run without log probabilities. Otherwise, use a model and effort that support them.

The check uses a default effort only if the rule lists one. Model defaults and account settings can differ from these rules, so you may see a warning for a request the API accepts. When migrating a reasoning request, start without `temperature` or `top_p`. Add each setting only after you confirm the model and effort support it.

When reasoning prevents log probabilities, the check skips `include` arrays longer than 16,384 items and returns `include_budget`. Review those arrays separately.

For Responses requests, call `checkResponsesRequest(body)` separately from model settings checks. A non-null top-level `prompt` field produces the fixed `saved_prompts_deprecated` advisory at `/prompt`, even for an unknown model. Omitted and nullish fields pass. Empty objects, empty strings, false and zero still warn. Only own properties count; nested prompt fields are ignored. Diagnostics never contain submitted values.

Use the [prompt migration guide](https://developers.openai.com/api/docs/guides/prompting/migrate-from-prompt-object) to recover the prompt's instructions and settings in application code. For example, check an explicitly corrected request without sending it:

```typescript
import { checkResponsesRequest } from './job-inputs.ts';

const body = {
  model: 'your-model-id',
  instructions: 'Answer briefly.',
  input: 'Summarize this text.',
  temperature: 0,
};
console.assert(checkResponsesRequest(body).length === 0);
```

Choose the model and copy the original instructions, variables and settings explicitly. The helper neither rewrites nor rejects requests. Call it only for Responses bodies, not Chat Completions or other endpoints.

`checkImageUrl` checks lowercase HTTP(S) prefixes and inline image Base64 syntax, including required padding and unused trailing bits. Use lowercase prefixes to match the API. The `image_url_prefix` warning flags other casing separately from malformed syntax. It never fetches images, decodes bytes, checks content or establishes reachability. A warning about credentials in a URL does not echo the URL.

Pass one message's `content` array to `checkImageContent`. The demo reports `/content/1/image_url/url` for the second Chat Completions part. A Responses image URL at the same position uses `/content/1/image_url`. The check skips Responses images that use only a file ID.

In a Responses `input_image` part, supply exactly one non-null source, either `image_url` or `file_id`. With both or neither, `image_source_count` points to the part, such as `/content/1`. If both are present and the URL is malformed, you get the specific URL warning instead. Keep a valid file ID and remove the URL, or fix the URL and remove the file ID. The check cannot validate a file ID or verify access.

The check examines up to 3,000 positions per call, enough for 1,500 images with one text part each. Text and empty slots count toward this limit. You can get one warning per position. If more parts remain, you also get `image_content_budget` at `/content`. Check the remaining parts separately. Positions start at zero for each call.

`lintSchema` checks the root object, nested and nullable objects, required names, array items and root definitions. For a strict object, include `properties`, list each property once in `required` and set `additionalProperties` to `false`. The check also inspects schema-valued `additionalProperties`. It does not expand references or validate the full JSON Schema grammar. Prefer the SDK's `zodTextFormat` helper when constructing schemas from types.

If both root maps exist, the check uses `$defs`, even when a property refers to `#/definitions/item`. Keep one map and use matching references such as `#/$defs/item`. The `schema_missing_definition` warning means the active map lacks that name. This check covers simple names of up to 256 letters (ASCII), digits, dots, underscores or hyphens. It skips `anyOf` branches and incomplete maps.

For example, `schema_items` at `/schema/properties/@0/items` means the first property is an array without an item schema. If you supply an empty item schema, `schema_missing_type` points to `/schema/properties/@0/items/type`. For a list of strings, use `{"type": "array", "items": {"type": "string"}}`.

`schema_all_of` flags `allOf`. `schema_composition` flags `oneOf` or `not`. For example, replace `{"allOf":[{"type":"string"}]}` with `{"type":"string"}`. Preserve every constraint. Switching to `anyOf` can allow values you intended to exclude.

`schema_literal` flags an object or array used as a constant or the only enum value. Describe the structure with a schema. For a fixed string, include its type, as in `{"type":"string","const":"ready"}`.

The check warns about `allOf` in direct branches of a plain `anyOf`. It skips ambiguous combinations inside typed, literal or nested unions. A missing warning does not mean the service accepts the schema.

If you get `schema_ref_siblings`, use the local `$ref` on its own or replace it with the full schema. The check skips this warning under `anyOf`. It does not check every combination of keywords or infer types for unfamiliar syntax.

Pass plain JSON data. The Node example does not run custom serializers. It inspects up to 1,000 unfamiliar keys across the schema before it stops checking for missing types.

Schema paths use property positions such as `/schema/properties/@0/items/required`. Count from zero in JSON property order. Skip values that JSON omits, such as `undefined`, functions and symbols. JavaScript lists array index keys first, so positions can differ from Python's insertion order. Diagnostics never contain arbitrary property names or submitted values. The traversal schedules at most 1,000 entries, including primitives. A `schema_lint_budget` warning means the check is incomplete. Limit untrusted JSON input size before parsing it. The traversal budget does not bound parsing or caller-created objects.

## Refresh the rules

`job_input_rules.json` contains versioned rules shared with the Python example. Check the linked public guides for allowed effort values, defaults and sampling restrictions. Set `chat_effort` only when the guide confirms the rules for Chat Completions. Update the exact IDs and rules in this file. Increase `version` when rules change. Format the JSON with the repository formatter and copy it unchanged to the Python example. Update the shared cases in `tests/fixtures/job-inputs.json` in both repositories. Run both languages' shared fixtures, nullable and unknown-setting cases, redaction checks, schema-budget tests and offline demos before accepting the update. Keep uncertain combinations advisory. Never infer model access, retirement, endpoint support or billing readiness from these checks.

The rules are a reviewed snapshot. They do not refresh automatically. Record the source revision and refresh evidence in the change that updates them.
