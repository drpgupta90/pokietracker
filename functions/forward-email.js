// forwardInboundEmail: Resend calls this webhook for every email sent to @pokietracker.in
// (hello@ and anything else at the domain). It forwards a copy to the Pokie Gmail inbox.
//
// - The copy is sent from hello@pokietracker.in (the only sender Resend allows for this domain),
//   shown as "<original sender> via Pokie", with Reply-To set to the original sender,
//   so pressing Reply in Gmail answers them directly.
// - Attachments and inline images are kept.
// - Each webhook is checked against the Resend signing secret, so nobody else can trigger sends.
// - Resend may retry a webhook; the idempotency key stops a retry from forwarding the same email twice.
//
// Secrets (set once from a computer):
//   firebase functions:secrets:set RESEND_API_KEY          (a Resend API key with "Full access")
//   firebase functions:secrets:set RESEND_WEBHOOK_SECRET   (the webhook's signing secret, starts with whsec_)

const { onRequest } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const logger = require("firebase-functions/logger");
const { Resend } = require("resend");
const PostalMime = require("postal-mime").default;

const RESEND_API_KEY = defineSecret("RESEND_API_KEY");
const RESEND_WEBHOOK_SECRET = defineSecret("RESEND_WEBHOOK_SECRET");

const FORWARD_TO = "pokietracker.in@gmail.com";
const FROM_ADDRESS = "hello@pokietracker.in";

// "Asha Rao <asha@example.com>" -> { name: "Asha Rao", email: "asha@example.com" }
function parseAddress(s) {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(s || "");
  if (m) return { name: m[1].trim(), email: m[2].trim() };
  return { name: "", email: (s || "").trim() };
}

exports.forwardInboundEmail = onRequest(
  { region: "asia-south1", secrets: [RESEND_API_KEY, RESEND_WEBHOOK_SECRET], maxInstances: 2, timeoutSeconds: 60 },
  async (req, res) => {
    if (req.method !== "POST") { res.status(405).send("POST only"); return; }

    const resend = new Resend(RESEND_API_KEY.value());

    // 1. Check the webhook really came from Resend.
    let event;
    try {
      event = resend.webhooks.verify({
        payload: req.rawBody.toString("utf8"),
        headers: {
          id: req.get("svix-id") || req.get("webhook-id"),
          timestamp: req.get("svix-timestamp") || req.get("webhook-timestamp"),
          signature: req.get("svix-signature") || req.get("webhook-signature"),
        },
        webhookSecret: RESEND_WEBHOOK_SECRET.value(),
      });
    } catch (e) {
      logger.warn("Rejected webhook with a bad signature.", e.message);
      res.status(401).send("bad signature");
      return;
    }

    if (event.type !== "email.received") { res.status(200).send("ignored"); return; }
    const emailId = event.data.email_id;

    // 2. Fetch the received email.
    const got = await resend.emails.receiving.get(emailId);
    if (got.error) {
      logger.error(`Could not fetch received email ${emailId}.`, got.error);
      res.status(500).send("fetch failed"); // Resend will retry
      return;
    }
    const email = got.data;
    const sender = parseAddress(email.from);

    // Never forward our own sends back round (stops loops).
    if (sender.email.toLowerCase() === FROM_ADDRESS || sender.email.toLowerCase() === FORWARD_TO) {
      res.status(200).send("skipped own address");
      return;
    }

    // 3. Body and attachments come from the raw message, so nothing is lost.
    let text = email.text || undefined;
    let html = email.html || undefined;
    let attachments;
    if (email.raw && email.raw.download_url) {
      const raw = await fetch(email.raw.download_url);
      if (raw.ok) {
        const parsed = await PostalMime.parse(await raw.arrayBuffer(), { attachmentEncoding: "base64" });
        text = parsed.text || text;
        html = parsed.html || html;
        if (parsed.attachments.length) {
          attachments = parsed.attachments.map((a) => ({
            filename: a.filename || "attachment",
            content: a.content,
            content_type: a.mimeType,
            content_id: a.contentId ? a.contentId.replace(/^<|>$/g, "") : undefined,
          }));
        }
      } else {
        logger.warn(`Raw download failed for ${emailId} (${raw.status}); forwarding the body only.`);
      }
    }

    const label = (sender.name || sender.email).replace(/["<>]/g, "");
    const sent = await resend.emails.send(
      {
        from: `${label} via Pokie <${FROM_ADDRESS}>`,
        to: FORWARD_TO,
        replyTo: email.from,
        subject: email.subject || "(no subject)",
        text: text || (html ? undefined : "(empty message)"),
        html,
        attachments,
        headers: { "X-Pokie-Original-To": (email.to || []).join(", ") },
      },
      { idempotencyKey: `forward-${emailId}` }
    );

    if (sent.error) {
      logger.error(`Forward of ${emailId} failed.`, sent.error);
      res.status(500).send("send failed"); // Resend will retry
      return;
    }
    logger.info(`Forwarded ${emailId} from ${sender.email} to ${FORWARD_TO}.`);
    res.status(200).send("ok");
  }
);
