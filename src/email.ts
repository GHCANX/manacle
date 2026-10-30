// Email Worker for Cloudflare Email Routing (deployed separately: wrangler.email.jsonc).
// Pages can't receive email, so this small Worker handles it: each message routed to it is
// parsed and stored in D1 `inbound_emails`, then forwarded to EMAIL_FORWARD_TO if set.
import type { EmailEnv } from './env';
import { parseInbound, storeInbound } from './mail/inbound';

export default {
  async email(message, env): Promise<void> {
    // Buffer once: the raw stream can only be read a single time.
    const raw = new Uint8Array(await new Response(message.raw).arrayBuffer());

    let stored = false;
    try {
      const parsed = await parseInbound(raw, { from: message.from, to: message.to, rawSize: message.rawSize });
      await storeInbound(env.DB, parsed);
      stored = true;
    } catch (err) {
      console.error('Storing inbound email failed', err);
    }

    if (env.EMAIL_FORWARD_TO) {
      // Must be a verified destination address in Email Routing.
      await message.forward(env.EMAIL_FORWARD_TO);
    } else if (!stored) {
      // Nowhere for it to go; throwing makes Email Routing report a failure instead of dropping it silently.
      throw new Error('Inbound email could not be stored and no EMAIL_FORWARD_TO is set');
    }
  },
} satisfies ExportedHandler<EmailEnv>;
