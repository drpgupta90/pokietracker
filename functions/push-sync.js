// pushSync: whenever an entry is added, changed or deleted, wake every phone in that family that runs
// the Android app, so its feed alarm, widget and notifications catch up at once without anyone opening Pokie.
// (Example: you fed at 3:00 with a 2h30 alarm for 5:30; your partner logs a feed at 5:00 on the web; your
// phone gets this push, re-reads the entries and moves the alarm to 7:30.)
//
// The app keeps its push addresses on its own login: users/{uid}.push = { <token>: Timestamp }.
// The message carries no baby data, only "something changed in household X"; the app reads the rest itself.
// Addresses Google reports as dead are removed.

const functions = require("firebase-functions/v1");
const logger = require("firebase-functions/logger");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

exports.pushSync = functions
  .region("asia-south1")
  .runWith({ maxInstances: 10, timeoutSeconds: 30 })
  .firestore.document("households/{hid}/events/{eid}")
  .onWrite(async (change, ctx) => {
    const db = getFirestore();
    const hid = ctx.params.hid;
    const hh = await db.doc(`households/${hid}`).get();
    if (!hh.exists) return;
    const members = Array.isArray(hh.data().members) ? hh.data().members : [];
    if (!members.length) return;

    // everyone in the family, the writer included: they may have logged on the web and want their phone current too
    const users = await db.getAll(...members.map((u) => db.doc(`users/${u}`)));
    const owners = new Map();                       // token -> uid
    users.forEach((u) => {
      const p = u.exists ? u.data().push : null;
      if (p && typeof p === "object") Object.keys(p).forEach((t) => owners.set(t, u.id));
    });
    const tokens = [...owners.keys()];
    if (!tokens.length) return;

    const res = await getMessaging().sendEachForMulticast({
      tokens,
      data: { kind: "sync", hid, eid: ctx.params.eid },
      android: { priority: "high", ttl: 3600 * 1000, collapseKey: `sync-${hid}` },
    });

    // drop addresses that no longer exist (app uninstalled, data cleared)
    const dead = [];
    res.responses.forEach((r, i) => {
      const code = r.error && r.error.code;
      if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") dead.push(tokens[i]);
    });
    await Promise.all(dead.map((t) => db.doc(`users/${owners.get(t)}`).update({ [`push.${t}`]: FieldValue.delete() }).catch(() => {})));
    if (res.failureCount) logger.info(`pushSync ${hid}: ${res.successCount} sent, ${res.failureCount} failed, ${dead.length} removed`);
  });
