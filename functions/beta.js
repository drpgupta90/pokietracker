// Android beta invitations.
//
// Two emails, both from hello@pokietracker.in through Resend, both only ever sent when the owner presses a button
// on pokietracker.in/admin:
//   1. "interest" — to everyone in a family where someone logged an entry in the last 48 hours. It explains the
//      Android beta and has an "I'm interested" button. Nothing else happens unless the person taps it.
//   2. "invite"   — only to people who said they're interested (by email or from the message in the app), once the
//      owner has added them to the Google Play tester list. It has the Play link.
//
// Where things are kept (users/{uid}, which only that person and the server can touch):
//   beta    { android: "yes", at, via: "email" | "app" }   set when they tap "I'm interested"
//   betaMail{ interestAt, copiedAt, inviteAt }              copiedAt: the owner copied the email for Play's tester list                        when each email went out (so nobody gets one twice)
//   noEmail true                                            they unsubscribed: no more emails from Pokie, ever
//
// The owner sees counts only. Email addresses are shown to the owner only for people who asked to join the beta,
// because Google Play needs them on its tester list (the email and the app both say so before they tap).

const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { getFirestore, Timestamp, FieldValue } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const crypto = require("crypto");
const { Resend } = require("resend");

const RESEND_API_KEY = defineSecret("RESEND_API_KEY");
const OWNER = "drpgupta90@gmail.com";
const FROM = "Pokie <hello@pokietracker.in>";
const REPLY_TO = "hello@pokietracker.in";
const SITE = "https://pokietracker.in";
const PLAY_JOIN = "https://play.google.com/apps/testing/app.pokie.in";
const PLAY_STORE = "https://play.google.com/store/apps/details?id=app.pokie.in";
const DAY = 864e5;

function canon(email) {
  let [u, d] = String(email || "").trim().toLowerCase().split("@");
  if (!u || !d) return "";
  if (d === "gmail.com" || d === "googlemail.com") { u = u.split("+")[0].replace(/\./g, ""); d = "gmail.com"; }
  return u + "@" + d;
}
const ownerOnly = (req) => {
  const t = req.auth && req.auth.token;
  if (!t || !t.email_verified || canon(t.email) !== canon(OWNER)) throw new HttpsError("not-found", "Not found");
};

// Links in the email carry a signature, so nobody can sign someone else up or unsubscribe them.
const sign = (uid, a) => crypto.createHmac("sha256", RESEND_API_KEY.value()).update(`beta:${uid}:${a}`).digest("base64url").slice(0, 24);
const link = (uid, a) => `${SITE}/beta?u=${encodeURIComponent(uid)}&a=${a}&s=${sign(uid, a)}`;
const sigOk = (uid, a, s) => {
  if (!uid || !s) return false;
  const want = Buffer.from(sign(uid, a)), got = Buffer.from(String(s));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* ---------------- the two emails ---------------- */

const shell = (inner, unsub) => `<!doctype html><html><body style="margin:0;background:#f3f6fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1b2433">
<div style="max-width:520px;margin:0 auto;padding:28px 18px">
<div style="font:700 26px Georgia,serif;margin-bottom:18px">Pokie<span style="color:#b7791f">.</span></div>
<div style="background:#fff;border-radius:18px;padding:24px 22px;font-size:16px;line-height:1.55">${inner}</div>
<p style="font-size:12.5px;color:#5d6879;line-height:1.5;margin:18px 4px 0">You're getting this because you use Pokie at pokietracker.in. Reply to this email to reach us.<br>
<a href="${unsub}" style="color:#5d6879">Unsubscribe</a> — we won't email you again.</p>
</div></body></html>`;
const btn = (href, label) => `<p style="margin:22px 0 6px"><a href="${href}" style="display:inline-block;background:#1b2433;color:#fff;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:12px">${label}</a></p>`;

function interestEmail(uid, first) {
  const hi = first ? `Hi ${esc(first)},` : "Hi,";
  const inner = `<p style="margin:0 0 14px">${hi}</p>
<p style="margin:0 0 14px"><b>Thank you for trusting Pokie.</b> Looking after a newborn is hard enough, so we've tried to keep Pokie simple, quiet and out of the way, so your focus stays on your baby.</p>
<p style="margin:0 0 14px">We're proud to open the <b>beta of Pokie for Android</b>. It has everything you love about Pokie, plus a few new things:</p>
<ul style="margin:0 0 14px;padding-left:20px">
<li style="margin-bottom:8px"><b>Feed alarms.</b> Have an alarm ring a set time after every feed (1½, 2, 3 hours or any time you choose), or at fixed times of day. When your partner logs a feed, the alarm moves by itself, so you never miss a feed or wake up for nothing. You can keep alarms to nights, days or your own hours.</li>
<li style="margin-bottom:8px"><b>Home-screen widgets.</b> See how long since the last feed and today's total, and log a feed or a diaper in one tap.</li>
<li><b>Breastfeeding timer in your notifications.</b> Switch sides or stop without opening the app.</li>
</ul>
<p style="margin:0 0 4px">Want to try it? Tap below. We'll add your Google account (this email address) to the beta on Google Play and send you the download link in another email soon.</p>
${btn(link(uid, "yes"), "I'm interested")}
<p style="margin:14px 0 0;font-size:14px;color:#5d6879">The beta is for Android phones. On an iPhone or computer, Pokie on the web keeps working just as it does now.</p>
<p style="margin:18px 0 0">— Team Pokie</p>`;
  return {
    subject: "Pokie for Android is here — want early access?",
    html: shell(inner, link(uid, "stop")),
    text: `${hi}\n\nThank you for trusting Pokie. Looking after a newborn is hard enough, so we've tried to keep Pokie simple, quiet and out of the way, so your focus stays on your baby.\n\nWe're proud to open the beta of Pokie for Android. It has everything you love about Pokie, plus:\n- Feed alarms: ring a set time after every feed (1½, 2, 3 hours or your own time), or at fixed times. When your partner logs a feed, the alarm moves by itself.\n- Home-screen widgets: time since the last feed, today's total, one-tap logging.\n- Breastfeeding timer in your notifications.\n\nWant to try it? Open this link and tap "I'm interested". We'll add this Google account to the beta on Google Play and email you the download link soon:\n${link(uid, "yes")}\n\nThe beta is for Android phones. On an iPhone or computer, Pokie on the web keeps working as now.\n\n— Team Pokie\n\nUnsubscribe: ${link(uid, "stop")}`,
  };
}

function inviteEmail(uid, first) {
  const hi = first ? `Hi ${esc(first)},` : "Hi,";
  const inner = `<p style="margin:0 0 14px">${hi}</p>
<p style="margin:0 0 14px">You're in. Thank you for helping us test <b>Pokie for Android</b>.</p>
<p style="margin:0 0 8px"><b>On your Android phone:</b></p>
<ol style="margin:0 0 14px;padding-left:20px">
<li style="margin-bottom:6px">Open the link below and tap <b>Become a tester</b>. Use this same Google account.</li>
<li style="margin-bottom:6px">Tap <b>download it on Google Play</b> and install Pokie.</li>
<li>Open it and tap <b>Continue with Google</b> with this account. Your baby and all your entries are already there.</li>
</ol>
${btn(PLAY_JOIN, "Join the beta")}
<p style="margin:14px 0 0">Then open <b>Alarms</b> (the bell at the top) to set your feed alarm, and long-press your home screen to add a Pokie widget.</p>
<p style="margin:14px 0 0">Please keep the app installed for the next couple of weeks: Google needs testers to stay in before Pokie can open to everyone. Something not right? Just reply to this email.</p>
<p style="margin:18px 0 0">— Team Pokie</p>`;
  return {
    subject: "You're in: Pokie for Android beta",
    html: shell(inner, link(uid, "stop")),
    text: `${hi}\n\nYou're in. Thank you for helping us test Pokie for Android.\n\nOn your Android phone:\n1. Open ${PLAY_JOIN} and tap "Become a tester" (use this same Google account).\n2. Install Pokie from Google Play: ${PLAY_STORE}\n3. Open it and tap "Continue with Google" with this account. Your data is already there.\n\nThen open Alarms (the bell at the top) for feed alarms, and long-press your home screen to add a Pokie widget.\n\nPlease keep the app installed for the next couple of weeks: Google needs testers to stay in before Pokie can open to everyone. Something not right? Just reply.\n\n— Team Pokie\n\nUnsubscribe: ${link(uid, "stop")}`,
  };
}

/* ---------------- who gets what ---------------- */

async function people() {
  const db = getFirestore(), now = Date.now();
  const [homes, users] = await Promise.all([db.collection("households").get(), db.collection("users").select("beta", "betaMail", "noEmail").get()]);
  const u = new Map(users.docs.map((d) => [d.id, d.data()]));

  // owner's own family is left out of the interest email: they built the app
  const mine = new Set();
  let ownerUid = null;
  try { ownerUid = (await getAuth().getUserByEmail(OWNER)).uid; } catch (e) {}

  const since = Timestamp.fromMillis(now - 2 * DAY), round1 = new Set();
  await Promise.all(homes.docs.map(async (h) => {
    const d = h.data();
    if (d.deletion) return;                                        // family being deleted
    const mem = [...new Set([...(d.members || []), ...(d.admins || [])])];
    if (ownerUid && mem.includes(ownerUid)) { mem.forEach((x) => mine.add(x)); return; }
    const recent = await h.ref.collection("events").where("t", ">=", since).select("createdBy").limit(1).get();
    if (!recent.empty) mem.forEach((x) => round1.add(x));          // anyone active → the whole family
  }));
  return { u, mine, round1 };
}

async function accounts(uids) {
  const out = new Map(), list = [...uids];
  for (let i = 0; i < list.length; i += 100) {
    const r = await getAuth().getUsers(list.slice(i, i + 100).map((uid) => ({ uid })));
    for (const a of r.users) if (a.email && !a.disabled) out.set(a.uid, { email: a.email, first: (a.displayName || "").trim().split(/\s+/)[0] || "" });
  }
  return out;
}

// copied for Play's tester list already (anyone sent the Play link before copiedAt existed was copied too)
const copied = (d) => !!(d.betaMail && (d.betaMail.copiedAt || d.betaMail.inviteAt));

async function status() {
  const { u, mine, round1 } = await people();
  const s = { interestDue: 0, interestSent: 0, interested: 0, interestedApp: 0, toCopy: 0, inviteDue: 0, invited: 0, unsubscribed: 0 };
  for (const [uid, d] of u) {
    if (d.noEmail) s.unsubscribed++;
    if (d.betaMail && d.betaMail.interestAt) s.interestSent++;
    if (d.betaMail && d.betaMail.inviteAt) s.invited++;
    if (d.beta && d.beta.android === "yes" && !mine.has(uid)) {
      s.interested++; if (d.beta.via === "app") s.interestedApp++;
      if (!copied(d)) s.toCopy++;
      else if (!(d.betaMail && d.betaMail.inviteAt) && !d.noEmail) s.inviteDue++;
    }
  }
  for (const uid of round1) { const d = u.get(uid) || {}; if (!d.noEmail && !(d.betaMail && d.betaMail.interestAt) && !(d.beta && d.beta.android === "yes")) s.interestDue++; }
  return s;
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function sendAll(kind, targets) {
  const resend = new Resend(RESEND_API_KEY.value()), db = getFirestore();
  const acc = await accounts(targets.map((t) => t.uid));
  let sent = 0, failed = 0;
  for (const { uid } of targets) {
    const a = acc.get(uid); if (!a) { failed++; continue; }
    const m = (kind === "invite" ? inviteEmail : interestEmail)(uid, a.first);
    const { error } = await resend.emails.send({
      from: FROM, to: [a.email], replyTo: REPLY_TO, subject: m.subject, html: m.html, text: m.text,
      headers: { "List-Unsubscribe": `<${link(uid, "stop")}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    }, { idempotencyKey: `beta-${kind}-${uid}` });
    if (error) { failed++; console.error("beta send failed", kind, error.name || error.message); }
    else { sent++; await db.doc(`users/${uid}`).set({ betaMail: { [kind === "invite" ? "inviteAt" : "interestAt"]: Timestamp.now() } }, { merge: true }); }
    await pause(600);                                               // Resend allows about 2 a second
  }
  return { sent, failed };
}

/* ---------------- owner: pokietracker.in/admin ---------------- */

exports.betaAdmin = onCall({ region: "asia-south1", secrets: [RESEND_API_KEY], timeoutSeconds: 540, memory: "512MiB" }, async (req) => {
  ownerOnly(req);
  const action = req.data && req.data.action;
  try {
    if (action === "status") return await status();

    if (action === "test") {                                        // both emails, to the owner only
      const kind = req.data.kind === "invite" ? "invite" : "interest";
      const resend = new Resend(RESEND_API_KEY.value()), first = (req.auth.token.name || "").split(" ")[0];
      const m = (kind === "invite" ? inviteEmail : interestEmail)(req.auth.uid, first);
      const { error } = await resend.emails.send({ from: FROM, to: [req.auth.token.email], replyTo: REPLY_TO, subject: "[Test] " + m.subject, html: m.html, text: m.text });
      if (error) throw new Error(error.message || error.name);
      return { sent: 1 };
    }

    if (action === "sendInterest") {
      const { u, round1 } = await people();
      const t = [...round1].filter((uid) => { const d = u.get(uid) || {}; return !d.noEmail && !(d.betaMail && d.betaMail.interestAt) && !(d.beta && d.beta.android === "yes"); });
      if (req.data.expect != null && t.length !== req.data.expect) return { changed: t.length };   // list moved since the owner looked
      return await sendAll("interest", t.map((uid) => ({ uid })));
    }

    if (action === "testers") {                                      // emails of people who asked to join, for Play's tester list
      const { u, mine } = await people();
      // only the people not copied yet, unless the owner asks for everyone again
      const uids = [...u].filter(([uid, d]) => d.beta && d.beta.android === "yes" && !mine.has(uid) && (req.data.all || !copied(d))).map(([uid]) => uid);
      const acc = await accounts(uids);
      const now = Timestamp.now();
      await Promise.all(uids.filter((x) => !copied(u.get(x) || {})).map((x) => getFirestore().doc(`users/${x}`).set({ betaMail: { copiedAt: now } }, { merge: true })));
      return { emails: uids.map((x) => acc.get(x)).filter(Boolean).map((a) => a.email).sort() };
    }

    if (action === "sendInvite") {
      const { u, mine } = await people();
      // only people whose email was copied for Play's tester list: the link doesn't work for anyone not added there
      const t = [...u].filter(([uid, d]) => d.beta && d.beta.android === "yes" && !mine.has(uid) && !d.noEmail && copied(d) && !(d.betaMail && d.betaMail.inviteAt)).map(([uid]) => ({ uid }));
      if (req.data.expect != null && t.length !== req.data.expect) return { changed: t.length };
      return await sendAll("invite", t);
    }
  } catch (e) {
    console.error("betaAdmin failed", e);
    throw new HttpsError("internal", String(e.message || e).slice(0, 300));
  }
  throw new HttpsError("invalid-argument", "Unknown action");
});

/* ---------------- the buttons in the email: pokietracker.in/beta ---------------- */
// Opening the link only shows a page; the change happens when the person presses the button on it
// (mail apps open links on their own to check them, which must not sign anyone up).

const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${title} · Pokie</title><style>body{margin:0;background:#15121b;color:#f2edf7;font:16px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif}
.w{max-width:440px;margin:0 auto;padding:48px 22px}.l{font:700 30px Georgia,serif;margin-bottom:22px}.l i{color:#f4c07a;font-style:normal}
h1{font-size:22px;margin:0 0 10px}p{color:#aca4ba;margin:0 0 14px}button,a.b{display:inline-block;font:700 16px inherit;background:#f4c07a;color:#15121b;border:0;border-radius:12px;padding:14px 22px;text-decoration:none;cursor:pointer}</style></head>
<body><div class="w"><div class="l">Pokie<i>.</i></div>${body}</div></body></html>`;

exports.betaRespond = onRequest({ region: "asia-south1", secrets: [RESEND_API_KEY], maxInstances: 3 }, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const q = { ...req.query, ...(typeof req.body === "object" ? req.body : {}) };
  const uid = String(q.u || ""), a = q.a === "stop" ? "stop" : "yes", s = String(q.s || "");
  if (!sigOk(uid, a, s)) { res.status(400).send(page("Link not valid", `<h1>This link doesn't work</h1><p>It may have been cut off. Open it again from the email.</p>`)); return; }
  const db = getFirestore(), ref = db.doc(`users/${uid}`);

  if (req.method === "POST") {
    if (a === "stop") {
      await ref.set({ noEmail: true }, { merge: true });
      // one-click unsubscribe from the mail app needs only a 200
      res.send(page("Unsubscribed", `<h1>You're unsubscribed</h1><p>Pokie won't email you again. The app keeps working as before.</p>`));
    } else {
      const cur = (await ref.get()).data() || {};
      if (!(cur.beta && cur.beta.android === "yes")) await ref.set({ beta: { android: "yes", at: Timestamp.now(), via: "email" } }, { merge: true });
      res.send(page("You're on the list", `<h1>Thank you, you're on the list</h1><p>We'll add your Google account to the Pokie for Android beta and email you the download link soon.</p><a class="b" href="${SITE}">Open Pokie</a>`));
    }
    return;
  }
  const form = (label) => `<form method="post"><input type="hidden" name="u" value="${esc(uid)}"><input type="hidden" name="a" value="${a}"><input type="hidden" name="s" value="${esc(s)}"><button>${label}</button></form>`;
  res.send(a === "stop"
    ? page("Unsubscribe", `<h1>Stop emails from Pokie?</h1><p>You won't get any more emails from us. The app keeps working as before.</p>${form("Unsubscribe")}`)
    : page("Pokie for Android", `<h1>Join the Pokie for Android beta?</h1><p>We'll add your Google account to the beta on Google Play and email you the download link soon.</p>${form("Yes, I'm interested")}`));
});
