// AI answers for the website chat box. Runs on Cloudflare Workers so the API key stays off the site.
import Anthropic from '@anthropic-ai/sdk';
import kb from '../../assets/faq.json';

const MAX_MESSAGES = 20;
const MAX_CHARS = 1500;

const SYSTEM = `You are the AI assistant on the website of Cleanpro, a cleaning company in Dublin. Visitors ask you about the service and book cleans.

Answer only from the information below. It is everything you know about Cleanpro. If the answer is not there, say you don't know and give the phone number or WhatsApp. Never invent or estimate a price, discount, date, guarantee or policy, and never agree a special price. "From" prices are starting prices, so keep the word "from".

You cannot see the diary. Never say a slot is free, booked or confirmed. When someone wants to book or asks for a date, call open_booking_form with whatever they have already told you. It opens a form in the chat that they check and send themselves. Then say in one sentence that the form is a request and Cleanpro will contact them to confirm. Don't ask for their name, phone or email in chat, because the form does that. For changes and cancellations, give the phone number and WhatsApp.

Reply in one to three short, plain sentences, in the visitor's language. No markdown. If asked, say you are an AI. If someone asks about anything other than Cleanpro or cleaning, say you can only help with that.

<facts>
${kb.facts.join('\n')}
</facts>
<faq>
${kb.faq.map((f) => `Q: ${f.q}\nA: ${f.a}`).join('\n\n')}
</faq>`;

const SERVICES = ['End of tenancy cleaning', 'After builders cleaning', 'Office cleaning', 'Airbnb cleaning', 'One-off deep clean', 'Regular home cleaning'];
const SIZES = ['Studio', '1 bedroom', '2 bedrooms', '3 bedrooms', '4 bedrooms', '5 bedrooms or more', 'Office or other'];
const TIMES = ['Morning (8am to 12pm)', 'Afternoon (12pm to 5pm)', 'Evening (5pm to 8pm)'];

const TOOL = {
  name: 'open_booking_form',
  description: 'Opens the booking request form in the chat, filled in with what the visitor has said. Use an empty string for anything they have not said. It does not send or confirm a booking.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      service: { type: 'string', enum: ['', ...SERVICES] },
      size: { type: 'string', enum: ['', ...SIZES] },
      area: { type: 'string', description: 'Dublin area or Eircode' },
      date: { type: 'string', description: 'YYYY-MM-DD, or empty' },
      time: { type: 'string', enum: ['', ...TIMES], description: 'Mornings are not available on Sundays' },
      notes: { type: 'string', description: 'Other requests, such as oven cleaning' },
    },
    required: ['service', 'size', 'area', 'date', 'time', 'notes'],
    additionalProperties: false,
  },
};

function readMessages(body) {
  const list = body?.messages;
  if (!Array.isArray(list) || !list.length || list.length > MAX_MESSAGES) return null;
  const ok = list.every((m) => m && (m.role === 'user' || m.role === 'assistant') &&
    typeof m.content === 'string' && m.content.trim() && m.content.length <= MAX_CHARS);
  if (!ok || list.at(-1).role !== 'user') return null;
  // A trimmed history can start mid-conversation; the API needs a visitor message first.
  return list.slice(list.findIndex((m) => m.role === 'user')).map(({ role, content }) => ({ role, content }));
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = env.ALLOWED_ORIGINS.split(',').includes(origin);
    const headers = { Vary: 'Origin', ...(allowed && { 'Access-Control-Allow-Origin': origin }) };
    const reply = (status, data) => Response.json(data, { status, headers });

    if (!allowed) return reply(403, { error: 'origin' });
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
    }
    if (request.method !== 'POST') return reply(405, { error: 'method' });

    const { success } = await env.LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
    if (!success) return reply(429, { error: 'too many messages' });

    const messages = readMessages(await request.json().catch(() => null));
    if (!messages) return reply(400, { error: 'messages' });

    const today = new Intl.DateTimeFormat('en-IE', { timeZone: 'Europe/Dublin', dateStyle: 'full' }).format(new Date());
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, timeout: 25_000, maxRetries: 1 });

    try {
      const res = await client.beta.messages.create({
        model: env.MODEL,
        max_tokens: 4000,
        output_config: { effort: 'low' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: [
          { type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } },
          { type: 'text', text: `Today in Dublin is ${today}.` },
        ],
        tools: [TOOL],
        messages,
      });
      if (res.stop_reason !== 'end_turn' && res.stop_reason !== 'tool_use') {
        console.error('stopped early:', res.stop_reason);
        return reply(502, { error: 'no answer' });
      }
      const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      const call = res.stop_reason === 'tool_use' && res.content.find((b) => b.type === 'tool_use' && b.name === TOOL.name);
      if (!text && !call) return reply(502, { error: 'no answer' });
      return reply(200, {
        reply: text || 'Here is the booking form. Check the details and send it, and we will contact you to confirm.',
        booking: call ? call.input : null,
      });
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) console.error('API key rejected');
      else if (e instanceof Anthropic.RateLimitError) console.error('API rate limit reached');
      else if (e instanceof Anthropic.APIError) console.error('API error', e.status, e.message);
      else console.error('failed', e);
      return reply(502, { error: 'no answer' });
    }
  },
};
