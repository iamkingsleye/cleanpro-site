# Chat service

The website's chat box works without this service: it answers from `assets/faq.json` and emails booking requests. This service adds AI answers, using the same file.

## Turn on AI answers

You need a Cloudflare account and an API key from the Claude Console. Set a monthly spend limit in the Console first.

1. In this folder, run `npm install`.
2. Run `npx wrangler login`.
3. Run `npx wrangler secret put ANTHROPIC_API_KEY` and paste the key when asked. Never put the key in a file here: this repository is public.
4. Run `npm run deploy` and copy the address it prints.
5. Put that address in `AI_URL` at the top of `assets/chat.js`.

After changing `assets/faq.json`, run `npm run deploy` again so the AI gets the new answers.
