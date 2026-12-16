// Tool registry: the definitions the LLM sees + the backend executor.
//
// The LLM only ever NAMES a tool and supplies arguments as text. The backend
// decides whether that name exists, validates the arguments, runs the
// function, and hands the result back. Anything the model asks for that is
// not in TOOLS is refused. Every tool is read-only and public-data-only, and
// none accepts a user or vendor id — identity never comes from the model.
import { searchKnowledge, RetrievalError } from '../retrieval.js';
import {
  getProductDetails, checkProductStock, getProductPrice, ToolError,
} from './productTools.js';
import { searchProducts } from './searchTools.js';
import { getPaymentOptions } from './paymentTools.js';
import { getMyOrders } from './orderTools.js';

const productArg = {
  type: 'object',
  properties: {
    product_name: { type: 'string', description: 'Product (plant) name or slug, e.g. "snake plant".' },
  },
  required: ['product_name'],
};

export const TOOLS = {
  search_knowledge_base: {
    description: 'Search the gardening knowledge base (plant care, watering, sunlight, soil, diseases, FAQs). '
      + 'Use for any "how to / why / which" gardening question. Not for prices or stock.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'The gardening question or topic to search for.' },
      },
      required: ['query'],
    },
    run: (args, deps) => searchKnowledge({ query: args.query }, deps).then((chunks) => ({
      found: chunks.length > 0,
      chunks: chunks.map((c) => ({ source: c.source, title: c.title, section: c.heading, text: c.content })),
      note: chunks.length ? undefined : 'The knowledge base has nothing relevant to this question.',
    })),
  },
  search_products: {
    description: 'Browse or recommend products from the live NIVA catalogue. Use when the user wants suggestions or a list '
      + '("suggest plants", "low light plants under 500", "pet friendly", "easy indoor plants"). All filters are optional. '
      + 'Only recommend products this tool returns.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words to match in product names/descriptions, e.g. "pet friendly".' },
        category: { type: 'string', description: 'Category name or slug, e.g. "indoor-plants", "succulents", "herbs", "flowering-plants".' },
        light: { type: 'string', description: 'Light need, e.g. "low", "bright".' },
        difficulty: { type: 'string', description: 'e.g. "easy".' },
        indoor_outdoor: { type: 'string', description: '"indoor" or "outdoor".' },
        min_price: { type: 'number', description: 'Minimum price in INR.' },
        max_price: { type: 'number', description: 'Maximum price in INR.' },
        in_stock_only: { type: 'boolean', description: 'Default true: hide out-of-stock items.' },
      },
      required: [],
    },
    run: (args, deps) => searchProducts(args, deps),
  },
  get_payment_options: {
    description: 'Report which payment methods this NIVA deployment actually offers right now (Cash on Delivery, online payment). '
      + 'Use for any question about whether UPI, cards, net banking or online payment is available.',
    parameters: { type: 'object', properties: {}, required: [] },
    run: () => getPaymentOptions(),
  },
  get_my_orders: {
    requiresAuth: true,
    description: "Look up the signed-in customer's OWN orders: status, items, total and payment. Use for \"where is my order\", \"did my order go through\", \"can I cancel it\". "
      + 'Optionally pass order_ref (the order number the customer gives, first 4-12 characters) to find one order. It only ever returns the current customer\'s orders.',
    parameters: {
      type: 'object',
      properties: { order_ref: { type: 'string', description: 'Order number or its first characters, e.g. "A1B2C3D4". Optional.' } },
      required: [],
    },
    run: (args, deps) => getMyOrders(args, deps),
  },
  get_product_details: {
    description: 'Get the listing facts of a plant sold in the NIVA marketplace: its listed light and watering needs, difficulty, size, rating, description and which nurseries list it. Use when the customer asks about a specific NIVA product. For general how-to care advice use search_knowledge_base.',
    parameters: productArg,
    run: (args, deps) => getProductDetails(args, deps),
  },
  check_product_stock: {
    description: 'Check live availability (in stock / low stock / out of stock) and units available for a product, per nursery.',
    parameters: productArg,
    run: (args, deps) => checkProductStock(args, deps),
  },
  get_product_price: {
    description: 'Get the current price in INR for a product, per nursery. Always use this for prices; never guess.',
    parameters: productArg,
    run: (args, deps) => getProductPrice(args, deps),
  },
};

/** Definitions in the OpenAI/Groq `tools` format. */
const toDefinition = ([name, t]) => ({
  type: 'function',
  function: { name, description: t.description, parameters: t.parameters },
});

/** Public tools only (guests). */
export const TOOL_DEFINITIONS = Object.entries(TOOLS).filter(([, t]) => !t.requiresAuth).map(toDefinition);

/** Public tools plus the signed-in-only ones. Guests never see the latter. */
export const AUTH_TOOL_DEFINITIONS = Object.entries(TOOLS).map(toDefinition);

export const MAX_RESULT_CHARS = 6000;

/**
 * Execute one tool call from the model. NEVER throws: failures become an
 * `{ error }` result so the model can tell the user honestly what went wrong.
 * @param {string} name
 * @param {string|object} rawArgs  JSON text from the model (or an object)
 * @param {{pool?: object, embedQuery?: Function}} deps
 * @returns {Promise<{ok: boolean, content: string}>}  content is a JSON string
 */
export async function executeTool(name, rawArgs, deps = {}) {
  const tool = Object.hasOwn(TOOLS, name) ? TOOLS[name] : null;
  if (!tool) return pack(false, { error: `Unknown tool "${String(name).slice(0, 60)}".` });
  // Account tools need a server-verified identity; refuse before running anything.
  if (tool.requiresAuth && !deps.userId) return pack(false, { error: 'This needs the customer to be signed in. Ask them to log in.' });

  let args;
  try {
    args = typeof rawArgs === 'string' ? (rawArgs.trim() ? JSON.parse(rawArgs) : {}) : rawArgs;
  } catch {
    return pack(false, { error: 'Tool arguments were not valid JSON.' });
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return pack(false, { error: 'Tool arguments must be a JSON object.' });
  }

  try {
    return pack(true, await tool.run(args, deps));
  } catch (err) {
    if (err instanceof ToolError || err instanceof RetrievalError) {
      // Argument problems are safe to show the model so it can retry; infrastructure
      // failures get a generic message (no driver or provider details).
      const safe = err.kind === 'invalid_arguments' ? err.message : 'This lookup is temporarily unavailable.';
      return pack(false, { error: safe });
    }
    console.error(`[assistant] tool ${name} failed:`, err?.message);
    return pack(false, { error: 'This lookup is temporarily unavailable.' });
  }
}

function pack(ok, value) {
  let content = JSON.stringify(value);
  if (content.length > MAX_RESULT_CHARS) {
    content = JSON.stringify({ truncated: true, partial: content.slice(0, MAX_RESULT_CHARS) });
  }
  return { ok, content };
}
