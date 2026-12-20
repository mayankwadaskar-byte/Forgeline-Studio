// Vercel serverless function: POST /api/contact
// Sends the brief to the studio's Gmail and an automatic confirmation to the customer.
// Needs Environment Variables in Vercel: GMAIL_USER and GMAIL_APP_PASSWORD (the Gmail that sends),
// and optionally STUDIO_EMAIL (the inbox that receives briefs and customer replies).
const nodemailer = require("nodemailer");

const STUDIO = "Forgeline Studio";
const WA = "919975606374";
const PHONE = "+91 99756 06374";
const hits = new Map(); // simple per-IP limit: 5 briefs per 10 minutes

const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max);
const isEmail = (v) => /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v);

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ success: false, message: "Use POST" });
  const user = process.env.GMAIL_USER, pass = process.env.GMAIL_APP_PASSWORD;
  const inbox = process.env.STUDIO_EMAIL || user;
  if (!user || !pass) return res.status(503).json({ success: false, message: "Email is not set up yet" });

  let b = req.body || {};
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
  if (b._honey) return res.status(200).json({ success: true }); // spam bot

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const now = Date.now(), recent = (hits.get(ip) || []).filter((t) => now - t < 600000);
  if (recent.length >= 5) return res.status(429).json({ success: false, message: "Too many briefs, please try later" });
  hits.set(ip, [...recent, now]);

  const d = {
    name: clean(b.name, 120), email: clean(b.email, 200), phone: clean(b.phone, 30), business: clean(b.business, 160),
    type: clean(b.type, 60), needs: clean(b.needs, 200), size: clean(b.size, 40), message: clean(b.message, 4000),
  };
  if (!d.name || !isEmail(d.email) || !d.message) return res.status(400).json({ success: false, message: "Name, a valid email and a message are needed" });

  const brief = [
    `Name: ${d.name}`, `Email: ${d.email}`, d.phone && `Phone: ${d.phone}`, d.business && `Business: ${d.business}`,
    d.type && `Type: ${d.type}`, d.needs && `Needs: ${d.needs}`, d.size && `Website size: ${d.size}`,
  ].filter(Boolean).join("\n") + "\n\n" + d.message;
  const first = d.name.split(/\s+/)[0];
  const reply = `Hi ${first},

Thank you for contacting ${STUDIO}. We have received your website brief, and a copy of it is below.

What happens next:
1. We read your brief and reply by email or WhatsApp, with questions or a written quote.
2. If it is a good fit, we agree the pages, price and timeline in writing before any work starts.

Want to add something? Just reply to this email, or message us on WhatsApp: https://wa.me/${WA}

Best regards,
Mayank Wadaskar
${STUDIO}
${inbox} · ${PHONE}

---
Your brief
${brief}`;

  try {
    const mail = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
    await mail.sendMail({ from: { name: `${STUDIO} website`, address: user }, to: inbox, replyTo: { name: d.name, address: d.email }, subject: `New website brief from ${d.name}`, text: brief });
    await mail.sendMail({ from: { name: STUDIO, address: user }, to: d.email, replyTo: inbox, subject: `We received your brief · ${STUDIO}`, text: reply });
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error("contact form:", err && err.message);
    return res.status(500).json({ success: false, message: "Could not send the email" });
  }
};
