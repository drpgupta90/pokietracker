// Pokie Tracker — server side.
//
// purgeDeletedHouseholds: once a day, wipes every household whose 7-day deletion grace period has ended.
// The app schedules a deletion by writing households/{id}.deletion = { requestedBy, requestedAt, deleteAt }
// (security rules allow this only for the last active admin, at least ~7 days ahead), and any active admin
// can cancel by setting it back to null. Nothing is removed until this function runs after deleteAt.
//
// What it deletes: the household record, every entry under it (events), and its share codes.
// What it tidies: every login that has the household open, in its list of families, or kept for Rejoin.

const { onSchedule } = require("firebase-functions/v2/scheduler");
const logger = require("firebase-functions/logger");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, Timestamp, FieldValue } = require("firebase-admin/firestore");

initializeApp();
const db = getFirestore();

exports.purgeDeletedHouseholds = onSchedule(
  { schedule: "every day 03:17", timeZone: "Asia/Kolkata", region: "asia-south1" },
  async () => {
    const now = Timestamp.now();
    const due = await db.collection("households").where("deletion.deleteAt", "<=", now).get();
    if (due.empty) { logger.info("No households due for deletion."); return; }

    for (const snap of due.docs) {
      const hid = snap.id;
      // Re-read inside a transaction so a last-second "Cancel deletion" wins.
      const stillDue = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(snap.ref);
        const d = fresh.exists ? fresh.data().deletion : null;
        return !!(d && d.deleteAt && d.deleteAt.toMillis() <= Date.now());
      });
      if (!stillDue) { logger.info(`Skipped ${hid}: deletion was cancelled.`); continue; }

      const h = snap.data();
      const writer = db.bulkWriter();

      // share codes pointing at this household (current and any older ones)
      const codes = await db.collection("inviteCodes").where("householdId", "==", hid).get();
      codes.forEach((c) => writer.delete(c.ref));
      if (h.inviteCode && !codes.docs.some((c) => c.id === h.inviteCode)) writer.delete(db.doc(`inviteCodes/${h.inviteCode}`));

      // people: take this family off every login that has it (open now, in their list of families,
      // or kept for Rejoin), and point anyone who had it open at their next family. One write per person.
      const found = new Map();
      const add = (qs) => qs.forEach((u) => found.set(u.id, u));
      add(await db.collection("users").where("householdId", "==", hid).get());
      add(await db.collection("users").where("households", "array-contains", hid).get());
      add(await db.collection("users").where("awayIds", "array-contains", hid).get());
      add(await db.collection("users").where("lastHousehold.id", "==", hid).get());
      found.forEach((u) => {
        const d = u.data();
        const upd = {
          households: FieldValue.arrayRemove(hid),
          awayIds: FieldValue.arrayRemove(hid),
          [`away.${hid}`]: FieldValue.delete(),
        };
        if (d.householdId === hid) {
          const next = (Array.isArray(d.households) ? d.households : []).find((x) => x !== hid);
          upd.householdId = next || null;
        }
        if (d.lastHousehold && d.lastHousehold.id === hid) upd.lastHousehold = FieldValue.delete();
        writer.update(u.ref, upd);
      });

      await writer.close();

      // the household and every entry stored under it
      await db.recursiveDelete(snap.ref);
      logger.info(`Deleted household ${hid} (${codes.size} codes, ${found.size} user records tidied).`);
    }
  }
);

// forwardInboundEmail: forwards mail sent to hello@pokietracker.in into the Pokie Gmail (see forward-email.js)
exports.forwardInboundEmail = require("./forward-email").forwardInboundEmail;
exports.adminStats = require("./admin-stats").adminStats;
exports.pushSync = require("./push-sync").pushSync;
exports.betaAdmin = require("./beta").betaAdmin;
exports.betaRespond = require("./beta").betaRespond;
