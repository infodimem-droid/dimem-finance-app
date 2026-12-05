// The bank e-mail reader. PARSER_SRC is plain JavaScript text so the SAME code runs in the app's tester
// and inside the Google Apps Script in your mailbox.
export const PARSER_SRC = String.raw`function parseBankEmail(subject, body, refDate) {
  var text = (String(subject || "") + "\n" + String(body || "")).replace(/ /g, " ").replace(/\r/g, "");
  var low = text.toLowerCase();
  function num(s) {
    s = s.replace(/\s/g, "");
    var dec = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
    if (dec > -1 && s.length - dec - 1 === 2) return parseFloat(s.slice(0, dec).replace(/[.,]/g, "") + "." + s.slice(dec + 1));
    return parseFloat(s.replace(/[.,]/g, ""));
  }
  var amtRe = /(?:\bR|ZAR)\s?(-?\d{1,3}(?:[ ,]\d{3})+(?:[.,]\d{1,2})?|-?\d+(?:[.,]\d{1,2})?)/g, m, amounts = [];
  while ((m = amtRe.exec(text))) {
    var before = low.slice(Math.max(0, m.index - 30), m.index);
    amounts.push({ v: num(m[1]), bal: /(avail|balance|bal\b)/.test(before) });
  }
  var main = amounts.filter(function (a) { return !a.bal && isFinite(a.v); })[0];
  var bal = amounts.filter(function (a) { return a.bal && isFinite(a.v); })[0];
  var dir = null;
  if (/paid to [a-z ]{0,14}a\/c|deposit|credited|received|payment from|refund|reversal|salary|transfer from|into your/.test(low)) dir = "income";
  else if (/purchase|paid|payment to|debit|withdr|sent|bought|pos |card payment|fee|transfer to|spent|reserved/.test(low)) dir = "expense";
  var MON = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)";
  var desc = "", rm = text.match(new RegExp("\\bRef\\.?\\s*([^\\n]+?)\\.?\\s+\\d{1,2}\\s?" + MON + "[a-z]*\\b", "i"));
  if (rm) desc = rm[1];
  var lm = !desc && text.match(/(?:description|merchant|beneficiary|reference)\s*[:\-]\s*([^\n]{2,60})/i);
  if (lm) desc = lm[1];
  if (!desc) { var am = text.match(/(?:\bat\b|@)\s+([A-Za-z0-9][^\n]{2,50}?)(?=\s+(?:on|using|with|avail|bal|has|was|from|R\s?\d)|\.\s|\.?\n|$)/i); if (am) desc = am[1]; }
  if (!desc) { var tm = text.match(/(?:\bto\b|\bfrom\b)\s+([A-Za-z0-9][^\n]{2,50}?)(?=\s+(?:on|using|with|avail|bal|has|was|ref|R\s?\d)|\.\s|\.?\n|$)/i); if (tm) desc = tm[1]; }
  if (!desc) desc = String(subject || "").trim();
  desc = desc.replace(/\s+(?:on\s+)?\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}.*$/i, "").replace(/[.\s]*(?:avail|bal)\w*.*$/i, "")
             .replace(new RegExp("[.\\s]*\\d{1,2}\\s?" + MON + "[a-z]*(\\s+\\d{1,2}:\\d{2})?\\.?$", "i"), "").replace(/\s+/g, " ").replace(/\.$/, "").trim();
  var atm = desc.match(/^(\d+)\s+ATM$/i);
  if (atm) desc = "ATM cash withdrawal " + atm[1];
  var ref = refDate ? new Date(refDate) : new Date();
  var date = null, d;
  if ((d = text.match(/(\d{4})[-\/](\d{2})[-\/](\d{2})/))) date = d[1] + "-" + d[2] + "-" + d[3];
  else if ((d = text.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/))) date = d[3] + "-" + ("0" + d[2]).slice(-2) + "-" + ("0" + d[1]).slice(-2);
  else if ((d = text.match(new RegExp("(?:^|[^\\d])(\\d{1,2})\\s?(" + MON + ")[a-z]*\\b\\.?,?\\s*(\\d{4})?", "i")))) {
    var mi = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ").indexOf(d[2].toLowerCase()) + 1;
    var yr = d[3] ? +d[3] : ref.getFullYear();
    var cand = new Date(Date.UTC(yr, mi - 1, +d[1]));
    if (!d[3] && cand.getTime() - ref.getTime() > 3 * 86400000) yr -= 1;
    date = yr + "-" + ("0" + mi).slice(-2) + "-" + ("0" + d[1]).slice(-2);
  }
  return { direction: dir, amount: main ? Math.abs(main.v) : null, balance: bal ? bal.v : null, description: desc.slice(0, 120), date: date };
}`;
// eslint-disable-next-line no-new-func
export const parseBankEmail = new Function("subject", "body", "refDate", PARSER_SRC + "; return parseBankEmail(subject, body, refDate);");

export function appsScript({ url, key, token }) {
  return `// DiMEM bank e-mail reader – paste this into script.google.com while signed in as the mailbox that receives the bank e-mails.
var CONFIG = {
  SUPABASE_URL: "${url}",
  ANON_KEY: "${key}",
  TOKEN: "${token}",
  SEARCH: "from:(inContact@fnb.co.za) newer_than:30d",
  LABEL: "DIMEM-sent"
};

${PARSER_SRC}

function run() {
  var label = GmailApp.getUserLabelByName(CONFIG.LABEL) || GmailApp.createLabel(CONFIG.LABEL);
  var threads = GmailApp.search(CONFIG.SEARCH + " -label:" + CONFIG.LABEL, 0, 30);
  threads.forEach(function (th) {
    var ok = true;
    th.getMessages().forEach(function (m) {
      var body = m.getPlainBody(), p = parseBankEmail(m.getSubject(), body, m.getDate().toISOString());
      var payload = { p_token: CONFIG.TOKEN, p_message_id: m.getId(), p_received: m.getDate().toISOString(), p_direction: p.direction, p_amount: p.amount,
        p_description: p.description, p_balance: p.balance, p_date: p.date, p_subject: m.getSubject(), p_raw: body.slice(0, 1500) };
      var r = UrlFetchApp.fetch(CONFIG.SUPABASE_URL + "/rest/v1/rpc/ingest_bank_email", {
        method: "post", contentType: "application/json", muteHttpExceptions: true,
        headers: { apikey: CONFIG.ANON_KEY, Authorization: "Bearer " + CONFIG.ANON_KEY }, payload: JSON.stringify(payload) });
      if (r.getResponseCode() >= 300) { ok = false; Logger.log(r.getContentText()); }
    });
    if (ok) th.addLabel(label);
  });
}
`;
}
