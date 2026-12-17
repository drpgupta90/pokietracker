// adminStats: the numbers behind pokietracker.in/admin. Callable only by the owner's Google account;
// everyone else gets "not-found", so the admin page can show its plain 404.
// Returns counts only — no names, emails or baby details ever leave the server.
//
// Active user = anyone whose most recent entry (any type) has a time within the last 48 hours.

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");

const OWNER = "drpgupta90@gmail.com";
const H = 3600e3, DAY = 24 * H;
const IST = 5.5 * H;

// Gmail ignores dots and anything after "+" in the name part, so compare the canonical form.
function canon(email) {
  let [u, d] = String(email || "").trim().toLowerCase().split("@");
  if (!u || !d) return "";
  if (d === "gmail.com" || d === "googlemail.com") { u = u.split("+")[0].replace(/\./g, ""); d = "gmail.com"; }
  return u + "@" + d;
}
const istDay = (ms) => Math.floor((ms + IST) / DAY);

exports.adminStats = onCall({ region: "asia-south1", memory: "512MiB", timeoutSeconds: 120 }, async (req) => {
  const tok = req.auth && req.auth.token;
  if (!tok || !tok.email_verified || canon(tok.email) !== canon(OWNER)) throw new HttpsError("not-found", "Not found");

  try { return await compute(req.auth.uid, !!(req.data && req.data.excludeMine)); }
  catch (e) {
    console.error("adminStats failed", e);
    // owner only reaches here, so it's safe to say what went wrong
    throw new HttpsError("internal", `${e.code || "error"}: ${e.message || e}`.slice(0, 400));
  }
});

async function compute(me, excludeMine) {
  const db = getFirestore();
  const now = Date.now(), weekAgo = now - 7 * DAY;

  // families and babies; entries from the last 14 days for activity
  let homes;
  try { homes = await db.collection("households").get(); }
  catch (e) { e.message = "reading families (Firestore): " + e.message; throw e; }
  // "exclude my family": drop every family the owner belongs to, and everyone in those families
  const skipHome = new Set(), skipUser = new Set();
  if (excludeMine) for (const h of homes.docs) {
    const d = h.data(), mem = [...(d.members || []), ...(d.admins || []), ...Object.keys(d.names || {})];
    if (mem.includes(me)) { skipHome.add(h.id); mem.forEach((u) => skipUser.add(u)); }
  }
  // users: every Google account that has signed in
  let users = 0, usersWeek = 0, pageToken;
  const joinedAt = new Map();                // uid → when the account was first created
  do {
    let r;
    try { r = await getAuth().listUsers(1000, pageToken); }
    catch (e) { e.message = "listing sign-ins (Firebase Auth): " + e.message; throw e; }
    for (const u of r.users) {
      joinedAt.set(u.uid, Date.parse(u.metadata.creationTime) || 0);
      if (skipUser.has(u.uid)) continue;
      users++;
      if (Date.parse(u.metadata.creationTime) >= weekAgo) usersWeek++;
    }
    pageToken = r.pageToken;
  } while (pageToken);

  let families = 0, familiesWeek = 0, babies = 0, multi = 0;
  const fam = [];                            // anonymous per-family detail (no names, ids or baby details)
  const lastBy = new Map();                  // uid → latest entry time (ms)
  const perDay = new Map();                  // IST day → Set(uid)
  const types7 = {};
  let e24 = 0, ePrev24 = 0;
  const since = Timestamp.fromMillis(now - 14 * DAY);

  await Promise.all(homes.docs.map(async (h) => {
    if (skipHome.has(h.id)) return;
    const d = h.data();
    if (d.deletion && d.deletion.deleteAt && d.deletion.deleteAt.toMillis() < now) return;
    families++;
    if (d.createdAt && d.createdAt.toMillis && d.createdAt.toMillis() >= weekAgo) familiesWeek++;
    const n = 1 + Object.values(d.babies || {}).filter((b) => b && !b.removed).length;
    babies += n; if (n > 1) multi++;

    const ev = await h.ref.collection("events").where("t", ">=", since).select("t", "type", "createdBy").get();
    // caregivers: admins first, then the rest, in the order they joined
    const mem = [...new Set([...(d.admins || []), ...(d.members || [])])];
    const cg = new Map(mem.map((u) => [u, { admin: (d.admins || []).includes(u), n14: 0, last: 0, types: {}, days: {} }]));
    const famDays = {};
    let famLast = 0;
    for (const e of ev.docs) {
      const x = e.data(), t = x.t && x.t.toMillis ? x.t.toMillis() : 0;
      if (!t || t > now + H) continue;
      const who = skipUser.has(x.createdBy) ? null : x.createdBy;
      if (who && (!lastBy.has(who) || lastBy.get(who) < t)) lastBy.set(who, t);
      if (who) { const k = istDay(t); if (!perDay.has(k)) perDay.set(k, new Set()); perDay.get(k).add(who); }
      if (t >= now - DAY) e24++; else if (t >= now - 2 * DAY) ePrev24++;
      const ty = x.type === "weight" ? "meas" : x.type === "temp" || x.type === "med" ? "med" : x.type || "other";
      if (t >= weekAgo) types7[ty] = (types7[ty] || 0) + 1;
      const dk = istDay(t); famDays[dk] = (famDays[dk] || 0) + 1; if (t > famLast) famLast = t;
      if (!x.createdBy) continue;
      if (!cg.has(x.createdBy)) cg.set(x.createdBy, { admin: false, left: true, n14: 0, last: 0, types: {}, days: {} });
      const c = cg.get(x.createdBy); c.n14++; if (t > c.last) c.last = t; c.types[ty] = (c.types[ty] || 0) + 1; c.days[dk] = (c.days[dk] || 0) + 1;
    }
    // all-time totals: aggregation counts, cheap (no documents downloaded)
    let total = 0;
    try { total = (await h.ref.collection("events").count().get()).data().count; } catch (e) { total = ev.size; }
    const people = await Promise.all([...cg.values()].map(async (c, i) => {
      const uid = [...cg.keys()][i];
      let all = c.n14;
      try { all = (await h.ref.collection("events").where("createdBy", "==", uid).count().get()).data().count; } catch (e) {}
      const today = istDay(now), activeDays = Object.keys(c.days).length;
      // per day since this person joined the family: the later of their sign-up and the family's start
      const famStart = d.createdAt && d.createdAt.toMillis ? d.createdAt.toMillis() : 0;
      const joined = Math.max(joinedAt.get(uid) || 0, famStart) || null;
      const daysIn = joined ? Math.max(1, (now - joined) / DAY) : 14;
      return { admin: c.admin, left: !!c.left || !mem.includes(uid), n14: c.n14, all, last: c.last || null, joined,
               perDay: +(all / daysIn).toFixed(1), today: c.days[today] || 0, activeDays, types: c.types };
    }));
    people.sort((a, b) => (b.admin - a.admin) || (b.n14 - a.n14));
    const created = d.createdAt && d.createdAt.toMillis ? d.createdAt.toMillis() : null;
    const famDaysIn = created ? Math.max(1, (now - created) / DAY) : 14;
    fam.push({ created, babies: n, caregivers: mem.length, total, n14: ev.size, perDay: +(total / famDaysIn).toFixed(1), last: famLast || null,
               days: Array.from({ length: 14 }, (_, j) => famDays[istDay(now) - 13 + j] || 0), people });
  }));

  // label families by age (Family 1 = the oldest), then list the busiest first
  fam.sort((a, b) => (a.created || 0) - (b.created || 0)).forEach((f, i) => { f.label = "Family " + (i + 1); });
  fam.sort((a, b) => (b.last || 0) - (a.last || 0));

  // phones: what each person's last sign-in recorded (users/{uid}.dev = { os, app })
  const os = { android: 0, ios: 0, desktop: 0, other: 0, unknown: 0 }, inApp = { app: 0, browser: 0 };
  try {
    const us = await db.collection("users").select("dev").get();
    const seen = new Set();
    for (const u of us.docs) {
      if (skipUser.has(u.id)) continue;
      seen.add(u.id);
      const v = u.data().dev;
      if (!v || !v.os) { os.unknown++; continue; }
      os[os[v.os] !== undefined ? v.os : "other"]++;
      inApp[v.app ? "app" : "browser"]++;
    }
    os.unknown += Math.max(0, users - seen.size);
  } catch (e) { os.unknown = users; }

  let active = 0;
  for (const t of lastBy.values()) if (t >= now - 2 * DAY) active++;

  const today = istDay(now), days = [];
  for (let k = today - 13; k <= today; k++) days.push({ day: k * DAY - IST, users: perDay.has(k) ? perDay.get(k).size : 0 });

  return { at: now, excluded: excludeMine ? skipHome.size : 0, users, usersWeek, active, families, familiesWeek, babies, multi, e24, ePrev24, types7, days, fam, os, inApp };
}
