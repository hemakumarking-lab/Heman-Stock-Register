const { onRequest } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
const ExcelJS = require("exceljs");
const nodemailer = require("nodemailer");

admin.initializeApp();
const db = admin.firestore();

function getISTDateDDMMYYYY(dateObj = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(dateObj);
  return parts.replace(/\//g, "-");
}

async function buildExcelAttachment(stockRows = [], ledgerRows = []) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "HSR Stock Register";

  const stockSheet = wb.addWorksheet("Updated Stock Report");
  if (stockRows.length) {
    stockSheet.columns = Object.keys(stockRows[0]).map((k) => ({ header: k, key: k, width: 20 }));
    stockRows.forEach((r) => stockSheet.addRow(r));
  } else {
    stockSheet.addRow(["No stock items recorded"]);
  }
  stockSheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  stockSheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } };

  const ledgerSheet = wb.addWorksheet("Stock IN OUT Ledger");
  if (ledgerRows.length) {
    ledgerSheet.columns = Object.keys(ledgerRows[0]).map((k) => ({ header: k, key: k, width: 20 }));
    ledgerRows.forEach((r) => ledgerSheet.addRow(r));
  } else {
    ledgerSheet.addRow(["No ledger entries recorded"]);
  }
  ledgerSheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ledgerSheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } };

  return await wb.xlsx.writeBuffer();
}

async function sendReportEmail({ fromEmail, appPassword, toEmails, subject, body, stockRows, ledgerRows }) {
  const dateStr = getISTDateDDMMYYYY(new Date());
  const validTo = (Array.isArray(toEmails) ? toEmails : [])
    .map((e) => String(e || "").trim())
    .filter((e) => e.includes("@"))
    .slice(0, 4);

  if (!fromEmail || !appPassword || !validTo.length) {
    throw new Error("Missing fromEmail, appPassword, or valid toEmails (max 4)");
  }

  const finalSubject = (subject || "HSR stock report").trim();
  const template = body || "Hi Dear,\n\nFind the updated chennai stock report of {{DATE}}";
  const finalBody = template.replace(/\{\{DATE\}\}/gi, dateStr);
  const xlsxBuffer = await buildExcelAttachment(stockRows, ledgerRows);

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: fromEmail, pass: appPassword }
  });

  return await transporter.sendMail({
    from: `"HSR Stock Register" <${fromEmail}>`,
    to: validTo.join(", "),
    subject: finalSubject,
    text: finalBody,
    attachments: [
      {
        filename: `HSR_Chennai_Stock_and_Ledger_${dateStr}.xlsx`,
        content: xlsxBuffer,
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      }
    ]
  });
}

/**
 * HTTP Relay Endpoint (Configure this URL in Admin Settings -> Mail & Push Relay Endpoint URL)
 * Handles:
 * 1) Real-time Android Push Notifications to all ADMIN devices on Stock IN / Stock OUT
 * 2) Syncing latest Stock, Ledger & Admin Mail Settings for the 7:00 PM IST Scheduler
 * 3) Immediate / Manual report email sending
 */
exports.hsrStockRelay = onRequest({ cors: true }, async (req, res) => {
  try {
    if (req.method === "GET") {
      const snap = await db.collection("hsr_state").doc("latest").get();
      return res.status(200).json(snap.exists ? snap.data() : {});
    }

    const payload = req.body || {};

    if (req.method === "PUT") {
      await db.collection("hsr_state").doc("latest").set(payload, { merge: true });
      return res.status(200).json({ ok: true });
    }

    if (payload.event === "STOCK_IN_OUT_PUSH") {
      const tokens = Array.isArray(payload.adminFcmTokens) ? payload.adminFcmTokens.filter(Boolean) : [];
      if (tokens.length) {
        await admin.messaging().sendEachForMulticast({
          notification: {
            title: payload.title || "HSR Stock Alert",
            body: payload.body || "Stock IN/OUT updated"
          },
          android: {
            priority: "high",
            notification: { channelId: "hsr_stock_alerts", sound: "default" }
          },
          tokens
        });
      }
      return res.status(200).json({ ok: true, notified: tokens.length });
    }

    if (payload.event === "SEND_DAILY_STOCK_LEDGER_EMAIL") {
      await sendReportEmail(payload);
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: "Unsupported event" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * Scheduled Cloud Function: Runs every day at 7:00 PM IST (19:00)
 * Sends Excel attachment containing both Updated Stock Report and Stock IN/OUT Ledger
 */
exports.daily7pmChennaiStockReport = onSchedule(
  { schedule: "0 19 * * *", timeZone: "Asia/Kolkata" },
  async () => {
    const snap = await db.collection("hsr_state").doc("latest").get();
    if (!snap.exists) return;
    const state = snap.data() || {};
    const cfg = state.emailReport || {};

    const stockRows = (state.items || []).map((it, idx) => ({
      "S.No": idx + 1,
      "Part Code": it.code || "",
      "Part Description": it.description || "",
      "Good Qty": Number(it.good) || 0,
      "Defect Qty": Number(it.defect) || 0,
      "Total Stock": (Number(it.good) || 0) + (Number(it.defect) || 0),
      "Bin Location": it.location || "-",
      "Available Serial Nos": Array.isArray(it.serials) ? it.serials.join(", ") : "-"
    }));

    const ledgerRows = (state.ledger || []).map((e, idx) => ({
      "S.No": idx + 1,
      "Type": e.type || "",
      "Date": e.date || "",
      "Time": e.time || "",
      "Part Code": e.code || "",
      "Part Description": e.description || "",
      "Bucket": e.bucket || "GOOD",
      "Qty": Number(e.qty) || 0,
      "Serial No(s)": Array.isArray(e.serials) ? e.serials.join(", ") : "-",
      "Party Category": e.partyCategory || "-",
      "Party Name": e.partyName || "-",
      "Machine Sl No": e.machineSl || "-",
      "Engineer": e.engineer || "-",
      "Docket Details": e.docket || "-",
      "Location": e.location || "-",
      "Recorded By": e.user || "-"
    }));

    await sendReportEmail({
      fromEmail: cfg.fromEmail,
      appPassword: cfg.appPassword,
      toEmails: cfg.toEmails,
      subject: cfg.subject || "HSR stock report",
      body: cfg.body || "Hi Dear,\n\nFind the updated chennai stock report of {{DATE}}",
      stockRows,
      ledgerRows
    });
  }
);
