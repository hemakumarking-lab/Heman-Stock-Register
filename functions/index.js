// Sends an FCM push to all ADMIN phones whenever a new Stock IN/OUT entry is saved.
// Works even when the app is fully closed.
// CHANGE DB_PATH to the path in your Firebase Realtime Database URL.
// Example: https://myproject-default-rtdb.firebaseio.com/hsr.json  ->  "/hsr"
const { onValueWritten } = require("firebase-functions/v2/database");
const admin = require("firebase-admin");
admin.initializeApp();

const DB_PATH = "/hsr_register";

exports.notifyAdminsOnLedger = onValueWritten(
  {
    ref: DB_PATH,
    instance: "hemans-store-register-default-rtdb",
    region: "asia-southeast1",
  },
  async (event) => {
  const after = event.data.after.val();
  const before = event.data.before.val();
  if (!after || !Array.isArray(after.ledger) || !after.ledger.length) return;

  const prevIds = new Set(((before && before.ledger) || []).map((e) => e && e.id));
  const fresh = after.ledger.filter((e) => e && e.id && !prevIds.has(e.id)).slice(0, 5);
  if (!before || !fresh.length) return;

  const tokens = (after.emailReport && after.emailReport.adminFcmTokens) || [];
  if (!tokens.length || (after.emailReport && after.emailReport.adminPushEnabled === false)) return;

  for (const e of fresh.reverse()) {
    const label = e.type === "IN" ? "Stock IN" : "Stock OUT";
    const res = await admin.messaging().sendEachForMulticast({
      tokens,
      notification: {
        title: `HSR Alert: ${label} (${e.code})`,
        body: `${e.description} | Qty: ${e.qty} (${e.bucket}) | By: ${e.user}`,
      },
      data: { id: String(e.id), code: String(e.code || ""), type: String(e.type || "") },
      android: { priority: "high", notification: { channelId: "hsr_stock_alerts" } },
    });
    // drop dead tokens
    const dead = tokens.filter((_, i) => {
      const c = res.responses[i] && res.responses[i].error && res.responses[i].error.code;
      return c === "messaging/registration-token-not-registered" || c === "messaging/invalid-registration-token";
    });
    if (dead.length) {
      await event.data.after.ref.child("emailReport/adminFcmTokens")
        .set(tokens.filter((t) => !dead.includes(t)));
    }
  }
}
);
