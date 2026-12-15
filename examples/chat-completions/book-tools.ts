import type { ChatCompletionMessageToolCall, ChatCompletionToolMessageParam } from 'openai/resources/chat';
import { zodFunction } from 'openai/helpers/zod';
import { z } from 'zod/v4';

export const question =
  'Use the book catalog to recommend a book similar to To Kill a Mockingbird. Include its title and explain why.';

const db = [
  {
    id: 'a1',
    name: 'To Kill a Mockingbird',
    genre: 'historical',
    description: `Compassionate, dramatic, and deeply moving, "To Kill A Mockingbird" takes readers to the roots of human behavior - to innocence and experience, kindness and cruelty, love and hatred, humor and pathos. Now with over 18 million copies in print and translated into forty languages, this regional story by a young Alabama woman claims universal appeal. Harper Lee always considered her book to be a simple love story. Today it is regarded as a masterpiece of American literature.`,
  },
  {
    id: 'a2',
    name: 'All the Light We Cannot See',
    genre: 'historical',
    description: `In a mining town in Germany, Werner Pfennig, an orphan, grows up with his younger sister, enchanted by a crude radio they find that brings them news and stories from places they have never seen or imagined. Werner becomes an expert at building and fixing these crucial new instruments and is enlisted to use his talent to track down the resistance. Deftly interweaving the lives of Marie-Laure and Werner, Doerr illuminates the ways, against all odds, people try to be good to one another.`,
  },
  {
    id: 'a3',
    name: 'Where the Crawdads Sing',
    genre: 'historical',
    description: `For years, rumors of the “Marsh Girl” haunted Barkley Cove, a quiet fishing village. Kya Clark is barefoot and wild; unfit for polite society. So in late 1969, when the popular Chase Andrews is found dead, locals immediately suspect her.

But Kya is not what they say. A born naturalist with just one day of school, she takes life's lessons from the land, learning the real ways of the world from the dishonest signals of fireflies. But while she has the skills to live in solitude forever, the time comes when she yearns to be touched and loved. Drawn to two young men from town, who are each intrigued by her wild beauty, Kya opens herself to a new and startling world—until the unthinkable happens.`,
  },
];

const listParams = z.object({ genre: z.enum(['mystery', 'nonfiction', 'memoir', 'romance', 'historical']) });
const searchParams = z.object({ name: z.string() });
const getParams = z.object({ id: z.string() });

function list({ genre }: z.infer<typeof listParams>) {
  return db.filter((item) => item.genre === genre).map(({ name, id }) => ({ name, id }));
}

function search({ name }: z.infer<typeof searchParams>) {
  return db.filter((item) => item.name.includes(name)).map((item) => ({ name: item.name, id: item.id }));
}

function get({ id }: z.infer<typeof getParams>) {
  return db.find((item) => item.id === id) ?? null;
}

export const tools = [
  zodFunction({ name: 'list', description: 'List books by genre', parameters: listParams, function: list }),
  zodFunction({
    name: 'search',
    description: 'Find books by title',
    parameters: searchParams,
    function: search,
  }),
  zodFunction({ name: 'get', description: 'Get book details by ID', parameters: getParams, function: get }),
];

// runTools does this automatically. Manual loops must validate arguments and pair each result with its call.
export function toolReply(call: ChatCompletionMessageToolCall): ChatCompletionToolMessageParam {
  if (call.type !== 'function') {
    throw new Error('Expected a function tool call');
  }
  const args: unknown = JSON.parse(call.function.arguments);
  const reply = { role: 'tool' as const, tool_call_id: call.id };
  console.log('Calling', call.function.name);
  switch (call.function.name) {
    case 'list': {
      return { ...reply, content: JSON.stringify(list(listParams.parse(args))) };
    }
    case 'search': {
      return { ...reply, content: JSON.stringify(search(searchParams.parse(args))) };
    }
    case 'get': {
      return { ...reply, content: JSON.stringify(get(getParams.parse(args))) };
    }
    default: {
      throw new Error('Unknown book tool');
    }
  }
}
