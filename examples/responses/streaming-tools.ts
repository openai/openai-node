#!/usr/bin/env node

import { OpenAI } from 'openai';
import { zodResponsesFunction } from 'openai/helpers/zod';
import { z } from 'zod/v4'; // Also works for 'zod/v3'

const Table = z.enum(['orders', 'customers', 'products']);
const Column = z.enum([
  'id',
  'status',
  'expected_delivery_date',
  'delivered_at',
  'shipped_at',
  'ordered_at',
  'canceled_at',
]);
const Operator = z.enum(['=', '>', '<', '<=', '>=', '!=']);
const OrderBy = z.enum(['asc', 'desc']);
const DynamicValue = z.object({
  column_name: Column,
});

const Condition = z.object({
  column: Column,
  operator: Operator,
  value: z.union([z.string(), z.number(), DynamicValue]),
});

const Query = z.object({
  table_name: Table,
  columns: z.array(Column),
  conditions: z.array(Condition),
  order_by: OrderBy,
});

async function main() {
  const client = new OpenAI({ maxRetries: 0 });

  const tool = zodResponsesFunction({ name: 'query', parameters: Query });

  const stream = client.responses.stream({
    model: 'gpt-6.2-sol',
    input: 'look up all my orders in november of last year that were fulfilled but not delivered on time',
    tools: [tool],
  });

  let completed = false;
  for await (const event of stream) {
    if (event.type === 'response.completed') {
      completed = true;
    }
    console.dir(event, { depth: 10 });
  }

  const { status, error, incomplete_details: incomplete } = await stream.finalResponse();
  if (!completed || (status !== undefined && status !== 'completed') || error || incomplete) {
    console.error('The stream ended without a successful response.');
    process.exitCode = 1;
  }
}

main();
