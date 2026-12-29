import { TermsPages } from './modules/termsDoc.jsx';
import { buildTermsBlocks, DEFAULT_TERMS_TEXT, DEFAULT_PLAN, NEW_DRAW_TEXT, clonePlan } from './terms.js';
import { printTitle } from "./printTitle.js";
import React, { useState, useEffect, useMemo, useRef } from "react";
import Papa from "papaparse";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend
} from "recharts";
import { supabase } from './supabaseClient';
import { BankInboxModule } from "./modules/bankinbox.jsx";
import { ShopImportCard } from "./modules/shopImport.jsx";
import { AllocPicker, allocComplete, AllocBadge, postTransaction, allocateExisting, bulkAllocate, bulkCategory, OVERHEAD } from "./modules/alloc.jsx";
import { BankBalanceCard, bankBalanceFor } from "./modules/bankbalance.jsx";
import SteelModule, { SteelQuoteDoc, SteelBreakdownDoc } from './modules/steel.jsx';
import PrefabModule, { PrefabBreakdownDoc } from './modules/prefab.jsx';
import ContractorsModule from './modules/contractors.jsx';
import StockModule, { StockListDoc } from './modules/stock.jsx';
import AssetsModule from './modules/assets.jsx';
import JobsModule, { JobCardDoc, createJobCardForInvoice } from './modules/jobs.jsx';
import DocumentsModule from './modules/documents.jsx';
import UsersModule from './modules/users.jsx';
import MyWorkModule from './modules/mywork.jsx';
import AlertsPanel from './modules/alerts.jsx';
import { BankStatusCard } from './modules/bankinbox.jsx';
import JobCostingModule, { ProjectReportDoc } from './modules/jobcosting.jsx';
import LettersModule, { LetterDoc } from './modules/letters.jsx';
import PurchasingModule, { PurchaseOrderDoc } from './modules/purchasing.jsx';
import EmailTab, { EmailDialog, DEFAULT_TEMPLATES, elementToPdf } from './modules/email.jsx';
import ProjectBoard from './modules/projectboard.jsx';
import ProjectsModule from './modules/projects.jsx';
import { PayDocsPrint } from './modules/paydocs.jsx';
import HRModule, { PayslipDoc, PayrollSummaryDoc, TimesheetDoc } from './modules/hr.jsx';
import { BrandingContext, useBranding, BrandingTab, cacheLogo, cachedLogo } from './branding.jsx';
import { DEFAULT_BRANDING } from './defaultBranding.js';
import { tabsForRole, canEditModule, normaliseRole } from './roles.js';
import { FilterBar, EMPTY_FILTER, applyFilter, getTheme, setTheme, toNum, fmtQtyShown, sentenceCase, COLORS, uid, fmtMoney, todayISO, Card, SectionTitle, StatBlock, Button, Label, inputStyle } from './ui.jsx';
// ---------- Design tokens ----------

const FONT_IMPORT = `@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap');`;

const CATEGORIES_INCOME = ["Sales", "Services", "Interest", "Other Income"];
const CATEGORIES_EXPENSE = ["Payroll", "Rent", "Utilities", "Supplies", "Marketing", "Software", "Travel", "Taxes", "Contractors", "Other Expense"];

const MONTH_NAMES = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

const STORAGE_KEY = "company-finance-data";

// ---------- Company letterhead assets ----------



function computeItemsTotal(items) {
  return (items || []).filter(it => !it.type || it.type === "item").reduce((s, it) => s + toNum(it.quantity) * toNum(it.unitPrice), 0);
}

function fmtLongDate(iso) {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}

// ---------- Main component ----------
export default function FinanceLedger() {
  const [transactions, setTransactions] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [branding, setBranding] = useState(DEFAULT_BRANDING);
  const [brandingReady, setBrandingReady] = useState(false);
  const brandingBusy = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [tab, setTab] = useState("dashboard");
  const fileInputRef = useRef(null);
  const [importPreview, setImportPreview] = useState(null);
  const [importError, setImportError] = useState(null);
  const [printTarget, setPrintTarget] = useState(null);
  const [authenticated, setAuthenticated] = useState(false);
const [authChecked, setAuthChecked] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [userEmail, setUserEmail] = useState(null);
  const [userId, setUserId] = useState(null);
  const [notice, setNotice] = useState(null);
  const [templates, setTemplates] = useState({});
  const [emailTarget, setEmailTarget] = useState(null);
  const [pdfTarget, setPdfTarget] = useState(null);
  const [companySettingsId, setCompanySettingsId] = useState(null);
  const [vatRegistered, setVatRegistered] = useState(false);
  const [vatRate, setVatRate] = useState(15);
  const [vatNumber, setVatNumber] = useState("");
  const [openingBalance, setOpeningBalance] = useState(0);
  const [openingDate, setOpeningDate] = useState("");

  // Check for an existing Supabase session, and keep it in sync as it changes
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setAuthenticated(true);
        setUserEmail(session.user.email);
        fetchUserRole(session.user.id);
        fetchClients();
        fetchProjects();
        fetchTemplates(); fetchCustomCats();
        fetchBranding();
        fetchTransactions();
        fetchQuotes();
        fetchInvoices();
        fetchCompanySettings();
      }
      setAuthChecked(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        setAuthenticated(true);
        setUserEmail(session.user.email);
        fetchUserRole(session.user.id);
        fetchClients();
        fetchProjects();
        fetchTemplates(); fetchCustomCats();
        fetchBranding();
        fetchTransactions();
        fetchQuotes();
        fetchInvoices();
        fetchCompanySettings();
      } else {
        setAuthenticated(false);
        setUserRole(null);
        setUserEmail(null);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function fetchUserRole(userId) {
    setUserId(userId);
    const { data, error } = await supabase.from('profiles').select('role').eq('id', userId).single();
    if (!error && data) setUserRole(data.role);
  }

  async function fetchClients() {
    const { data, error } = await supabase.from('clients').select('*').order('name');
    if (!error && data) setClients(data);
  }

  async function fetchBranding() {
    if (brandingBusy.current) return;   // sign-in fires this twice; never create two branding rows
    brandingBusy.current = true;
    try { await loadBranding(); } finally { brandingBusy.current = false; }
  }
  async function loadBranding() {
    const { data, error } = await supabase.from('branding').select('*').limit(1).maybeSingle();
    if (error) { setBrandingReady(true); return; }   // table not created yet: keep built-in defaults
    if (!data) {
      // First run: copy the built-in look into Supabase so it can be edited from now on
      const { data: created } = await supabase.from('branding').insert(DEFAULT_BRANDING).select().single();
      if (created) { setBranding({ ...DEFAULT_BRANDING, ...created }); cacheLogo(created.logo); }
    } else { setBranding({ ...DEFAULT_BRANDING, ...data }); cacheLogo(data.logo); }
    setBrandingReady(true);
  }
  async function saveBranding(b) {
    const { id, created_at, updated_at, ...fields } = b;
    const row = { ...fields, updated_at: new Date().toISOString() };
    const { error } = id ? await supabase.from('branding').update(row).eq('id', id) : await supabase.from('branding').insert(row);
    if (error) { setSaveError("Could not save branding: " + error.message); return; }
    setSaveError(null); await fetchBranding();
  }

  const [customCats, setCustomCats] = useState([]);
  async function fetchCustomCats() {
    const { data } = await supabase.from("custom_categories").select("*").order("name");
    setCustomCats(data || []);
  }
  const catsIncome = [...CATEGORIES_INCOME, ...customCats.filter(c => c.type === "income").map(c => c.name)];
  const catsExpense = [...CATEGORIES_EXPENSE, ...customCats.filter(c => c.type === "expense").map(c => c.name)];
  async function fetchTemplates() {
    const { data } = await supabase.from('email_templates').select('*');
    const m = {}; (data || []).forEach(t => { m[t.kind] = { subject: t.subject, body: t.body }; }); setTemplates(m);
  }
  // Prepare the "Send document" dialog: finds the client's e-mail address automatically.
  function openEmail(t) {
    const c = clients.find(x => x.name === t.clientName);
    setEmailTarget({ ...t, clientEmail: t.clientEmail || (c && c.email) || "" });
  }
  // Renders a document off-screen (always in the light theme) and returns it as a PDF file.
  async function makePdf(target) {
    setPdfTarget(target);
    await new Promise(r => setTimeout(r, 450));
    const el = document.getElementById("pdf-area");
    try { return await elementToPdf(el); } finally { setPdfTarget(null); }
  }
  async function fetchProjects() {
    const { data, error } = await supabase.from('projects').select('*').order('created_at', { ascending: false });
    if (!error && data) setProjects(data);
  }

  async function fetchTransactions() {
    const { data, error } = await supabase.from('transactions').select('*').order('date', { ascending: false });
    if (!error && data) setTransactions(data);
  }

  async function fetchQuotes() {
    const { data, error } = await supabase.from('quotes').select('*').order('issue_date', { ascending: false });
    if (!error && data) {
      setQuotes(data.map(q => ({
        id: q.id,
        reference: q.reference,
        client: q.client_name,
        clientInfo: q.client_info,
        project: q.project,
        projectId: q.project_id || null,
        estimateId: q.estimate_id || null,
        issueDate: q.issue_date,
        validUntil: q.valid_until,
        status: q.status,
        items: q.items,
        layout: q.layout,
        terms: q.terms || null,
        amount: q.amount,
      })));
    }
  }

  async function fetchCompanySettings() {
    const { data, error } = await supabase.from('company_settings').select('*').limit(1).single();
    if (!error && data) {
      setCompanySettingsId(data.id);
      setVatRegistered(data.vat_registered);
      setVatRate(data.vat_rate);
      setVatNumber(data.vat_number || "");
      setOpeningBalance(Number(data.opening_balance) || 0);
      setOpeningDate(data.opening_date || "");
    }
  }

  async function updateCompanySettings(updates) {
    if (!companySettingsId) return;
    const { error } = await supabase.from('company_settings').update(updates).eq('id', companySettingsId);
    if (!error) fetchCompanySettings();
  }

  async function fetchInvoices() {
    const { data, error } = await supabase.from('invoices').select('*').order('issue_date', { ascending: false });
    if (!error && data) {
      setInvoices(data.map(i => ({
        id: i.id,
        reference: i.reference,
        client: i.client_name,
        clientInfo: i.client_info,
        project: i.project,
        projectId: i.project_id || null,
        quoteRef: i.quote_ref || "",
        issueDate: i.issue_date,
        dueDate: i.due_date,
        paidDate: i.paid_date,
        status: i.status,
        items: i.items,
        layout: i.layout,
        amount: i.amount,
        source: i.source || "",
        externalRef: i.external_ref || null,
      })));
    }
  }

  async function handleLogin(email, password) {
    setAuthError(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setAuthError(error.message);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
  }

    // Load persisted data
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
      }
    } catch (e) {
      // key likely doesn't exist yet, or was corrupted — that's fine for a first run
    } finally {
      setLoaded(true);
    }
  }, []);

  // Persist on change (after initial load)
  useEffect(() => {
    if (!loaded) return;
    try {
      setSaveError(null);
    } catch (e) {
      setSaveError("Changes aren't saving. Your data will be lost if you close this.");
    }
  }, [loaded]);

  // Trigger the browser print dialog once a print target is rendered
  useEffect(() => {
    if (!printTarget) return;
    const originalTitle = document.title;
    const record = printTarget.payload && (printTarget.payload.invoice || printTarget.payload.quote);
    if (record) {
      const clientName = (record.clientInfo && record.clientInfo.name) || record.client || "Document";
      const ref = record.reference || "";
      document.title = ref ? `${clientName} - ${ref}` : clientName;
    } else { const nm = printTitle(printTarget); if (nm) document.title = nm; }
    const t = setTimeout(() => window.print(), 80);
    const handleAfterPrint = () => { setPrintTarget(null); document.title = originalTitle; };
    window.addEventListener("afterprint", handleAfterPrint);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", handleAfterPrint); document.title = originalTitle; };
  }, [printTarget]);

  async function addTransaction(t) {
    // Expenses recorded without a chosen job (e.g. payroll runs) count as general overhead.
    const alloc = t.alloc !== undefined ? t.alloc : (t.type === "expense" ? OVERHEAD : null);
    const res = await postTransaction({ date: t.date, type: t.type, method: t.method, category: t.category, description: t.description || "", amount: t.amount }, alloc, { projects, quotes, invoices }, userEmail);
    if (!res.error) fetchTransactions(); else setNotice("Could not save: " + res.error.message);
    if (res.jobCostError) setNotice("Saved, but the job cost line failed: " + res.jobCostError.message);
  }
  async function allocateTransaction(tx, alloc) {
    const res = await allocateExisting(tx, alloc, { projects, quotes, invoices }, userEmail);
    if (res.error) setNotice("Could not allocate: " + res.error.message); else fetchTransactions();
  }
  async function addClient(clientObj) {
    const name = (clientObj.name || "").trim();
    if (!name) return;
    const cleaned = { name, reg: clientObj.reg || "", vat: clientObj.vat || "", address: clientObj.address || "", contact: clientObj.contact || "", phone: clientObj.phone || "", email: clientObj.email || "" };
    const existing = clients.find(c => c.name === name);
    if (existing) {
      const { error } = await supabase.from('clients').update(cleaned).eq('id', existing.id);
      if (!error) fetchClients();
    } else {
      const { error } = await supabase.from('clients').insert(cleaned);
      if (!error) fetchClients();
    }
  }
  async function updateClient(id, clientObj) {
    const name = (clientObj.name || "").trim();
    if (!name) return;
    const cleaned = { name, reg: clientObj.reg || "", vat: clientObj.vat || "", address: clientObj.address || "", contact: clientObj.contact || "", phone: clientObj.phone || "", email: clientObj.email || "" };
    const { error } = await supabase.from('clients').update(cleaned).eq('id', id);
    if (!error) fetchClients();
  }
  async function deleteClient(id) {
    const { error } = await supabase.from('clients').delete().eq('id', id);
    if (!error) fetchClients();
  }
  function generateReference(prefix, existingRecords) {
    const today = new Date();
    const yy = String(today.getFullYear()).slice(-2);
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const dd = String(today.getDate()).padStart(2, "0");
    const todayPrefix = `${prefix}${yy}${mm}${dd}/`;
    const todayRefs = existingRecords.map(r => r.reference).filter(ref => ref && ref.startsWith(todayPrefix));
    let letterIdx = 0, number = 1;
    if (todayRefs.length > 0) {
      let maxLetterIdx = 0, maxNumber = 0;
      todayRefs.forEach(ref => {
        const suffix = ref.slice(todayPrefix.length);
        const idx = suffix.charCodeAt(0) - 65;
        const num = parseInt(suffix.slice(1), 10) || 0;
        if (idx > maxLetterIdx || (idx === maxLetterIdx && num > maxNumber)) { maxLetterIdx = idx; maxNumber = num; }
      });
      if (maxNumber >= 9) { letterIdx = maxLetterIdx + 1; number = 1; } else { letterIdx = maxLetterIdx; number = maxNumber + 1; }
    }
    return `${todayPrefix}${String.fromCharCode(65 + letterIdx)}${number}`;
  }
  async function deleteTransaction(id) {
    const { error } = await supabase.from('transactions').delete().eq('id', id);
    if (!error) { await supabase.from('job_costs').delete().eq('source_tx', String(id)); fetchTransactions(); }
  }
  async function addInvoice(inv) {
    const reference = generateReference("INV", invoices);
    const cleaned = { reference, client_name: inv.client, client_info: inv.clientInfo, project: inv.project, issue_date: inv.issueDate, due_date: inv.dueDate, status: inv.status, items: inv.items, layout: inv.layout || "detailed", amount: inv.amount, project_id: inv.projectId || null, quote_ref: inv.quoteRef || "" };
    const { data: saved, error } = await supabase.from('invoices').insert(cleaned).select().single();
    if (!error) {
      fetchInvoices();
      // every invoice gets its own job card, linked to the invoice (and to the quotation it came from)
      try { const jc = await createJobCardForInvoice({ ...inv, reference }, saved && saved.id, quotes); if (jc) setNotice(`Invoice ${reference} created – job card ${jc} was created automatically (see Job Cards).`); } catch (e) { /* role may not be allowed to create job cards */ }
    }
  }
  async function updateInvoice(id, data) {
    const cleaned = { client_name: data.client, client_info: data.clientInfo, project: data.project, issue_date: data.issueDate, due_date: data.dueDate, status: data.status, items: data.items, layout: data.layout || "detailed", amount: data.amount, project_id: data.projectId || null };
    const { error } = await supabase.from('invoices').update(cleaned).eq('id', id);
    if (!error) fetchInvoices();
  }
  async function updateInvoiceStatus(id, status) {
    const updates = { status, paid_date: status === "paid" ? todayISO() : null };
    const { error } = await supabase.from('invoices').update(updates).eq('id', id);
    if (!error) fetchInvoices();
  }
  async function updatePaidDate(id, paidDate) {
    const { error } = await supabase.from('invoices').update({ paid_date: paidDate }).eq('id', id);
    if (!error) fetchInvoices();
  }
    async function deleteInvoice(id) {
    const { error } = await supabase.from('invoices').delete().eq('id', id);
    if (!error) fetchInvoices();
  }
  async function addQuote(q) {
    const reference = generateReference("SQ", quotes);
    const cleaned = { reference, client_name: q.client, client_info: q.clientInfo, project: q.project, issue_date: q.issueDate, valid_until: q.validUntil, status: q.status, items: q.items, layout: q.layout || "detailed", amount: q.amount, project_id: q.projectId || null, terms: q.terms || null };
    const { error } = await supabase.from('quotes').insert(cleaned);
    if (!error) fetchQuotes();
  }
  async function createQuoteFromEstimate(q) {
    const reference = generateReference("SQ", quotes);
    const today = todayISO();
    const valid = new Date(); valid.setDate(valid.getDate() + (Number(q.validDays) || 30));
    const existing = clients.find(c => c.name === q.client);
    const clientInfo = existing ? { name: existing.name, reg: existing.reg, vat: existing.vat, address: existing.address, contact: existing.contact, phone: existing.phone, email: existing.email } : { name: q.client, address: q.clientAddress || "" };
    const { error } = await supabase.from('quotes').insert({ reference, client_name: q.client, client_info: clientInfo, project: q.project, issue_date: today, valid_until: valid.toISOString().slice(0, 10), status: "draft", items: q.items.map(it => ({ id: uid(), ...it })), layout: "detailed", amount: q.amount, estimate_id: q.estimateId || null, project_id: q.projectId || null });
    if (error) return null;
    fetchQuotes();
    return reference;
  }
  async function updateQuote(id, data) {
    const cleaned = { client_name: data.client, client_info: data.clientInfo, project: data.project, issue_date: data.issueDate, valid_until: data.validUntil, status: data.status, items: data.items, layout: data.layout || "detailed", amount: data.amount, project_id: data.projectId || null, terms: data.terms || null };
    const { error } = await supabase.from('quotes').update(cleaned).eq('id', id);
    if (!error) fetchQuotes();
  }
  async function updateQuoteStatus(id, status) {
    const { error } = await supabase.from('quotes').update({ status }).eq('id', id);
    if (!error) fetchQuotes();
  }
  async function deleteQuote(id) {
    const { error } = await supabase.from('quotes').delete().eq('id', id);
    if (!error) fetchQuotes();
  }
  // Make a brand-new unpaid invoice from a quote; the quote itself is left untouched.
  function copyQuoteToInvoice(quote) {
    addInvoice({
      client: quote.client,
      clientInfo: quote.clientInfo,
      project: quote.project,
      projectId: quote.projectId || null,
      quoteRef: quote.reference || "",
      issueDate: todayISO(),
      dueDate: todayISO(),
      items: (quote.items || []).map(it => ({ ...it, id: uid() })),
      layout: quote.layout,
      amount: quote.amount,
      status: "unpaid",
    });
    window.alert("A new invoice was created from this quote, with its job card. Open the Invoices tab to edit it, or Job Cards to see the job.");
  }
  function convertQuoteToInvoice(quote) {
    addInvoice({
      client: quote.client,
      clientInfo: quote.clientInfo,
      project: quote.project,
      projectId: quote.projectId || null,
      quoteRef: quote.reference || "",
      issueDate: todayISO(),
      dueDate: todayISO(),
      items: quote.items,
      layout: quote.layout,
      amount: quote.amount,
      status: "unpaid",
    });
    updateQuoteStatus(quote.id, "converted");
  }

  function handleCSVFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    setImportError(null);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        try {
          const rows = results.data.map(r => normalizeCSVRow(r)).filter(Boolean);
          if (rows.length === 0) {
            setImportError("No valid rows found. Expected columns: date, type, category, description, amount.");
            return;
          }
          const seen = {}; transactions.forEach(t => { const k = [t.date, t.type, Number(t.amount).toFixed(2), String(t.description || "").trim().toLowerCase()].join("|"); seen[k] = (seen[k] || 0) + 1; });
          rows.forEach(r => { const k = [r.date, r.type, Number(r.amount).toFixed(2), String(r.description || "").trim().toLowerCase()].join("|"); if (seen[k] > 0) { seen[k]--; r.dup = true; } });
          setImportPreview(rows);
        } catch (err) {
          setImportError("Couldn't read that file. Check it has date, type, category, description, amount columns.");
        }
      },
      error: () => setImportError("Couldn't read that file."),
    });
    e.target.value = "";
  }

  function normalizeCSVRow(r) {
    const keys = Object.keys(r).reduce((acc, k) => { acc[k.trim().toLowerCase()] = r[k]; return acc; }, {});
    const date = (keys.date || "").trim();
    const amountRaw = (keys.amount || "0").toString().replace(/[$,]/g, "").trim();
    const amount = parseFloat(amountRaw);
    if (!date || isNaN(amount)) return null;
    let type = (keys.type || "").trim().toLowerCase();
    if (type !== "income" && type !== "expense") type = amount >= 0 ? "income" : "expense";
    return {
      date,
      type,
      category: (keys.category || "Other " + (type === "income" ? "Income" : "Expense")).trim(),
      description: (keys.description || "").trim(),
      method: (keys.method || "").trim().toLowerCase() === "cash" ? "cash" : "bank",
      amount: Math.abs(amount),
    };
  }

  async function confirmImport() {
    const fresh = importPreview.filter(r => !r.dup);
    const rows = fresh.map(r => ({ date: r.date, type: r.type, method: r.method === "cash" ? "cash" : "bank", category: r.category, description: r.description || "", amount: r.amount }));
    setImportError(null); setNotice("Importing " + rows.length + " transactions…");
    for (let i = 0; i < rows.length; i += 300) {
      const { error } = await supabase.from('transactions').insert(rows.slice(i, i + 300));
      if (error) { setImportError("Import stopped after " + i + " rows: " + error.message); setNotice(null); await fetchTransactions(); return; }
    }
    // categories that are new to the app are added to the lists so they can be picked and renamed later
    const known = { income: new Set(catsIncome), expense: new Set(catsExpense) };
    const add = []; fresh.forEach(r => { if (r.category && !known[r.type].has(r.category)) { known[r.type].add(r.category); add.push({ type: r.type, name: r.category }); } });
    if (add.length) { await supabase.from('custom_categories').insert(add); await fetchCustomCats(); }
    await fetchTransactions();
    setImportPreview(null);
    setNotice(rows.length + " transactions imported" + (add.length ? ", " + add.length + " new categories added" : "") + (importPreview.length - rows.length ? ", " + (importPreview.length - rows.length) + " skipped because they are already in the app" : "") + ".");
  }
  async function bulkSetCategory(txs, category) {
    const r = await bulkCategory(txs, category); if (r.error) setNotice("Could not change category: " + r.error.message); else { await fetchTransactions(); setNotice(txs.length + " transactions set to " + category + "."); }
  }
  async function bulkSetAllocation(txs, alloc) {
    const r = await bulkAllocate(txs, alloc, { projects, quotes, invoices }, userEmail); if (r.error) setNotice("Could not allocate: " + r.error.message); else { await fetchTransactions(); setNotice(txs.length + " transactions allocated."); }
  }

  const tabs = [
    { id: "dashboard", label: "Dashboard" },
    { id: "transactions", label: "Transactions" },
    { id: "quotes", label: "Quotes" },
    { id: "invoices", label: "Invoices" },
    { id: "statements", label: "Statements" },
    { id: "clients", label: "Clients" },
    { id: "reports", label: "Reports" },
    { id: "projects", label: "Projects" },
    { id: "steel", label: "Steel Costing" },
    { id: "prefab", label: "Prefab" },
    { id: "contractors", label: "Contractors" },
    { id: "stock", label: "Stock" },
    { id: "assets", label: "Assets" },
    { id: "jobs", label: "Job Cards" },
    { id: "jobcosting", label: "Job Costing" },
    { id: "purchasing", label: "Purchasing" },
    { id: "letters", label: "Letters" },
    { id: "documents", label: "Documents" },
    { id: "email", label: "Email" },
    { id: "bank", label: "Bank Inbox" },
    { id: "mywork", label: "My Work" },
    { id: "hr", label: "HR & Payroll" },
    { id: "branding", label: "Branding" },
    { id: "users", label: "Users" },
  ];
  const allowedTabs = tabsForRole(userRole);
  const visibleTabs = tabs.filter(t => allowedTabs.includes(t.id));

if (!authChecked) return null;

  if (!authenticated) {
    return <LoginGate onSubmit={handleLogin} authError={authError} />;
  }

  if (!userRole) return null;
  if (visibleTabs.length && !visibleTabs.some(t => t.id === tab)) setTimeout(() => setTab(visibleTabs[0].id), 0);

  return (
    <BrandingContext.Provider value={branding}>
    <div style={{
      fontFamily: "'DM Sans', 'Inter', sans-serif",
      background: COLORS.paper,
      minHeight: "100%",
      color: COLORS.textMain,
      padding: "0",
    }}>
      <style>{`
        ${FONT_IMPORT}
        .ledger-serif { font-family: 'Fraunces', serif; }
        .ledger-mono { font-family: 'IBM Plex Mono', monospace; font-variant-numeric: tabular-nums; }
        .ledger-tab-btn { transition: all 0.15s ease; }
        .ledger-tab-btn:focus-visible, .ledger-btn:focus-visible, .ledger-input:focus-visible, select:focus-visible {
          outline: 2px solid ${COLORS.brass}; outline-offset: 2px;
        }
        table.ledger-table tbody tr:hover { background: ${COLORS.paperDark}; }
        .ledger-row-line { border-bottom: 1px solid ${COLORS.line}; }
        .print-only { display: none; }
        @media print {
          .tc-measure { display: none !important; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          #root > div > *:not(.print-only) { display: none !important; }
          html, body, #root > div { background: #fff !important; height: auto !important; min-height: 0 !important; }
          .print-only { display: block; width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
      `}</style>

      {notice && <div style={{ background: COLORS.greenSoft, color: COLORS.textMain, borderBottom: `1px solid ${COLORS.green}`, padding: "8px 20px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{notice}</span><button onClick={() => setNotice(null)} style={{ border: "none", background: "none", cursor: "pointer", color: COLORS.ink }}>✕</button></div>}
      <Header saveError={saveError} userEmail={userEmail} userRole={userRole} onLogout={handleLogout} />
      <TabNav tabs={visibleTabs} tab={tab} setTab={setTab} />

      <div style={{ width: "100%", maxWidth: 1900, margin: "0 auto", padding: "24px clamp(12px, 2vw, 32px) 60px", boxSizing: "border-box" }}>
        {!loaded ? null : !visibleTabs.some(t => t.id === tab) ? (
          <Card>You do not have access to this section.</Card>
        ) : tab === "dashboard" ? (
          <Dashboard openingBalance={openingBalance} openingDate={openingDate} projects={projects} quotes={quotes} allowedTabs={allowedTabs} setTab={setTab} canSee={id => allowedTabs.includes(id)} transactions={transactions} invoices={invoices} vatRegistered={vatRegistered} vatRate={vatRate} vatNumber={vatNumber} onUpdateSettings={updateCompanySettings} />
        ) : tab === "transactions" ? (
          <TransactionsTab openingBalance={openingBalance} openingDate={openingDate} onUpdateSettings={updateCompanySettings} bulkSetCategory={bulkSetCategory} bulkSetAllocation={bulkSetAllocation} catsIncome={catsIncome} catsExpense={catsExpense} projects={projects} quotes={quotes} invoices={invoices} allocateTransaction={allocateTransaction}
            transactions={transactions}
            addTransaction={addTransaction}
            deleteTransaction={deleteTransaction}
            fileInputRef={fileInputRef}
            handleCSVFile={handleCSVFile}
            importPreview={importPreview}
            setImportPreview={setImportPreview}
            confirmImport={confirmImport}
            importError={importError}
            setImportError={setImportError}
          />
                ) : tab === "quotes" ? (
          <QuotesTab projects={projects} onSend={openEmail} quotes={quotes} addQuote={addQuote} updateQuote={updateQuote} updateQuoteStatus={updateQuoteStatus} deleteQuote={deleteQuote} convertQuoteToInvoice={convertQuoteToInvoice} copyQuoteToInvoice={copyQuoteToInvoice} onPrint={setPrintTarget} clients={clients} addClient={addClient} />
        ) : tab === "invoices" ? (
          <InvoicesTab canImport={["admin", "finance_manager"].includes(normaliseRole(userRole))} onImported={() => { fetchInvoices(); fetchClients(); }} projects={projects} onSend={openEmail} invoices={invoices} addInvoice={addInvoice} updateInvoice={updateInvoice} updateInvoiceStatus={updateInvoiceStatus} updatePaidDate={updatePaidDate} deleteInvoice={deleteInvoice} onPrint={setPrintTarget} clients={clients} addClient={addClient} />
        ) : tab === "statements" ? (
          <StatementsTab onSend={openEmail} invoices={invoices} clients={clients} onPrint={setPrintTarget} />
        ) : tab === "clients" ? (
          <ClientsTab clients={clients} addClient={addClient} updateClient={updateClient} deleteClient={deleteClient} />
        ) : tab === "projects" ? (
          <ProjectsModule projects={projects} reload={fetchProjects} canEdit={canEditModule(userRole, "projects")} />
        ) : tab === "steel" ? (
          <SteelModule clients={clients} reloadProjects={fetchProjects} vatRegistered={vatRegistered} vatRate={vatRate} onPrint={setPrintTarget} onCreateQuote={createQuoteFromEstimate} projects={projects} canEdit={canEditModule(userRole, "steel")} />
        ) : tab === "prefab" ? (
          <PrefabModule clients={clients} reloadProjects={fetchProjects} vatRegistered={vatRegistered} vatRate={vatRate} onPrint={setPrintTarget} onCreateQuote={createQuoteFromEstimate} projects={projects} canEdit={canEditModule(userRole, "prefab")} />
        ) : tab === "hr" ? (
          <HRModule canEdit={canEditModule(userRole, "hr")} addTransaction={addTransaction} onPrint={setPrintTarget} onSend={openEmail} userEmail={userEmail} />
        ) : tab === "branding" ? (
          <BrandingTab key={branding.id || "default"} branding={branding} onSave={saveBranding} canEdit={canEditModule(userRole, "branding")} />
        ) : tab === "letters" ? (
          <LettersModule clients={clients} canEdit={canEditModule(userRole, "letters")} onPrint={setPrintTarget} onSend={openEmail} companyName={branding.name} />
        ) : tab === "purchasing" ? (
          <PurchasingModule projects={projects} canEdit={canEditModule(userRole, "purchasing")} onPrint={setPrintTarget} onSend={openEmail} userEmail={userEmail} />
        ) : tab === "jobcosting" ? (
          <JobCostingModule projects={projects} quotes={quotes} invoices={invoices} canEdit={canEditModule(userRole, "jobcosting")} onPrint={setPrintTarget} onSend={openEmail} userEmail={userEmail} />
        ) : tab === "bank" ? (
          <BankInboxModule onInvoicePaid={async (id, d) => { await supabase.from("invoices").update({ status: "paid", paid_date: d || todayISO() }).eq("id", id); fetchInvoices(); }} projects={projects} quotes={quotes} invoices={invoices} userEmail={userEmail} catsIncome={catsIncome} catsExpense={catsExpense} reloadCategories={fetchCustomCats} reloadTransactions={fetchTransactions} canEdit={canEditModule(userRole, "bank")} />
        ) : tab === "email" ? (
          <EmailTab templates={templates} reloadTemplates={fetchTemplates} canEdit={canEditModule(userRole, "email")} />
        ) : tab === "jobs" ? (
          <JobsModule quotes={quotes} invoices={invoices} onSend={openEmail} projects={projects} canEdit={canEditModule(userRole, "jobs")} canUseStock={canEditModule(userRole, "jobs") && ["admin", "finance_manager", "workshop_supervisor", "project_manager"].includes(normaliseRole(userRole))} onPrint={setPrintTarget} />
        ) : tab === "documents" ? (
          <DocumentsModule projects={projects} userEmail={userEmail} canEdit={canEditModule(userRole, "documents")} />
        ) : tab === "users" ? (
          <UsersModule myId={userId} />
        ) : tab === "mywork" ? (
          <MyWorkModule userEmail={userEmail} onPrint={setPrintTarget} />
        ) : tab === "stock" ? (
          <StockModule projects={projects} canEdit={canEditModule(userRole, "stock")} onPrint={setPrintTarget} />
        ) : tab === "assets" ? (
          <AssetsModule canEdit={canEditModule(userRole, "assets")} />
        ) : tab === "contractors" ? (
          <ContractorsModule projects={projects} addTransaction={addTransaction} canEdit={canEditModule(userRole, "contractors")} />
        ) : (
          <ReportsTab transactions={transactions} invoices={invoices} onPrint={setPrintTarget} />
        )}
      </div>

{emailTarget && <EmailDialog target={emailTarget} templates={{ ...DEFAULT_TEMPLATES, ...templates }} userEmail={userEmail} makePdf={makePdf} onClose={() => setEmailTarget(null)} />}
      <div id="pdf-area" style={{ position: "fixed", left: -10000, top: 0, width: 800, background: "#fff" }}>{pdfTarget && <PrintDocument target={pdfTarget} vatRegistered={vatRegistered} vatRate={vatRate} vatNumber={vatNumber} />}</div>
      <div className="print-only" id="print-area">
        <PrintDocument target={printTarget} vatRegistered={vatRegistered} vatRate={vatRate} vatNumber={vatNumber} />
      </div>
    </div>
    </BrandingContext.Provider>
  );
}

// ---------- Login gate ----------
function LoginGate({ onSubmit, authError }) {
  const [email, setEmail] = useState("");
  const [pwd, setPwd] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setSubmitting(true);
    await onSubmit(email, pwd);
    setSubmitting(false);
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: COLORS.paper, fontFamily: "'Inter', sans-serif" }}>
      <style>{`${FONT_IMPORT} .ledger-serif { font-family: 'Fraunces', serif; }`}</style>
      <form onSubmit={submit} style={{ background: COLORS.paperCard, border: `1px solid ${COLORS.line}`, borderRadius: 18, padding: 32, width: 320, textAlign: "center", boxShadow: "0 4px 24px rgba(32,39,30,0.06)" }}>
        {cachedLogo() && <img src={cachedLogo()} alt="Logo" style={{ height: 56, objectFit: "contain", marginBottom: 16 }} />}
        <div className="ledger-serif" style={{ fontSize: 18, fontWeight: 700, marginBottom: 4, color: COLORS.ink }}>The Ledger</div>
        <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 20 }}>Sign in to continue</div>
        <input
          type="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="Email"
          autoFocus
          style={{ width: "100%", padding: "10px 12px", borderRadius: 6, border: `1px solid ${COLORS.line}`, fontSize: 14, marginBottom: 10, boxSizing: "border-box" }}
        />
        <input
          type="password"
          value={pwd}
          onChange={e => setPwd(e.target.value)}
          placeholder="Password"
          style={{ width: "100%", padding: "10px 12px", borderRadius: 6, border: `1px solid ${COLORS.line}`, fontSize: 14, marginBottom: 12, boxSizing: "border-box" }}
        />
        {authError && <div style={{ color: COLORS.rust, fontSize: 12, marginBottom: 12 }}>{authError}</div>}
        <button type="submit" disabled={submitting} style={{ width: "100%", padding: "10px 12px", borderRadius: 6, border: "none", background: COLORS.brass, color: "#fff", fontSize: 14, fontWeight: 600, cursor: submitting ? "default" : "pointer", opacity: submitting ? 0.7 : 1 }}>
          {submitting ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </div>
  );
}

// ---------- Letterhead (used on every generated/printed document) ----------
// Letterhead: logo + tagline + company name on the left, silver/red stripes in the middle, the business details on the right.
// Every word and the logo come from the Branding tab, so it stays fully editable (or removable).
export const LETTERHEAD_H = { compact: 118, full: 138 };
const LhIcon = ({ d, size }) => <svg width={size} height={size} viewBox="0 0 24 24" style={{ flex: "none" }}><path d={d} fill="#B0102B" /></svg>;
const ICON_PHONE = "M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1z";
const ICON_PIN = "M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z";
const ICON_WEB = "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 9h-3a15.6 15.6 0 0 0-1.2-5A8 8 0 0 1 18.9 11zM12 4c.8 1.1 1.7 3 2 7h-4c.3-4 1.2-5.9 2-7zM4.1 13h3a15.6 15.6 0 0 0 1.2 5A8 8 0 0 1 4.1 13zm3-2h-3a8 8 0 0 1 4.2-5 15.6 15.6 0 0 0-1.2 5zm4.9 9c-.8-1.1-1.7-3-2-7h4c-.3 4-1.2 5.9-2 7zm2.7-1.9a15.6 15.6 0 0 0 1.2-5h3a8 8 0 0 1-4.2 5z";

function LetterheadHeader({ vatRegistered, vatNumber, compact }) {
  const B = useBranding();
  const H = compact ? LETTERHEAD_H.compact : LETTERHEAD_H.full;
  const k = compact ? 1 : 1.12;           // text scale
  const red = "#B0102B", dark = "#1d2024";
  const tag = String(B.tagline || ""); const ti = tag.indexOf("&");
  const nameParts = String(B.name || "").toUpperCase().split(/(\(PTY\))/);
  const lines = [[ICON_PHONE, B.contact], [ICON_PIN, B.address], [ICON_WEB, B.web]].filter(x => x[1]);
  return (
    <div style={{ position: "relative", height: H, marginBottom: compact ? 10 : 16, background: "linear-gradient(90deg,#ffffff 0%,#ffffff 45%,#f3f4f6 100%)", overflow: "hidden", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <defs>
          <linearGradient id="lhSil" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#8d9399" /><stop offset=".45" stopColor="#f2f3f5" /><stop offset="1" stopColor="#9aa0a6" /></linearGradient>
          <linearGradient id="lhBar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d9dcdf" /><stop offset=".5" stopColor="#f7f8f9" /><stop offset="1" stopColor="#9da3a9" /></linearGradient>
        </defs>
        <polygon points="500,0 516,0 388,93 372,93" fill="url(#lhSil)" />
        <polygon points="516,0 528,0 400,93 388,93" fill="#22252a" />
        <polygon points="528,0 572,0 444,93 400,93" fill={red} />
        <polygon points="572,0 579,0 451,93 444,93" fill="#22252a" />
        <polygon points="0,52 14,60 14,93 0,93" fill={red} /><polygon points="0,66 14,70 14,93 0,93" fill="#22252a" opacity=".85" />
        <polygon points="880,0 1000,0 1000,42" fill="#c9ccd0" /><polygon points="915,0 1000,0 1000,30" fill={red} /><polygon points="955,0 1000,0 1000,17" fill="#22252a" />
        <rect x="0" y="93" width="1000" height="7" fill="url(#lhBar)" /><rect x="0" y="95.9" width="1000" height="1" fill={red} />
      </svg>
      <div style={{ position: "absolute", left: "3%", top: 5, bottom: 12, width: "38%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
        {B.logo && <img src={B.logo} alt="Company logo" style={{ maxHeight: H * 0.55, maxWidth: "100%", objectFit: "contain" }} />}
        {(B.logo_tagline ?? DEFAULT_BRANDING.logo_tagline) && <div style={{ fontSize: 7.2 * k, lineHeight: 1.15, color: dark, marginTop: 1 }}>{B.logo_tagline ?? DEFAULT_BRANDING.logo_tagline}</div>}
        <div style={{ fontSize: 15 * k, fontWeight: 800, color: dark, marginTop: 1, letterSpacing: 0.2 }}>{nameParts.map((t, i) => <span key={i} style={{ color: t === "(PTY)" ? red : dark }}>{t}</span>)}</div>
      </div>
      <div style={{ position: "absolute", left: "60%", right: "2.5%", top: 8, bottom: 12, display: "flex", flexDirection: "column", justifyContent: "center", gap: 2 * k }}>
        <div style={{ fontSize: 14 * k, fontWeight: 800, color: dark, letterSpacing: 0.3 }}>{ti > 0 ? <><span style={{ color: red }}>{tag.slice(0, ti).trim()}</span> {tag.slice(ti)}</> : <span style={{ color: red }}>{tag}</span>}</div>
        {B.services && <div style={{ fontSize: 7.4 * k, color: dark }}>{B.services}</div>}
        {(B.est_line ?? DEFAULT_BRANDING.est_line) && <div style={{ fontSize: 8.6 * k, fontWeight: 700, color: dark, marginTop: 1 }}>{B.est_line ?? DEFAULT_BRANDING.est_line}</div>}
        <div style={{ marginTop: 4 * k, display: "flex", flexDirection: "column", gap: 1.5 * k }}>
          {lines.map(([ic, t], i) => <div key={i} style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 8.4 * k, color: dark }}><LhIcon d={ic} size={9 * k + 1} />{t}</div>)}
          <div style={{ fontSize: 8.4 * k, color: dark, paddingLeft: 0 }}>VAT No: {vatRegistered && vatNumber ? vatNumber : "N/A"}</div>
        </div>
      </div>
    </div>
  );
}

function LetterheadFooter({ pageLabel, compact, stripRatio }) {
  const B = useBranding();
  return (
    <div style={{ borderTop: `1px solid ${COLORS.line}`, marginTop: compact ? 12 : 30, paddingTop: compact ? 7 : 14, breakInside: "avoid", pageBreakInside: "avoid" }}>
      {B.footer_strip && <img src={B.footer_strip} alt="" style={compact ? { width: "100%", height: "auto", aspectRatio: String(stripRatio || 5.3), objectFit: "fill", display: "block", borderRadius: 3 } : { width: "100%", height: "auto", display: "block", borderRadius: 4 }} />}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, marginTop: compact ? 5 : 10 }}>
        <div style={{ fontSize: 10, color: COLORS.textMute, maxWidth: compact ? 560 : 380 }}>
          {B.slogan && <div style={{ fontStyle: "italic", fontWeight: 600, color: COLORS.rust }}>{B.slogan}</div>}
          {pageLabel && <div style={{ marginTop: 4 }}>{pageLabel}</div>}
        </div>
        {B.qr ? <img src={B.qr} alt="QR code" style={{ width: compact ? 46 : 64, height: compact ? 46 : 64 }} /> : <div />}
      </div>
    </div>
  );
}

function useStripRatio(src) {
  const [r, setR] = useState(5.3);
  useEffect(() => {
    if (!src) return; let on = true; const im = new Image();
    im.onload = () => { if (on && im.naturalHeight) setR(im.naturalWidth / im.naturalHeight); };
    im.src = src; return () => { on = false; };
  }, [src]);
  return r;
}

function PrintDocument({ target, vatRegistered, vatRate, vatNumber }) {
  const B = useBranding();
  const stripRatio = useStripRatio(B.footer_strip);
  if (!target) return null;
  const compact = target.type === "quote" || target.type === "letter" || target.type === "invoice"; // quotations and letters use the compact layout
  const qt = target.type === "quote" ? target.payload.quote : null;
  const attach = !!qt && B.terms_enabled !== false && (qt.terms?.include ?? true);
  const termsBlocks = attach ? buildTermsBlocks(B.terms_text || DEFAULT_TERMS_TEXT, { quote_ref: qt.reference, client: qt.client, project: qt.project, date: qt.issueDate }, qt.terms?.plan || DEFAULT_PLAN, computeItemsTotal(qt.items || []), fmtMoney) : null;
  if (termsBlocks) termsBlocks.forEach(b => { if (b.kind === "signature") b.witness = !!qt.terms?.witness; });
  return (
    <>
    <div data-pdfsection="main" style={{ fontFamily: "'Inter', sans-serif", color: COLORS.textMain, background: "#fff", padding: compact ? "10px 14px" : "36px 40px", maxWidth: 800, margin: "0 auto" }}>
      {compact && <style>{`@media print { @page { size: A4; margin: 8mm; } }`}</style>}
      <style>{`${FONT_IMPORT} .ledger-serif { font-family: '"'"'Fraunces'"'"', serif; } .ledger-mono { font-family: '"'"'IBM Plex Mono'"'"', monospace; font-variant-numeric: tabular-nums; }`}</style>
      <LetterheadHeader vatRegistered={vatRegistered} vatNumber={vatNumber} compact={compact} />
      {target.type === "monthlyReport" && <MonthlyReportDoc {...target.payload} />}
      {target.type === "annualReport" && <AnnualReportDoc {...target.payload} />}
      {target.type === "invoice" && <InvoiceDoc {...target.payload} vatRegistered={vatRegistered} vatRate={vatRate} />}
      {target.type === "quote" && <QuoteDoc {...target.payload} vatRegistered={vatRegistered} vatRate={vatRate} />}
      {target.type === "clientStatement" && <ClientStatementDoc {...target.payload} />}
      {target.type === "payslip" && <PayslipDoc {...target.payload} />}
      {target.type === "purchaseOrder" && <PurchaseOrderDoc {...target.payload} />}
      {target.type === "letter" && <LetterDoc {...target.payload} />}
      {target.type === "payDoc" && <PayDocsPrint {...target.payload} />}
      {target.type === "projectReport" && <ProjectReportDoc {...target.payload} />}
      {target.type === "jobCard" && <JobCardDoc {...target.payload} />}
      {target.type === "stockList" && <StockListDoc {...target.payload} />}
      {target.type === "timesheet" && <TimesheetDoc {...target.payload} />}
      {target.type === "payrollSummary" && <PayrollSummaryDoc {...target.payload} />}
      {target.type === "steelQuote" && <SteelQuoteDoc {...target.payload} />}
      {target.type === "prefabBreakdown" && <PrefabBreakdownDoc {...target.payload} />}
      {target.type === "steelBreakdown" && <SteelBreakdownDoc {...target.payload} />}
      <LetterheadFooter pageLabel={`Generated ${fmtLongDate(todayISO())}`} compact={compact} stripRatio={stripRatio} />
    </div>
    {termsBlocks && (
      <div data-pdfsection="terms" style={{ breakBefore: "page", pageBreakBefore: "always" }}>
        <TermsPages blocks={termsBlocks} headerH={LETTERHEAD_H.compact + 10} footerH={B.footer_strip ? Math.round((720 - 44) / stripRatio) + 74 : 80}
          header={<LetterheadHeader vatRegistered={vatRegistered} vatNumber={vatNumber} compact />}
          footer={(n, total) => <LetterheadFooter compact stripRatio={stripRatio} pageLabel={<span style={{ display: "flex", gap: 18, alignItems: "center" }}><span>Terms and Conditions – Quotation {qt.reference} – Page {n} of {total}</span><span>Initial: <span style={{ display: "inline-block", width: 60, borderBottom: "1px solid #666" }} /></span></span>} />} />
      </div>
    )}
    </>
  );
}

function DocStat({ label, value, color }) {
  return (
    <div>
      <div className="ledger-mono" style={{ fontSize: 10, color: COLORS.textMute, textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</div>
      <div className="ledger-mono" style={{ fontSize: 18, fontWeight: 700, color: color || COLORS.textMain }}>{value}</div>
    </div>
  );
}

function DocTable({ rows, positiveColor }) {
  if (!rows.length) return <div style={{ fontSize: 12, color: COLORS.textMute }}>None recorded.</div>;
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, marginTop: 6 }}>
      <thead>
        <tr style={{ borderBottom: `1px solid ${COLORS.line}` }}>
          <th style={{ textAlign: "left", padding: "4px 6px", color: COLORS.textMute, fontWeight: 600 }}>Date</th>
          <th style={{ textAlign: "left", padding: "4px 6px", color: COLORS.textMute, fontWeight: 600 }}>Category</th>
          <th style={{ textAlign: "left", padding: "4px 6px", color: COLORS.textMute, fontWeight: 600 }}>Description</th>
          <th style={{ textAlign: "right", padding: "4px 6px", color: COLORS.textMute, fontWeight: 600 }}>Amount</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(t => (
          <tr key={t.id} style={{ borderBottom: `1px solid ${COLORS.line}` }}>
            <td style={{ padding: "4px 6px" }} className="ledger-mono">{t.date}</td>
            <td style={{ padding: "4px 6px" }}>{t.category}</td>
            <td style={{ padding: "4px 6px", color: COLORS.textMute }}>{t.description}</td>
            <td style={{ padding: "4px 6px", textAlign: "right" }} className="ledger-mono">{fmtMoney(t.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MonthlyReportDoc({ year, month, transactions }) {
  const income = transactions.filter(t => t.type === "income").reduce((s, t) => s + Number(t.amount), 0);
  const expense = transactions.filter(t => t.type === "expense").reduce((s, t) => s + Number(t.amount), 0);
  const net = income - expense;
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700, marginBottom: 2 }}>Monthly Financial Report</div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 16 }}>{MONTH_NAMES[month]} {year}</div>
      <div style={{ display: "flex", gap: 30, marginBottom: 18 }}>
        <DocStat label="Income" value={fmtMoney(income)} color={COLORS.green} />
        <DocStat label="Expenses" value={fmtMoney(expense)} color={COLORS.rust} />
        <DocStat label="Net profit" value={fmtMoney(net)} color={net >= 0 ? COLORS.green : COLORS.rust} />
      </div>
      <div className="ledger-serif" style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>Transactions</div>
      <DocTable rows={transactions} />
    </div>
  );
}

function AnnualReportDoc({ year, transactions, monthlyData }) {
  const income = transactions.filter(t => t.type === "income").reduce((s, t) => s + Number(t.amount), 0);
  const expense = transactions.filter(t => t.type === "expense").reduce((s, t) => s + Number(t.amount), 0);
  const net = income - expense;

  const cashNet = transactions.filter(t => t.method === "cash").reduce((s, t) => s + (t.type === "income" ? Number(t.amount) : -Number(t.amount)), 0);
  const bankNet = transactions.filter(t => t.method === "bank").reduce((s, t) => s + (t.type === "income" ? Number(t.amount) : -Number(t.amount)), 0);
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700, marginBottom: 2 }}>Annual Financial Report</div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 16 }}>{`Mar ${year} – Feb ${year + 1}`}</div>
      <div style={{ display: "flex", gap: 30, marginBottom: 18 }}>
        <DocStat label="Total income" value={fmtMoney(income)} color={COLORS.green} />
        <DocStat label="Total expenses" value={fmtMoney(expense)} color={COLORS.rust} />
        <DocStat label="Net profit" value={fmtMoney(net)} color={net >= 0 ? COLORS.green : COLORS.rust} />
        <DocStat label="Cash" value={fmtMoney(cashNet)} color={cashNet >= 0 ? COLORS.green : COLORS.rust} />
        <DocStat label="Bank" value={fmtMoney(bankNet)} color={bankNet >= 0 ? COLORS.green : COLORS.rust} />
      </div>
      <div className="ledger-serif" style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>Month by month</div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, marginBottom: 18 }}>
        <thead>
          <tr style={{ borderBottom: `1px solid ${COLORS.line}` }}>
            <th style={{ textAlign: "left", padding: "4px 6px", color: COLORS.textMute }}>Month</th>
            <th style={{ textAlign: "right", padding: "4px 6px", color: COLORS.textMute }}>Income</th>
            <th style={{ textAlign: "right", padding: "4px 6px", color: COLORS.textMute }}>Expenses</th>
            <th style={{ textAlign: "right", padding: "4px 6px", color: COLORS.textMute }}>Net</th>
          </tr>
        </thead>
        <tbody>
          {monthlyData.map(m => (
            <tr key={m.name} style={{ borderBottom: `1px solid ${COLORS.line}` }}>
              <td style={{ padding: "4px 6px" }}>{m.name}</td>
              <td style={{ padding: "4px 6px", textAlign: "right" }} className="ledger-mono">{fmtMoney(m.Income)}</td>
              <td style={{ padding: "4px 6px", textAlign: "right" }} className="ledger-mono">{fmtMoney(m.Expenses)}</td>
              <td style={{ padding: "4px 6px", textAlign: "right", fontWeight: 600 }} className="ledger-mono">{fmtMoney(m.Net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ledger-serif" style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>All transactions</div>
      <DocTable rows={transactions} />
    </div>
  );
}
function ClientStatementDoc({ client, mode, year, month, rows, opening, closing }) {
  const periodLabel = mode === "monthly" ? `${MONTH_NAMES[month]} ${year}` : `${year}`;
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700, marginBottom: 2 }}>Client Statement</div>
      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 2 }}>{client}</div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 16 }}>{periodLabel}</div>

      <div style={{ display: "flex", gap: 30, marginBottom: 18 }}>
        <DocStat label="Opening balance" value={fmtMoney(opening)} color={COLORS.textMain} />
        <DocStat label="Closing balance" value={fmtMoney(closing)} color={closing >= 0 ? COLORS.rust : COLORS.green} />
      </div>

      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, marginBottom: 18 }}>
        <thead>
          <tr style={{ borderBottom: `1px solid ${COLORS.line}` }}>
            <th style={{ textAlign: "left", padding: "4px 6px", color: COLORS.textMute }}>Date</th>
            <th style={{ textAlign: "left", padding: "4px 6px", color: COLORS.textMute }}>Description</th>
            <th style={{ textAlign: "right", padding: "4px 6px", color: COLORS.textMute }}>Amount</th>
            <th style={{ textAlign: "right", padding: "4px 6px", color: COLORS.textMute }}>Balance</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={4} style={{ padding: "10px 6px", color: COLORS.textMute }}>No activity in this period.</td></tr>
          ) : rows.map((r, idx) => (
            <tr key={idx} style={{ borderBottom: `1px solid ${COLORS.line}` }}>
              <td style={{ padding: "4px 6px" }} className="ledger-mono">{r.date}</td>
              <td style={{ padding: "4px 6px" }}>{r.label}</td>
              <td style={{ padding: "4px 6px", textAlign: "right" }} className="ledger-mono">
                {r.amount >= 0 ? "+" : "-"}{fmtMoney(Math.abs(r.amount))}
              </td>
              <td style={{ padding: "4px 6px", textAlign: "right", fontWeight: 600 }} className="ledger-mono">{fmtMoney(r.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InvoiceDoc({ invoice, vatRegistered, vatRate }) {
  const B = useBranding();
  const isOverdue = invoice.status !== "paid" && new Date(invoice.dueDate) < new Date();
  const ciQ = invoice.clientInfo || { name: invoice.client };
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
        <div style={{ maxWidth: "48%" }}>
          <div style={{ fontSize: 9, color: COLORS.textMute, textTransform: "uppercase" }}>Billed to</div>
          <div style={{ fontSize: 12, fontWeight: 600 }}>{ciQ.name}</div>
          {ciQ.reg && <div style={{ fontSize: 9, color: COLORS.textMute, marginTop: 2 }}>Reg: {ciQ.reg}</div>}
          {ciQ.vat && <div style={{ fontSize: 9, color: COLORS.textMute }}>VAT: {ciQ.vat}</div>}
          {ciQ.address && <div style={{ fontSize: 9, color: COLORS.textMute }}>{ciQ.address}</div>}
          {ciQ.contact && <div style={{ fontSize: 9, color: COLORS.textMute }}>Contact: {ciQ.contact}</div>}
          {ciQ.phone && <div style={{ fontSize: 9, color: COLORS.textMute }}>Tel: {ciQ.phone}</div>}
          {ciQ.email && <div style={{ fontSize: 9, color: COLORS.textMute }}>{ciQ.email}</div>}
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="ledger-serif" style={{ fontSize: 14, fontWeight: 700, marginBottom: 1 }}>Invoice</div>
          {invoice.reference && <div className="ledger-serif" style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>{invoice.reference}</div>}
          <div style={{ fontSize: 10 }}><span style={{ color: COLORS.textMute }}>Issued: </span><span className="ledger-mono">{invoice.issueDate}</span></div>
          {invoice.project && <div style={{ fontSize: 11, fontWeight: 700, marginTop: 2 }}>{invoice.project}</div>}
          <div style={{ fontSize: 10, marginTop: 2 }}><span style={{ color: COLORS.textMute }}>Due: </span><span className="ledger-mono">{invoice.dueDate}</span></div>
          <div style={{ fontSize: 10, marginTop: 2, fontWeight: 700, color: invoice.status === "paid" ? COLORS.green : isOverdue ? COLORS.rust : COLORS.warn, textTransform: "uppercase" }}>{invoice.status === "paid" ? "Paid" : isOverdue ? "Overdue" : "Unpaid"}</div>
        </div>
      </div>
            <ItemsTable dense layout={invoice.layout} items={invoice.items} fallbackAmount={invoice.amount} fallbackLabel="Services rendered" totalLabel="Total due" vatRegistered={vatRegistered} vatRate={vatRate} />
      <div style={{ marginTop: 10, paddingTop: 8, borderTop: `1px solid ${COLORS.line}`, display: "flex", justifyContent: "space-between", gap: 16, breakInside: "avoid", pageBreakInside: "avoid" }}>
        <div style={{ fontSize: 10, lineHeight: 1.35, color: COLORS.textMute }}>
          <div style={{ fontWeight: 700, color: COLORS.textMain, marginBottom: 2, textTransform: "uppercase", letterSpacing: 0.4 }}>Banking details</div>
          <div>Bank: {B.bank}</div>
          <div>Branch: {B.branch_name} ({B.branch_code})</div>
          <div>Account number: {B.account_number}</div>
        </div>
        <div style={{ fontSize: 8, color: COLORS.textMute, alignSelf: "flex-end", textAlign: "right", maxWidth: 260 }}>{B.note_enabled ? B.note_text : ""}</div>
      </div>
    </div>
  );
}
function QuoteDoc({ quote, vatRegistered, vatRate }) {
  const B = useBranding();
  const ciQ = quote.clientInfo || { name: quote.client };
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
        <div style={{ maxWidth: "48%" }}>
          <div style={{ fontSize: 9, color: COLORS.textMute, textTransform: "uppercase" }}>Prepared for</div>
          <div style={{ fontSize: 12, fontWeight: 600 }}>{ciQ.name}</div>
          {ciQ.reg && <div style={{ fontSize: 9, color: COLORS.textMute, marginTop: 2 }}>Reg: {ciQ.reg}</div>}
          {ciQ.vat && <div style={{ fontSize: 9, color: COLORS.textMute }}>VAT: {ciQ.vat}</div>}
          {ciQ.address && <div style={{ fontSize: 9, color: COLORS.textMute }}>{ciQ.address}</div>}
          {ciQ.contact && <div style={{ fontSize: 9, color: COLORS.textMute }}>Contact: {ciQ.contact}</div>}
          {ciQ.phone && <div style={{ fontSize: 9, color: COLORS.textMute }}>Tel: {ciQ.phone}</div>}
          {ciQ.email && <div style={{ fontSize: 9, color: COLORS.textMute }}>{ciQ.email}</div>}
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="ledger-serif" style={{ fontSize: 14, fontWeight: 700, marginBottom: 1 }}>Quotation</div>
          {quote.reference && <div className="ledger-serif" style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>{quote.reference}</div>}
          <div style={{ fontSize: 10 }}><span style={{ color: COLORS.textMute }}>Date: </span><span className="ledger-mono">{quote.issueDate}</span></div>
          {quote.project && <div style={{ fontSize: 11, fontWeight: 700, marginTop: 2 }}>{quote.project}</div>}
          <div style={{ fontSize: 10, marginTop: 2 }}><span style={{ color: COLORS.textMute }}>Valid until: </span><span className="ledger-mono">{quote.validUntil}</span></div>
          <div style={{ fontSize: 10, marginTop: 2, fontWeight: 700, color: COLORS.brass, textTransform: "uppercase" }}>{quote.status}</div>
        </div>
      </div>
            <ItemsTable dense layout={quote.layout} items={quote.items} fallbackAmount={quote.amount} fallbackLabel="Services quoted" totalLabel="Total quoted" vatRegistered={vatRegistered} vatRate={vatRate} />
      <div style={{ marginTop: 10, paddingTop: 8, borderTop: `1px solid ${COLORS.line}`, display: "flex", justifyContent: "space-between", gap: 16, breakInside: "avoid", pageBreakInside: "avoid" }}>
        <div style={{ fontSize: 10, lineHeight: 1.35, color: COLORS.textMute }}>
          <div style={{ fontWeight: 700, color: COLORS.textMain, marginBottom: 2, textTransform: "uppercase", letterSpacing: 0.4 }}>Banking details</div>
          <div>Bank: {B.bank}</div>
          <div>Branch: {B.branch_name} ({B.branch_code})</div>
          <div>Account number: {B.account_number}</div>
        </div>
        <div style={{ fontSize: 8, color: COLORS.textMute, alignSelf: "flex-end", textAlign: "right", maxWidth: 260 }}>{B.note_enabled ? B.note_text : ""}</div>
      </div>
    </div>
  );
}
// ---------- Header & Nav ----------
function Header({ saveError, userEmail, userRole, onLogout }) {
  const B = useBranding();
  const [theme, setThemeState] = useState(getTheme());
  const flip = () => { const t = theme === "dark" ? "light" : "dark"; setTheme(t); setThemeState(t); };
  return (
    <div style={{ background: COLORS.paperCard, borderBottom: `1px solid ${COLORS.line}`, padding: "14px 20px" }}>
      <div style={{ maxWidth: 1900, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {B.logo && <img src={B.logo} alt="Logo" style={{ height: 44, objectFit: "contain", borderRadius: 6 }} />}
          <div>
            <div className="ledger-serif" style={{ fontSize: 20, fontWeight: 700, letterSpacing: 0.2, color: COLORS.ink }}>The Ledger</div>
            <div style={{ fontSize: 11, color: COLORS.textMute }}>{B.name || "Company"} · business management · version 2h-24 (23 Dec)</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {saveError && (
            <div className="ledger-mono" style={{ fontSize: 12, color: COLORS.rust, background: COLORS.rustSoft, padding: "6px 10px", borderRadius: 8 }}>
              {saveError}
            </div>
          )}
          {userEmail && (
            <div style={{ textAlign: "right", fontSize: 11, color: COLORS.textMute }}>
              <div>{userEmail}</div>
              <div style={{ textTransform: "uppercase", letterSpacing: 0.5, fontWeight: 700, color: COLORS.brass }}>{userRole}</div>
            </div>
          )}
          <button onClick={flip} title="Switch between bright and dark theme" aria-label="Switch theme" style={{ background: COLORS.field, border: `1px solid ${COLORS.line}`, color: COLORS.ink, borderRadius: 999, padding: "7px 14px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
            {theme === "dark" ? "☀ Bright" : "☾ Dark"}
          </button>
          {onLogout && (
            <button onClick={onLogout} style={{ background: COLORS.field, border: `1px solid ${COLORS.line}`, color: COLORS.ink, borderRadius: 999, padding: "7px 16px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
              Log out
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
function TabNav({ tabs, tab, setTab }) {
  return (
    <div style={{ background: COLORS.paperCard, borderBottom: `1px solid ${COLORS.line}`, position: "sticky", top: 0, zIndex: 5 }}>
      <div style={{ maxWidth: 1900, margin: "0 auto", display: "flex", gap: 4, padding: "8px clamp(12px, 2vw, 32px)", overflowX: "auto" }}>
        {tabs.map(t => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              className="ledger-tab-btn"
              onClick={() => setTab(t.id)}
              style={{
                border: "none",
                cursor: "pointer",
                padding: "9px 16px",
                fontSize: 14,
                fontWeight: 600,
                borderRadius: 999,
                background: active ? COLORS.paperDark : "transparent",
                color: active ? COLORS.ink : COLORS.textMute,
                whiteSpace: "nowrap",
                flexShrink: 0,
                fontFamily: "inherit",
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Shared bits ----------




// ---------- Line items (shared by Quotes & Invoices) ----------
const UNIT_OPTIONS = ["", "t", "kg", "m", "m²", "m³", "No", "Item", "Sum", "Hours", "Days", "Set"];
const isLine = it => !it.type || it.type === "item";

// Walks the items and returns each section with its items and total (items before the first section go in an unnamed group)
function groupSections(items) {
  const groups = [];
  let cur = null;
  (items || []).forEach(it => {
    if (it.type === "section") { cur = { id: it.id, title: it.description || "", rows: [], total: 0 }; groups.push(cur); return; }
    if (!cur) { cur = { id: "pre", title: null, rows: [], total: 0 }; groups.push(cur); }
    cur.rows.push(it);
    if (isLine(it)) cur.total += toNum(it.quantity) * toNum(it.unitPrice);
  });
  return groups;
}

// Click-to-open details of a quotation / invoice: every line with its quantity and price.
function DocDetails({ doc, kind, colSpan }) {
  const items = (doc.items && doc.items.length) ? doc.items : [];
  const groups = groupSections(items);
  const total = computeItemsTotal(items);
  const cell = { padding: "5px 8px" };
  return (
    <tr className="ledger-row-line" data-testid="doc-details">
      <td colSpan={colSpan} style={{ padding: "4px 6px 14px 22px", background: COLORS.paperDark }}>
        <div style={{ fontSize: 12, color: COLORS.textMute, margin: "6px 0" }}>
          {kind === "quote" ? "Quotation" : "Invoice"} <b style={{ color: COLORS.textMain }}>{doc.reference}</b> · {doc.client}{doc.project ? " · " + doc.project : ""}{doc.quoteRef ? " · from quotation " + doc.quoteRef : ""}
        </div>
        {items.length === 0 ? <div style={{ fontSize: 13, color: COLORS.textMain }}>No line items saved (total {fmtMoney(doc.amount)}).</div> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, color: COLORS.textMain }}>
            <thead><tr style={{ color: COLORS.textMute, textAlign: "left" }}><th style={cell}>Description</th><th style={{ ...cell, textAlign: "right" }}>Qty</th><th style={{ ...cell, textAlign: "right" }}>Unit price</th><th style={{ ...cell, textAlign: "right" }}>Amount</th></tr></thead>
            <tbody>
              {groups.map((g, gi) => (
                <React.Fragment key={g.id + gi}>
                  {g.title !== null && <tr><td colSpan={4} style={{ ...cell, fontWeight: 700, borderTop: `1px solid ${COLORS.line}` }}>{g.title || "—"}</td></tr>}
                  {g.rows.map(it => it.type === "note"
                    ? <tr key={it.id}><td colSpan={4} style={{ ...cell, color: COLORS.textMute, whiteSpace: "pre-line" }}>{it.description}</td></tr>
                    : <tr key={it.id} style={{ borderTop: `1px solid ${COLORS.line}` }}>
                        <td style={cell}>{it.description || "—"}</td>
                        <td style={{ ...cell, textAlign: "right" }} className="ledger-mono">{fmtQtyShown(it.quantity)}{it.unit ? " " + it.unit : ""}</td>
                        <td style={{ ...cell, textAlign: "right" }} className="ledger-mono">{fmtMoney(toNum(it.unitPrice))}</td>
                        <td style={{ ...cell, textAlign: "right" }} className="ledger-mono">{fmtMoney(toNum(it.quantity) * toNum(it.unitPrice))}</td></tr>)}
                  {g.title !== null && <tr><td colSpan={3} style={{ ...cell, textAlign: "right", fontWeight: 600 }}>Section total</td><td style={{ ...cell, textAlign: "right", fontWeight: 600 }} className="ledger-mono">{fmtMoney(g.total)}</td></tr>}
                </React.Fragment>))}
              <tr style={{ borderTop: `2px solid ${COLORS.line}` }}><td colSpan={3} style={{ ...cell, textAlign: "right", fontWeight: 700 }}>Total of items (excl. VAT)</td><td style={{ ...cell, textAlign: "right", fontWeight: 700 }} className="ledger-mono">{fmtMoney(total)}</td></tr>
            </tbody>
          </table>)}
      </td>
    </tr>
  );
}

function LineItemsEditor({ items, setItems, layout, setLayout }) {
  function updateItem(id, field, value) {
    setItems(items.map(it => it.id === id ? { ...it, [field]: value } : it));
  }
  function addItem() { setItems([...items, { id: uid(), type: "item", description: "", quantity: 1, unit: "", unitPrice: "" }]); }
  function addSection() { setItems([...items, { id: uid(), type: "section", description: "" }]); }
  function addNote() { setItems([...items, { id: uid(), type: "note", description: "" }]); }
  function removeItem(id) {
    if (items.filter(isLine).length <= 1 && isLine(items.find(x => x.id === id) || {})) return;
    setItems(items.filter(it => it.id !== id));
  }
  function move(idx, dir) {
    const j = idx + dir;
    if (j < 0 || j >= items.length) return;
    const a = [...items]; [a[idx], a[j]] = [a[j], a[idx]]; setItems(a);
  }
  const total = computeItemsTotal(items);
  const groups = groupSections(items);
  const sectionTotal = id => (groups.find(g => g.id === id) || { total: 0 }).total;
  const hasSections = items.some(it => it.type === "section");
  const arrow = { background: "none", border: `1px solid ${COLORS.line}`, borderRadius: 6, cursor: "pointer", fontSize: 11, padding: "2px 6px", color: COLORS.textMute };

  return (
    <div style={{ width: "100%" }}>
      <Label>Line items</Label>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {items.map((it, idx) => {
          const mover = (
            <span style={{ display: "inline-flex", gap: 2 }}>
              <button type="button" title="Move up" onClick={() => move(idx, -1)} style={arrow}>▲</button>
              <button type="button" title="Move down" onClick={() => move(idx, 1)} style={arrow}>▼</button>
            </span>
          );
          const remove = <button type="button" onClick={() => removeItem(it.id)} style={{ background: "none", border: "none", color: COLORS.textMute, cursor: "pointer", fontSize: 12 }}>Remove</button>;
          if (it.type === "section") return (
            <div key={it.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", background: COLORS.paperDark, borderRadius: 10, padding: "8px 10px" }}>
              <span className="ledger-mono" style={{ fontSize: 11, color: COLORS.brass, fontWeight: 700 }}>SECTION</span>
              <input className="ledger-input" type="text" placeholder="Section title, e.g. HOT DIPPED GALVANISED STEEL ELEMENTS" value={it.description} onChange={e => updateItem(it.id, "description", e.target.value)} style={{ ...inputStyle, flex: "1 1 260px", fontWeight: 700 }} />
              <div className="ledger-mono" style={{ fontSize: 13, fontWeight: 700 }}>{fmtMoney(sectionTotal(it.id))}</div>
              {mover}{remove}
            </div>
          );
          if (it.type === "note") return (
            <div key={it.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
              <span className="ledger-mono" style={{ fontSize: 11, color: COLORS.textMute, paddingTop: 10 }}>NOTE</span>
              <textarea className="ledger-input" placeholder="Description / specification text (no price) – e.g. 'Welded columns in single lengths… Refer to drawing no. …'" value={it.description} onChange={e => updateItem(it.id, "description", e.target.value)} style={{ ...inputStyle, flex: "1 1 300px", minHeight: 52 }} />
              {mover}{remove}
            </div>
          );
          return (
            <div key={it.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <input className="ledger-input" type="text" placeholder="Description" value={it.description} onChange={e => updateItem(it.id, "description", e.target.value)} style={{ ...inputStyle, flex: "1 1 220px", minWidth: 160 }} />
              <input className="ledger-input" type="text" inputMode="decimal" placeholder="Qty (e.g. 0.5)" value={it.quantity} onChange={e => updateItem(it.id, "quantity", e.target.value)} style={{ ...inputStyle, width: 100 }} />
              <input className="ledger-input" type="text" list="ledger-units" placeholder="Unit" value={it.unit || ""} onChange={e => updateItem(it.id, "unit", e.target.value)} style={{ ...inputStyle, width: 72 }} />
              <input className="ledger-input" type="text" inputMode="decimal" placeholder="Unit price" value={it.unitPrice} onChange={e => updateItem(it.id, "unitPrice", e.target.value)} style={{ ...inputStyle, width: 110 }} />
              <div className="ledger-mono" style={{ width: 100, textAlign: "right", fontSize: 13, fontWeight: 600 }}>
                {fmtMoney(toNum(it.quantity) * toNum(it.unitPrice))}
              </div>
              {mover}{remove}
            </div>
          );
        })}
      </div>
      <datalist id="ledger-units">{UNIT_OPTIONS.filter(Boolean).map(u => <option key={u} value={u} />)}</datalist>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Button type="button" variant="secondary" onClick={addItem}>+ Add item</Button>
          <Button type="button" variant="secondary" onClick={addSection}>+ Add section</Button>
          <Button type="button" variant="secondary" onClick={addNote}>+ Add note</Button>
          <Button type="button" variant="secondary" onClick={() => setItems(items.map(it => ({ ...it, description: sentenceCase(it.description) })))} title="Changes DESCRIPTIONS TYPED IN CAPITALS to normal sentence case">Fix CAPITALS</Button>
        </div>
        <div className="ledger-mono" style={{ fontSize: 15, fontWeight: 700 }}>Total: {fmtMoney(total)}</div>
      </div>
      {hasSections && setLayout && (
        <div style={{ marginTop: 12, padding: "10px 12px", border: `1px solid ${COLORS.line}`, borderRadius: 10, background: COLORS.field, fontSize: 13 }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>How the printed document shows the sections</div>
          <label style={{ display: "flex", gap: 6, marginBottom: 4 }}><input type="radio" checked={layout !== "sections" && layout !== "compact"} onChange={() => setLayout("detailed")} />Full detail – every item with its price, a total after each section, then a summary of sections</label>
          <label style={{ display: "flex", gap: 6, marginBottom: 4 }}><input type="radio" checked={layout === "compact"} onChange={() => setLayout("compact")} />Compact – one line per section: the section name, quantity 1 and the section price. All details, section totals and the summary are hidden. Your items stay saved, so you can switch back at any time.</label>
          <label style={{ display: "flex", gap: 6 }}><input type="radio" checked={layout === "sections"} onChange={() => setLayout("sections")} />Sections only – just each section title with its price (item prices are hidden from the client)</label>
        </div>
      )}
    </div>
  );
}

function ItemsTable({ items, fallbackAmount, fallbackLabel, totalLabel, vatRegistered, vatRate, layout, dense }) {
  const list = (items && items.length > 0) ? items : [{ id: "legacy", description: fallbackLabel || "Services rendered", quantity: 1, unitPrice: fallbackAmount || 0 }];
  const total = computeItemsTotal(list);
  const groups = groupSections(list);
  const sectioned = list.some(it => it.type === "section");
  const sectionsOnly = sectioned && layout === "sections";
  const compact = sectioned && layout === "compact"; // one plain line per section: title, qty 1, section price
  const td = { padding: dense ? "2px 6px" : "6px 6px" };
  const GALV = { backgroundColor: "#dadfe3", backgroundImage: "linear-gradient(#e9ecef, #cdd3d8)", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" };
  const hp = "3px 6px";
  const R = { textAlign: "right" };
  const keep = { breakInside: "avoid", pageBreakInside: "avoid" };
  const rowsOut = [];
  groups.forEach((g, gi) => {
    if (compact && g.title !== null) {
      rowsOut.push(
        <tr key={"c" + g.id + gi} style={{ ...keep, borderBottom: `1px solid ${COLORS.line}` }}>
          <td style={{ ...td, fontWeight: 700 }}>{sentenceCase(g.title) || "—"}</td>
          <td style={{ ...td, ...R }} className="ledger-mono">1</td>
          <td style={{ ...td, ...R }} className="ledger-mono">{fmtMoney(g.total)}</td>
          <td style={{ ...td, ...R }} className="ledger-mono">{fmtMoney(g.total)}</td>
        </tr>
      );
      return;
    }
    if (g.title !== null) {
      rowsOut.push(
        <tr key={"h" + g.id + gi} style={{ ...keep, background: COLORS.paperDark }}>
          <td colSpan={sectionsOnly ? 3 : 4} style={{ padding: hp, fontWeight: 700, fontSize: 13 }}>{sentenceCase(g.title) || "—"}</td>
          {sectionsOnly && <td style={{ padding: "9px 6px", ...R, fontWeight: 700 }} className="ledger-mono">{fmtMoney(g.total)}</td>}
        </tr>
      );
    }
    if (!sectionsOnly) {
      g.rows.forEach(it => {
        if (it.type === "note") {
          rowsOut.push(<tr key={it.id} style={keep}><td colSpan={4} style={{ padding: "6px 6px", fontSize: 11, color: COLORS.textMute, whiteSpace: "pre-line" }}>{it.description}</td></tr>);
        } else {
          rowsOut.push(
            <tr key={it.id} style={{ ...keep, borderBottom: `1px solid ${COLORS.line}` }}>
              <td style={td}>{sentenceCase(it.description) || "—"}</td>
              <td style={{ ...td, ...R }} className="ledger-mono">{fmtQtyShown(it.quantity)}{it.unit ? <span style={{ fontSize: 10, marginLeft: 3, fontFamily: "inherit", color: COLORS.textMute }}>{it.unit}</span> : null}</td>
              <td style={{ ...td, ...R, paddingRight: dense ? 10 : 6 }} className="ledger-mono">{fmtMoney(toNum(it.unitPrice))}</td>
              <td style={{ ...td, ...R }} className="ledger-mono">{fmtMoney(toNum(it.quantity) * toNum(it.unitPrice))}</td>
            </tr>
          );
        }
      });
      if (g.title !== null) {
        rowsOut.push(
          <tr key={"t" + g.id + gi} style={{ ...keep, borderTop: `1px solid ${COLORS.ink}` }}>
            <td colSpan={3} style={{ padding: dense ? "4px 6px" : "8px 6px", ...R, fontWeight: 700, fontSize: 12 }}>Total – {sentenceCase(g.title) || "section"}</td>
            <td style={{ padding: dense ? "4px 6px" : "8px 6px", ...R, fontWeight: 700 }} className="ledger-mono">{fmtMoney(g.total)}</td>
          </tr>
        );
      }
    }
  });
  // Summary of sections (only when there is more than one section, and not already the whole table)
  const named = groups.filter(g => g.title !== null);
  const showSummary = sectioned && !sectionsOnly && !compact && named.length > 1;
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: dense ? 10 : 11.5 }}>
      <thead style={{ display: "table-header-group" }}>
        <tr style={{ borderTop: `${dense ? 2 : 3}px solid #111`, borderBottom: `${dense ? 2 : 3}px solid ${COLORS.rust}`, fontSize: dense ? 10.5 : 11 }}>
          <th style={{ ...GALV, textAlign: "left", padding: "3px 6px" }}>Description</th>
          {!sectionsOnly && <th style={{ ...GALV, textAlign: "right", padding: "3px 6px" }}>Qty</th>}
          {!sectionsOnly && <th style={{ ...GALV, textAlign: "right", padding: "3px 6px" }}>Unit price</th>}
          {sectionsOnly && <th style={{ ...GALV, padding: "6px" }} colSpan={2}></th>}
          <th style={{ ...GALV, textAlign: "right", padding: "3px 6px" }}>Amount</th>
        </tr>
      </thead>
      <tbody>
        {rowsOut}
        {showSummary && (
          <>
            <tr style={{ ...keep, background: COLORS.paperDark }}><td colSpan={4} style={{ padding: hp, fontWeight: 700, fontSize: 13 }}>Summary of sections</td></tr>
            {named.map((g, i) => (
              <tr key={"s" + g.id + i} style={{ ...keep, borderBottom: `1px solid ${COLORS.line}` }}>
                <td colSpan={3} style={{ padding: "6px" }}>{sentenceCase(g.title)}</td>
                <td style={{ padding: "6px", ...R }} className="ledger-mono">{fmtMoney(g.total)}</td>
              </tr>
            ))}
          </>
        )}
      </tbody>
      <tfoot style={{ display: "table-row-group" }}>
        <tr>
          <td colSpan={3} style={{ padding: dense ? "4px 6px" : "10px 6px", textAlign: "right", fontWeight: vatRegistered ? 400 : 700, ...(dense && !vatRegistered ? { background: "#eceef0", fontSize: 13, borderTop: `1px solid ${COLORS.line}` } : {}) }}>{vatRegistered ? "Subtotal" : (totalLabel || "Total")}</td>
          <td style={{ padding: dense ? "4px 6px" : "10px 6px", textAlign: "right", fontWeight: vatRegistered ? 400 : 700, ...(dense && !vatRegistered ? { background: "#eceef0", fontSize: 13, color: COLORS.rust, borderTop: `1px solid ${COLORS.line}` } : {}) }} className="ledger-mono">{fmtMoney(total)}</td>
        </tr>
        {vatRegistered && (
          <>
            <tr>
              <td colSpan={3} style={{ padding: dense ? "2px 6px" : "4px 6px", textAlign: "right" }}>{`VAT (${vatRate}%)`}</td>
              <td style={{ padding: dense ? "2px 6px" : "4px 6px", textAlign: "right" }} className="ledger-mono">{fmtMoney(total * (Number(vatRate) || 0) / 100)}</td>
            </tr>
            <tr>
              <td colSpan={3} style={{ padding: dense ? "5px 6px" : "10px 6px", textAlign: "right", fontWeight: 700, borderTop: `1px solid ${COLORS.line}`, ...(dense ? { background: "#eceef0", fontSize: 13 } : {}) }}>{totalLabel || "Total"}</td>
              <td style={{ padding: dense ? "5px 6px" : "10px 6px", textAlign: "right", fontWeight: 700, borderTop: `1px solid ${COLORS.line}`, ...(dense ? { background: "#eceef0", fontSize: 13, color: COLORS.rust } : {}) }} className="ledger-mono">{fmtMoney(total * (1 + (Number(vatRate) || 0) / 100))}</td>
            </tr>
          </>
        )}
      </tfoot>
    </table>
  );
}
// ---------- Dashboard ----------
function Dashboard({ openingBalance, openingDate, projects, quotes, allowedTabs, transactions, invoices, vatRegistered, vatRate, vatNumber, onUpdateSettings, setTab, canSee }) {
  const B = useBranding();
  const [vatForm, setVatForm] = useState({ vatRegistered, vatRate, vatNumber });
  const now = new Date();
  const thisMonth = now.getMonth();
  const thisYear = now.getFullYear();

  const monthTx = transactions.filter(t => {
    const d = new Date(t.date);
    return d.getMonth() === thisMonth && d.getFullYear() === thisYear;
  });
  const income = monthTx.filter(t => t.type === "income").reduce((s, t) => s + Number(t.amount), 0);
  const expense = monthTx.filter(t => t.type === "expense").reduce((s, t) => s + Number(t.amount), 0);
  const net = income - expense;

  const cashBalance = transactions.filter(t => t.method === "cash").reduce((s, t) => s + (t.type === "income" ? Number(t.amount) : -Number(t.amount)), 0);
  const bankBalance = bankBalanceFor(transactions, openingBalance, openingDate);

  const outstanding = invoices.filter(i => i.status !== "paid");
  const outstandingTotal = outstanding.reduce((s, i) => s + Number(i.amount), 0);
  const overdue = outstanding.filter(i => new Date(i.dueDate) < now);

  const recent = [...transactions].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6);

  if (transactions.length === 0 && invoices.length === 0) {
    return (
      <Card style={{ textAlign: "center", padding: 44 }}>
        <div className="ledger-serif" style={{ fontSize: 22, marginBottom: 8 }}>The books are empty</div>
        <div style={{ color: COLORS.textMute, fontSize: 14, maxWidth: 420, margin: "0 auto" }}>
          Add a transaction or an invoice to get started — or import a CSV of your existing records from the Transactions tab.
        </div>
      </Card>
    );
  }

  const quick = [["quotes", "New quote", "Prepare an estimate"], ["invoices", "New invoice", "Bill a client"], ["transactions", "Add transaction", "Track money in or out"]].filter(q => !canSee || canSee(q[0]));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div className="ledger-mono" style={{ fontSize: 11, letterSpacing: 1, color: COLORS.textMute, textTransform: "uppercase" }}>Your business at a glance</div>
          <div className="ledger-serif" style={{ fontSize: 30, fontWeight: 700, margin: "4px 0" }}>Welcome to {B.name || "your business"}</div>
          <div style={{ fontSize: 14, color: COLORS.textMute }}>Here's what's happening with your business this month.</div>
        </div>
        {setTab && <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>{quick.map(([t, l], i) => <Button key={t} variant={i === 1 ? "primary" : "secondary"} onClick={() => setTab(t)}>+ {l}</Button>)}</div>}
      </div>
      <ProjectBoard projects={projects} quotes={quotes} invoices={invoices} allowed={allowedTabs || []} setTab={setTab} />
      {(allowedTabs || []).includes("bank") && <BankStatusCard setTab={setTab} />}
      <AlertsPanel transactions={transactions} invoices={invoices} quotes={quotes} allowed={allowedTabs || []} setTab={setTab} />
      <Card>
        <SectionTitle>Company settings</SectionTitle>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            <input type="checkbox" checked={vatForm.vatRegistered} onChange={e => setVatForm({ ...vatForm, vatRegistered: e.target.checked })} />
            VAT registered
          </label>
          <input type="number" step="0.01" value={vatForm.vatRate} onChange={e => setVatForm({ ...vatForm, vatRate: e.target.value })} style={{ ...inputStyle, width: 90 }} placeholder="VAT %" />
          <input type="text" value={vatForm.vatNumber} onChange={e => setVatForm({ ...vatForm, vatNumber: e.target.value })} style={{ ...inputStyle, width: 200 }} placeholder="VAT number" />
          <button onClick={() => onUpdateSettings({ vat_registered: vatForm.vatRegistered, vat_rate: Number(vatForm.vatRate) || 0, vat_number: vatForm.vatNumber })} style={{ padding: "8px 16px", background: COLORS.brass, color: COLORS.onAccent, border: "none", borderRadius: 4, cursor: "pointer" }}>Save</button>
        </div>
      </Card>

      <Card>
        <SectionTitle>Account balances</SectionTitle>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
          <StatBlock label="Cash balance" value={fmtMoney(cashBalance)} color={cashBalance >= 0 ? COLORS.green : COLORS.rust} />
          <StatBlock label="Bank balance" value={fmtMoney(bankBalance)} color={bankBalance >= 0 ? COLORS.green : COLORS.rust} />
        </div>
      </Card>

      <Card>
        <SectionTitle sub={`${MONTH_NAMES[thisMonth]} ${thisYear}`}>This month</SectionTitle>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
          <StatBlock label="Income" value={fmtMoney(income)} color={COLORS.green} />
          <StatBlock label="Expenses" value={fmtMoney(expense)} color={COLORS.rust} />
          <StatBlock label="Net" value={fmtMoney(net)} color={net >= 0 ? COLORS.green : COLORS.rust} />
          <StatBlock label="Outstanding invoices" value={fmtMoney(outstandingTotal)} color={COLORS.brass} />
        </div>
      </Card>

      {overdue.length > 0 && (
        <Card style={{ background: COLORS.rustSoft, borderColor: COLORS.rust }}>
          <div className="ledger-serif" style={{ fontWeight: 600, marginBottom: 6 }}>
            {overdue.length} invoice{overdue.length > 1 ? "s" : ""} overdue
          </div>
          <div style={{ fontSize: 13, color: COLORS.textMain }}>
            {overdue.map(i => i.client).join(", ")} — {fmtMoney(overdue.reduce((s, i) => s + Number(i.amount), 0))} total.
          </div>
        </Card>
      )}

      <Card>
        <SectionTitle>Recent activity</SectionTitle>
        {recent.length === 0 ? (
          <div style={{ color: COLORS.textMute, fontSize: 13 }}>No transactions logged yet.</div>
        ) : (
          <table className="ledger-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <tbody>
              {recent.map(t => (
                <tr key={t.id} className="ledger-row-line">
                  <td style={{ padding: "8px 6px", color: COLORS.textMute, whiteSpace: "nowrap" }} className="ledger-mono">{t.date}</td>
                  <td style={{ padding: "8px 6px" }}>{t.description || t.category}</td>
                  <td style={{ padding: "8px 6px", color: COLORS.textMute }}>{t.category}</td>
                  <td style={{ padding: "8px 6px", textAlign: "right", fontWeight: 600, color: t.type === "income" ? COLORS.green : COLORS.rust }} className="ledger-mono">
                    {t.type === "income" ? "+" : "-"}{fmtMoney(t.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

// ---------- Transactions Tab ----------
function TransactionsTab({ openingBalance, openingDate, onUpdateSettings, bulkSetCategory, bulkSetAllocation, catsIncome, catsExpense, projects, quotes, invoices, allocateTransaction, transactions, addTransaction, deleteTransaction, fileInputRef, handleCSVFile, importPreview, setImportPreview, confirmImport, importError, setImportError }) {
const [form, setForm] = useState({ date: todayISO(), type: "income", method: "bank", category: CATEGORIES_INCOME[0], description: "", amount: "" });
  const [filterType, setFilterType] = useState("all");
  const [sortDesc, setSortDesc] = useState(true);
  const [allocMsg, setAllocMsg] = useState("");
  const [q, setQ] = useState("");
  const [month, setMonth] = useState("");
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState(() => new Set());
  const [bulkCat, setBulkCat] = useState("");
  const [bulkAlloc, setBulkAlloc] = useState(null);
  const PAGE = 100;
  const [editAlloc, setEditAlloc] = useState(null);

  function submit(e) {
    e.preventDefault();
    const amt = parseFloat(form.amount);
    if (!form.date || isNaN(amt) || amt <= 0) return;
    if (form.type === "expense" && !allocComplete(form.alloc)) { setAllocMsg("Choose which project, quotation, invoice or job card this expense belongs to (or General overhead)."); return; }
    setAllocMsg("");
    addTransaction({ ...form, amount: amt, alloc: allocComplete(form.alloc) ? form.alloc : null });
    setForm({ alloc: null, date: form.date, type: form.type, method: form.method, category: form.type === "income" ? CATEGORIES_INCOME[0] : CATEGORIES_EXPENSE[0], description: "", amount: "" });
  }

  const categoryOptions = form.type === "income" ? catsIncome : catsExpense;

  const shown = useMemo(() => {
    let list = transactions;
    if (filterType === "unallocated") list = list.filter(t => t.type === "expense" && !t.alloc_type);
    else if (filterType !== "all") list = list.filter(t => t.type === filterType);
    if (month) list = list.filter(t => String(t.date).startsWith(month));
    if (q.trim()) { const w = q.trim().toLowerCase(); list = list.filter(t => `${t.description || ""} ${t.category || ""} ${t.alloc_label || ""} ${t.amount}`.toLowerCase().includes(w)); }
    return [...list].sort((a, b) => sortDesc ? new Date(b.date) - new Date(a.date) : new Date(a.date) - new Date(b.date));
  }, [transactions, filterType, sortDesc, q, month]);
  const months = useMemo(() => [...new Set(transactions.map(t => String(t.date).slice(0, 7)))].sort().reverse(), [transactions]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const pageRows = shown.slice(page * PAGE, page * PAGE + PAGE);
  useEffect(() => { setPage(0); }, [filterType, q, month, sortDesc]);
  const selected = transactions.filter(t => sel.has(t.id));
  const selTypes = [...new Set(selected.map(t => t.type))];
  const bulkCats = selTypes.length === 1 ? (selTypes[0] === "income" ? catsIncome : catsExpense) : [...new Set([...catsIncome, ...catsExpense])];
  const toggle = id => setSel(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <BankBalanceCard transactions={transactions} openingBalance={openingBalance} openingDate={openingDate} onSave={onUpdateSettings} canEdit />
      <Card>
        <SectionTitle>Add a transaction</SectionTitle>
        <form onSubmit={submit} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
          <div style={{ width: 140 }}>
            <Label>Date</Label>
            <input className="ledger-input" type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} style={inputStyle} required />
          </div>
          <div style={{ width: 130 }}>
            <Label>Type</Label>
            <select value={form.type} onChange={e => {
              const type = e.target.value;
              setForm({ ...form, type, alloc: null, category: type === "income" ? catsIncome[0] : catsExpense[0] });
            }} style={inputStyle}>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
          </div>
          <div style={{ width: 130 }}>
            <Label>Method</Label>
            <select value={form.method} onChange={e => setForm({ ...form, method: e.target.value })} style={inputStyle}>
              <option value="bank">Bank</option>
              <option value="cash">Cash</option>
            </select>
          </div>
          <div style={{ width: 170 }}>
            <Label>Category</Label>
            <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} style={inputStyle}>
              {categoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div style={{ flex: "1 1 200px", minWidth: 160 }}>
            <Label>Description</Label>
            <input className="ledger-input" type="text" placeholder="Optional note" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} style={inputStyle} />
          </div>
          <div style={{ width: 130 }}>
            <Label>Amount</Label>
            <input className="ledger-input" type="number" min="0" step="0.01" placeholder="0.00" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} style={inputStyle} required />
          </div>
          <div style={{ flex: "1 1 320px" }}>
            <Label>{form.type === "expense" ? "Allocate to (required)" : "Linked to (optional)"}</Label>
            <AllocPicker value={form.alloc} onChange={a => setForm({ ...form, alloc: a })} ctx={{ projects, quotes, invoices }} allowNone={form.type === "income"} />
          </div>
          <Button type="submit">Add entry</Button>
        </form>
        {allocMsg && <div style={{ color: COLORS.rust, fontSize: 13, marginTop: 8 }}>{allocMsg}</div>}
      </Card>

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <SectionTitle sub="Columns: date, type, category, description, amount">Import from CSV</SectionTitle>
          <div>
            <input type="file" accept=".csv" ref={fileInputRef} onChange={handleCSVFile} style={{ display: "none" }} />
            <Button variant="secondary" onClick={() => fileInputRef.current && fileInputRef.current.click()}>Choose CSV file</Button>
          </div>
        </div>
        {importError && <div style={{ color: COLORS.rust, fontSize: 13, marginTop: 8 }}>{importError}</div>}
        {importPreview && (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 13, color: COLORS.textMute, marginBottom: 8 }}>{importPreview.length} row(s) in the file ({importPreview.filter(r => r.dup).length} already in the app and will be skipped). Income {fmtMoney(importPreview.filter(r => !r.dup && r.type === "income").reduce((s, r) => s + r.amount, 0))} · Expenses {fmtMoney(importPreview.filter(r => !r.dup && r.type === "expense").reduce((s, r) => s + r.amount, 0))}:</div>
            <div style={{ maxHeight: 220, overflowY: "auto", border: `1px solid ${COLORS.line}`, borderRadius: 6 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <tbody>
                  {importPreview.slice(0, 50).map((r, idx) => (
                    <tr key={idx} className="ledger-row-line">
                      <td style={{ padding: "6px 8px" }} className="ledger-mono">{r.date}</td>
                      <td style={{ padding: "6px 8px" }}>{r.type}</td>
                      <td style={{ padding: "6px 8px" }}>{r.category}</td>
                      <td style={{ padding: "6px 8px" }}>{r.description}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right" }} className="ledger-mono">{fmtMoney(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <Button onClick={confirmImport}>Import {importPreview.filter(r => !r.dup).length} rows</Button>
              <Button variant="secondary" onClick={() => { setImportPreview(null); setImportError(null); }}>Cancel</Button>
            </div>
          </div>
        )}
      </Card>

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <SectionTitle>All transactions ({shown.length})</SectionTitle>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input className="ledger-input" type="search" placeholder="Search description, category, job…" value={q} onChange={e => setQ(e.target.value)} style={{ ...inputStyle, width: 240 }} />
            <select value={month} onChange={e => setMonth(e.target.value)} style={{ ...inputStyle, width: 130 }}>
              <option value="">All months</option>{months.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <select value={filterType} onChange={e => setFilterType(e.target.value)} style={{ ...inputStyle, width: 140 }}>
              <option value="all">All types</option>
              <option value="income">Income only</option>
              <option value="expense">Expenses only</option>
              <option value="unallocated">Expenses not allocated to a job</option>
            </select>
            <Button variant="secondary" onClick={() => setSortDesc(s => !s)}>{sortDesc ? "Newest first" : "Oldest first"}</Button>
          </div>
        </div>
        {sel.size > 0 && (
          <div data-testid="bulk-bar" style={{ marginTop: 10, padding: 10, border: `1px solid ${COLORS.brass}`, borderRadius: 6, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            <b style={{ color: COLORS.textMain }}>{sel.size} selected</b>
            <div><Label>Set category</Label>
              <div style={{ display: "flex", gap: 6 }}><select data-testid="bulk-cat" className="ledger-input" style={{ ...inputStyle, width: 190 }} value={bulkCat} onChange={e => setBulkCat(e.target.value)}><option value="">Choose…</option>{bulkCats.map(c => <option key={c}>{c}</option>)}</select>
                <Button onClick={async () => { if (!bulkCat) return; await bulkSetCategory(selected, bulkCat); setSel(new Set()); setBulkCat(""); }}>Apply category</Button></div></div>
            <div><Label>Allocate to</Label>
              <div style={{ display: "flex", gap: 6 }}><AllocPicker value={bulkAlloc} onChange={setBulkAlloc} ctx={{ projects, quotes, invoices }} width={140} />
                <Button onClick={async () => { if (!allocComplete(bulkAlloc)) return; await bulkSetAllocation(selected, bulkAlloc); setSel(new Set()); setBulkAlloc(null); }}>Apply allocation</Button></div></div>
            <Button variant="secondary" onClick={() => setSel(new Set())}>Clear selection</Button>
          </div>)}
        {shown.length > 0 && sel.size < shown.length && <div style={{ marginTop: 8 }}><Button variant="secondary" onClick={() => setSel(new Set(shown.map(t => t.id)))}>Select all {shown.length} shown</Button></div>}
        {shown.length === 0 ? (
          <div style={{ color: COLORS.textMute, fontSize: 13, marginTop: 10 }}>No transactions to show.</div>
        ) : (
          <div style={{ overflowX: "auto", marginTop: 10 }}>
            <table className="ledger-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr className="ledger-row-line">
                  <th style={{ width: 28 }}><input type="checkbox" aria-label="Select this page" checked={pageRows.length > 0 && pageRows.every(t => sel.has(t.id))} onChange={e => setSel(prev => { const n = new Set(prev); pageRows.forEach(t => e.target.checked ? n.add(t.id) : n.delete(t.id)); return n; })} /></th>
                  {["Date", "Category", "Method", "Description", "Allocated to", "Amount", ""].map(h => (
                    <th key={h} style={{ textAlign: h === "Amount" ? "right" : "left", padding: "6px", color: COLORS.textMute, fontWeight: 600, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.4 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pageRows.map(t => (
                  <tr key={t.id} className="ledger-row-line">
                    <td style={{ padding: "8px 6px" }}><input type="checkbox" aria-label="Select row" checked={sel.has(t.id)} onChange={() => toggle(t.id)} /></td>
                    <td style={{ padding: "8px 6px", whiteSpace: "nowrap" }} className="ledger-mono">{t.date}</td>
                    <td style={{ padding: "8px 6px" }}>{t.category}</td>
                    <td style={{ padding: "8px 6px", textTransform: "capitalize", color: COLORS.textMute }}>{t.method}</td>
                    <td style={{ padding: "8px 6px", color: COLORS.textMute }}>{t.description}</td>
                    <td style={{ padding: "8px 6px", minWidth: 190 }}>
                      {editAlloc && editAlloc.id === t.id ? (
                        <div>
                          <AllocPicker value={editAlloc.alloc} onChange={a => setEditAlloc({ id: t.id, alloc: a })} ctx={{ projects, quotes, invoices }} allowNone={t.type === "income"} width={140} />
                          <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                            <Button onClick={async () => { if (!allocComplete(editAlloc.alloc)) return; await allocateTransaction(t, editAlloc.alloc); setEditAlloc(null); }}>Save</Button>
                            <Button variant="secondary" onClick={() => setEditAlloc(null)}>Cancel</Button>
                          </div>
                        </div>
                      ) : (
                        <button type="button" onClick={() => setEditAlloc({ id: t.id, alloc: t.alloc_type ? { type: t.alloc_type, id: t.alloc_id, label: t.alloc_label } : null })} style={{ border: "none", background: "none", cursor: "pointer", padding: 0, textAlign: "left", font: "inherit" }} title="Click to change"><AllocBadge tx={t} /></button>
                      )}
                    </td>
                    <td style={{ padding: "8px 6px", textAlign: "right", fontWeight: 600, color: t.type === "income" ? COLORS.green : COLORS.rust }} className="ledger-mono">
                      {t.type === "income" ? "+" : "-"}{fmtMoney(t.amount)}
                    </td>
                    <td style={{ padding: "8px 6px", textAlign: "right" }}>
                      <button onClick={() => deleteTransaction(t.id)} style={{ background: "none", border: "none", color: COLORS.textMute, cursor: "pointer", fontSize: 12 }}>Remove</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pages > 1 && <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, color: COLORS.textMain }}>
              <Button variant="secondary" onClick={() => setPage(p => Math.max(0, p - 1))}>Previous</Button>
              <span>Page {page + 1} of {pages}</span>
              <Button variant="secondary" onClick={() => setPage(p => Math.min(pages - 1, p + 1))}>Next</Button></div>}
          </div>
        )}
      </Card>
    </div>
  );
}


// ---------- Invoices Tab ----------
function InvoicesTab({ canImport, onImported, projects, onSend, invoices, addInvoice, updateInvoice, updateInvoiceStatus, updatePaidDate, deleteInvoice, onPrint, clients, addClient }) {
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState({ client: "", project: "", issueDate: todayISO(), dueDate: todayISO(), status: "unpaid" });
  const [items, setItems] = useState([{ id: uid(), description: "", quantity: 1, unitPrice: "" }]);
    const [editingId, setEditingId] = useState(null);
    const [showNewClient, setShowNewClient] = useState(false);
    const [newClient, setNewClient] = useState({ name: "", reg: "", vat: "", address: "", contact: "", phone: "", email: "" });

  function startEdit(inv) {
    setEditingId(inv.id);
    setForm({ client: inv.client, projectId: inv.projectId || null, project: inv.project || "", issueDate: inv.issueDate, dueDate: inv.dueDate, status: inv.status, layout: inv.layout || "detailed" });
    setItems(inv.items && inv.items.length > 0 ? inv.items : [{ id: uid(), description: "", quantity: 1, unitPrice: "" }]);
    const known = clients.find(c => c.name === inv.client);
    if (known) {
      setShowNewClient(false);
    } else {
      setShowNewClient(true);
      const ci = inv.clientInfo || { name: inv.client };
      setNewClient({ name: ci.name || inv.client || "", reg: ci.reg || "", vat: ci.vat || "", address: ci.address || "", contact: ci.contact || "", phone: ci.phone || "", email: ci.email || "" });
    }
  }
  function startCopy(inv) {
    startEdit(inv);
    setEditingId(null);
    setForm(f => ({ ...f, issueDate: todayISO(), dueDate: todayISO(), status: "unpaid" }));
    setItems((inv.items && inv.items.length > 0 ? inv.items : [{ description: "Services rendered", quantity: 1, unitPrice: inv.amount }]).map(it => ({ ...it, id: uid() })));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
   function cancelEdit() {
    setEditingId(null);
    setForm({ client: "", project: "", issueDate: todayISO(), dueDate: todayISO(), status: "unpaid" });
    setItems([{ id: uid(), description: "", quantity: 1, unitPrice: "" }]);
    setShowNewClient(false);
    setNewClient({ name: "", reg: "", vat: "", address: "", contact: "", phone: "", email: "" });
  }
  function submit(e) {
    e.preventDefault();
    const amt = computeItemsTotal(items);
    let clientInfo;
    if (showNewClient) {
      if (!newClient.name.trim() || amt <= 0) return;
      clientInfo = { name: newClient.name.trim(), reg: newClient.reg.trim(), vat: newClient.vat.trim(), address: newClient.address.trim(), contact: newClient.contact.trim(), phone: newClient.phone.trim(), email: newClient.email.trim() };
      addClient(clientInfo);
    } else {
      if (!form.client || amt <= 0) return;
      clientInfo = clients.find(c => c.name === form.client) || { name: form.client };
    }
    const record = { ...form, client: clientInfo.name, clientInfo, items, amount: amt };
    if (editingId) {
      updateInvoice(editingId, record);
      setEditingId(null);
    } else {
      addInvoice(record);
    }
    setForm({ client: "", project: "", issueDate: todayISO(), dueDate: todayISO(), status: "unpaid" });
    setItems([{ id: uid(), description: "", quantity: 1, unitPrice: "" }]);
    setShowNewClient(false);
    setNewClient({ name: "", reg: "", vat: "", address: "", contact: "", phone: "", email: "" });
  }
  const now = new Date();
  const [flt, setFlt] = useState(EMPTY_FILTER);
  const sorted = applyFilter([...invoices].sort((a, b) => new Date(b.issueDate) - new Date(a.issueDate)), flt, "issueDate", "client", ["client", "project", "reference"]);
  const totalOutstanding = invoices.filter(i => i.status !== "paid").reduce((s, i) => s + Number(i.amount), 0);
  const totalPaid = invoices.filter(i => i.status === "paid").reduce((s, i) => s + Number(i.amount), 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {canImport && <ShopImportCard invoices={invoices} clients={clients} canEdit={canImport} onDone={onImported} />}
      <Card>
        <SectionTitle>{editingId ? "Edit invoice" : "New invoice"}</SectionTitle>
                <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
             <div style={{ flex: showNewClient ? "1 1 100%" : "1 1 180px", minWidth: 150 }}>
              <Label>Client</Label>
              {showNewClient ? (
                <div style={{ border: `1px solid ${COLORS.line}`, borderRadius: 6, padding: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: COLORS.textMute, textTransform: "uppercase" }}>New client</span>
                    {clients.length > 0 && <button type="button" onClick={() => { setShowNewClient(false); setForm({ ...form, client: "" }); }} style={{ background: "none", border: "none", color: COLORS.textMute, cursor: "pointer", fontSize: 11 }}>Choose existing</button>}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <input className="ledger-input" type="text" value={newClient.name} onChange={e => setNewClient({ ...newClient, name: e.target.value })} style={inputStyle} placeholder="Client name" required autoFocus />
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <input className="ledger-input" type="text" value={newClient.reg} onChange={e => setNewClient({ ...newClient, reg: e.target.value })} style={{ ...inputStyle, flex: "1 1 140px" }} placeholder="Reg no." />
                      <input className="ledger-input" type="text" value={newClient.vat} onChange={e => setNewClient({ ...newClient, vat: e.target.value })} style={{ ...inputStyle, flex: "1 1 140px" }} placeholder="VAT no." />
                    </div>
                    <input className="ledger-input" type="text" value={newClient.address} onChange={e => setNewClient({ ...newClient, address: e.target.value })} style={inputStyle} placeholder="Address" />
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <input className="ledger-input" type="text" value={newClient.contact} onChange={e => setNewClient({ ...newClient, contact: e.target.value })} style={{ ...inputStyle, flex: "1 1 140px" }} placeholder="Contact person" />
                      <input className="ledger-input" type="text" value={newClient.phone} onChange={e => setNewClient({ ...newClient, phone: e.target.value })} style={{ ...inputStyle, flex: "1 1 140px" }} placeholder="Phone/Cell" />
                    </div>
                    <input className="ledger-input" type="email" value={newClient.email} onChange={e => setNewClient({ ...newClient, email: e.target.value })} style={inputStyle} placeholder="Email" />
                  </div>
                </div>
              ) : (
                <select className="ledger-input" value={form.client} onChange={e => {
                  if (e.target.value === "__new__") { setShowNewClient(true); setForm({ ...form, client: "" }); setNewClient({ name: "", reg: "", vat: "", address: "", contact: "", phone: "", email: "" }); }
                  else { setForm({ ...form, client: e.target.value }); }
                }} style={inputStyle} required>
                  <option value="" disabled>Select client</option>
                  <option value="__new__">+ New client</option>
                  {clients.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              )}
            </div>
            <div style={{ flex: "1 1 180px", minWidth: 150 }}>
              <Label>Project / Reference</Label>
              <input className="ledger-input" type="text" value={form.project} onChange={e => setForm({ ...form, project: e.target.value })} style={inputStyle} />
              <select value={form.projectId || ""} onChange={e => { const p = (projects || []).find(x => x.id === e.target.value); setForm({ ...form, projectId: e.target.value || null, project: p && !form.project ? p.name : form.project }); }} style={{ ...inputStyle, marginTop: 6 }} title="Link to a project so costs and profit are tracked"><option value="">Project (optional – links costs &amp; profit)</option>{(projects || []).map(p => <option key={p.id} value={p.id}>{p.code ? p.code + " – " : ""}{p.name}</option>)}</select>
            </div>
            <div style={{ width: 150 }}>
              <Label>Issue date</Label>
              <input className="ledger-input" type="date" value={form.issueDate} onChange={e => setForm({ ...form, issueDate: e.target.value })} style={inputStyle} required />
            </div>
            <div style={{ width: 150 }}>
              <Label>Due date</Label>
              <input className="ledger-input" type="date" value={form.dueDate} onChange={e => setForm({ ...form, dueDate: e.target.value })} style={inputStyle} required />
            </div>
          </div>
          <LineItemsEditor items={items} setItems={setItems} layout={form.layout} setLayout={v => setForm({ ...form, layout: v })} />
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <Button type="submit">{editingId ? "Update invoice" : "Add invoice"}</Button>
            {editingId && <button type="button" onClick={cancelEdit} style={{ background: "none", border: "none", color: COLORS.textMute, cursor: "pointer", fontSize: 12 }}>Cancel edit</button>}
          </div>
        </form>
      </Card>

      <Card>
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
          <StatBlock label="Outstanding" value={fmtMoney(totalOutstanding)} color={COLORS.brass} />
          <StatBlock label="Paid to date" value={fmtMoney(totalPaid)} color={COLORS.green} />
        </div>
      </Card>

      <Card>
        <SectionTitle>All invoices ({invoices.length})</SectionTitle>
        <FilterBar f={flt} setF={setFlt} names={invoices.map(i => i.client)} total={invoices.length} shown={sorted.length} textPlaceholder="Search client, project or number…" extra={sorted.length > 0 && <span style={{ fontSize: 12, color: COLORS.textMute }}>Total shown: <b>{fmtMoney(sorted.reduce((s, i) => s + (Number(i.amount) || 0), 0))}</b></span>} />
        {sorted.length === 0 ? (
          <div style={{ color: COLORS.textMute, fontSize: 13 }}>{invoices.length ? "No invoices match this search." : "No invoices yet."}</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="ledger-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr className="ledger-row-line">
                  {["No.", "Client", "Project", "Issued", "Due", "Amount", "Status", ""].map(h => (
                    <th key={h} style={{ textAlign: h === "Amount" ? "right" : "left", padding: "6px", color: COLORS.textMute, fontWeight: 600, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.4 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map(i => {
                  const isOverdue = i.status !== "paid" && new Date(i.dueDate) < now;
                  return (
                    <React.Fragment key={i.id}>
                    <tr className="ledger-row-line" onClick={() => setOpenId(openId === i.id ? null : i.id)} style={{ cursor: "pointer" }} title="Click to see the items and prices">
                      <td style={{ padding: "8px 6px", whiteSpace: "nowrap" }} className="ledger-mono">{openId === i.id ? "▾" : "▸"} {i.reference || "—"}</td>
                      <td style={{ padding: "8px 6px" }}>{i.client}</td>
                      <td style={{ padding: "8px 6px" }}>{i.project || "—"}</td>
                      <td style={{ padding: "8px 6px" }} className="ledger-mono">{i.issueDate}</td>
                      <td style={{ padding: "8px 6px" }} className="ledger-mono">{i.dueDate}</td>
                      <td style={{ padding: "8px 6px", textAlign: "right", fontWeight: 600 }} className="ledger-mono">{fmtMoney(i.amount)}</td>
                      <td onClick={e => e.stopPropagation()} style={{ padding: "8px 6px" }}>
                        <span style={{
                          fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 10, textTransform: "uppercase", letterSpacing: 0.3,
                          background: i.status === "paid" ? COLORS.greenSoft : isOverdue ? COLORS.rustSoft : COLORS.warnSoft,
                          color: i.status === "paid" ? COLORS.green : isOverdue ? COLORS.rust : COLORS.warn,
                        }}>
                          {i.status === "paid" ? "Paid" : isOverdue ? "Overdue" : "Unpaid"}
                        </span>
                        {i.status === "paid" && (
                          <input
                            type="date"
                            value={i.paidDate || ""}
                            onChange={e => updatePaidDate(i.id, e.target.value)}
                            className="ledger-input"
                            style={{ ...inputStyle, marginTop: 4, padding: "2px 6px", fontSize: 11, width: 130 }}
                          />
                        )}
                      </td>
                      <td onClick={e => e.stopPropagation()} style={{ padding: "8px 6px", textAlign: "right", whiteSpace: "nowrap" }}>
                        <button onClick={() => onPrint({ type: "invoice", payload: { invoice: i } })} style={{ background: "none", border: "none", color: COLORS.brass, cursor: "pointer", fontSize: 12, marginRight: 10 }}>Print</button>
                        <button onClick={() => onSend({ kind: "invoice", ref: i.reference, clientName: i.client, clientEmail: i.clientInfo && i.clientInfo.email, project: i.project, printTarget: { type: "invoice", payload: { invoice: i } }, filename: `Invoice ${i.reference || ""}` })} style={{ background: "none", border: "none", color: COLORS.brass, cursor: "pointer", fontSize: 12, marginRight: 10 }}>Send</button>
                        <button onClick={() => startEdit(i)} style={{ background: "none", border: "none", color: COLORS.brass, cursor: "pointer", fontSize: 12, marginRight: 10 }}>Edit</button>
                        <button onClick={() => startCopy(i)} style={{ background: "none", border: "none", color: COLORS.brass, cursor: "pointer", fontSize: 12, marginRight: 10 }}>Copy</button>
                        {i.status !== "paid" && (
                        <button onClick={() => updateInvoiceStatus(i.id, "paid")} style={{ background: "none", border: "none", color: COLORS.green, cursor: "pointer", fontSize: 12, marginRight: 10 }}>Mark paid</button>
                        )}
                        <button onClick={() => deleteInvoice(i.id)} style={{ background: "none", border: "none", color: COLORS.textMute, cursor: "pointer", fontSize: 12 }}>Remove</button>
                      </td>
                    </tr>
                    {openId === i.id && <DocDetails doc={i} kind="invoice" colSpan={8} />}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
// ---------- Statements Tab ----------
function StatementsTab({ onSend, clients, invoices, onPrint }) {
  const [clientName, setClientName] = useState("");
  const [mode, setMode] = useState("monthly");
  const years = useMemo(() => {
    const s = new Set(invoices.map(i => new Date(i.issueDate).getFullYear()));
    s.add(new Date().getFullYear());
    return [...s].sort((a, b) => b - a);
  }, [invoices]);
  const [year, setYear] = useState(years[0]);
  const [month, setMonth] = useState(new Date().getMonth());

  useEffect(() => { if (!years.includes(year)) setYear(years[0]); }, [years]);
  useEffect(() => { if (!clientName && clients.length > 0) setClientName(clients[0].name); }, [clients]);

  const clientInvoices = invoices.filter(i => i.client === clientName);

  const periodStart = mode === "monthly" ? new Date(year, month, 1) : new Date(year, 0, 1);
  const periodEnd = mode === "monthly" ? new Date(year, month + 1, 0, 23, 59, 59) : new Date(year, 11, 31, 23, 59, 59);

  const events = [];
  clientInvoices.forEach(i => {
    events.push({ date: i.issueDate, label: `Invoice ${i.reference || ""}`.trim(), amount: Number(i.amount) });
    if (i.status === "paid" && i.paidDate) {
      events.push({ date: i.paidDate, label: `Payment received — ${i.reference || i.client}`, amount: -Number(i.amount) });
    }
  });
  events.sort((a, b) => new Date(a.date) - new Date(b.date));

  const opening = events.filter(e => new Date(e.date) < periodStart).reduce((s, e) => s + e.amount, 0);
  const periodEvents = events.filter(e => new Date(e.date) >= periodStart && new Date(e.date) <= periodEnd);
  let running = opening;
  const rows = periodEvents.map(e => { running += e.amount; return { ...e, balance: running }; });
  const closing = running;

  const outstanding = clientInvoices.filter(i => i.status !== "paid").reduce((s, i) => s + Number(i.amount), 0);
  const overdueTotal = clientInvoices.filter(i => i.status !== "paid" && new Date(i.dueDate) < new Date()).reduce((s, i) => s + Number(i.amount), 0);
  const paidTotal = clientInvoices.filter(i => i.status === "paid").reduce((s, i) => s + Number(i.amount), 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Card>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
          <div style={{ minWidth: 200 }}>
            <Label>Client</Label>
            <select value={clientName} onChange={e => setClientName(e.target.value)} style={inputStyle}>
              {clients.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <Label>Report</Label>
            <select value={mode} onChange={e => setMode(e.target.value)} style={{ ...inputStyle, width: 150 }}>
              <option value="monthly">Monthly</option>
              <option value="annual">Annual</option>
            </select>
          </div>
          <div>
            <Label>Year</Label>
            <select value={year} onChange={e => setYear(Number(e.target.value))} style={{ ...inputStyle, width: 110 }}>
              {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          {mode === "monthly" && (
            <div>
              <Label>Month</Label>
              <select value={month} onChange={e => setMonth(Number(e.target.value))} style={{ ...inputStyle, width: 130 }}>
                {MONTH_NAMES.map((m, idx) => <option key={m} value={idx}>{m}</option>)}
              </select>
            </div>
          )}
          <Button variant="secondary" onClick={() => onSend({ kind: "statement", ref: "", clientName: clientName, project: "", printTarget: { type: "clientStatement", payload: { client: clientName, mode, year, month, rows, opening, closing } }, filename: `Statement ${clientName}` })}>Send</Button>
          <Button
            variant="secondary"
            onClick={() => onPrint({ type: "clientStatement", payload: { client: clientName, mode, year, month, rows, opening, closing } })}
          >
            Print / Save as PDF
          </Button>
        </div>
      </Card>

      <Card>
        <SectionTitle>{clientName || "No clients yet"}</SectionTitle>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
          <StatBlock label="Paid to date" value={fmtMoney(paidTotal)} color={COLORS.green} />
          <StatBlock label="Outstanding" value={fmtMoney(outstanding)} color={COLORS.brass} />
          <StatBlock label="Overdue" value={fmtMoney(overdueTotal)} color={COLORS.rust} />
        </div>
      </Card>

      <Card>
        <SectionTitle sub={mode === "monthly" ? `${MONTH_NAMES[month]} ${year}` : `${year}`}>Statement</SectionTitle>
        <div style={{ fontSize: 13, marginBottom: 10 }}>
          <span style={{ color: COLORS.textMute }}>Opening balance: </span>
          <span className="ledger-mono" style={{ fontWeight: 600 }}>{fmtMoney(opening)}</span>
        </div>
        {rows.length === 0 ? (
          <div style={{ color: COLORS.textMute, fontSize: 13 }}>No activity in this period.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr className="ledger-row-line">
                <th style={{ textAlign: "left", padding: "6px", color: COLORS.textMute, fontSize: 12 }}>Date</th>
                <th style={{ textAlign: "left", padding: "6px", color: COLORS.textMute, fontSize: 12 }}>Description</th>
                <th style={{ textAlign: "right", padding: "6px", color: COLORS.textMute, fontSize: 12 }}>Amount</th>
                <th style={{ textAlign: "right", padding: "6px", color: COLORS.textMute, fontSize: 12 }}>Balance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={idx} className="ledger-row-line">
                  <td style={{ padding: "6px" }} className="ledger-mono">{r.date}</td>
                  <td style={{ padding: "6px" }}>{r.label}</td>
                  <td style={{ padding: "6px", textAlign: "right", color: r.amount >= 0 ? COLORS.rust : COLORS.green }} className="ledger-mono">
                    {r.amount >= 0 ? "+" : "-"}{fmtMoney(Math.abs(r.amount))}
                  </td>
                  <td style={{ padding: "6px", textAlign: "right", fontWeight: 600 }} className="ledger-mono">{fmtMoney(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div style={{ fontSize: 13, marginTop: 10, textAlign: "right" }}>
          <span style={{ color: COLORS.textMute }}>Closing balance: </span>
          <span className="ledger-mono" style={{ fontWeight: 700 }}>{fmtMoney(closing)}</span>
        </div>
      </Card>
    </div>
  );
}
// ---------- Clients Tab ----------
function ClientsTab({ clients, addClient, updateClient, deleteClient }) {
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ name: "", reg: "", vat: "", address: "", contact: "", phone: "", email: "" });
  const [showNew, setShowNew] = useState(false);

  function startEdit(c) {
    setEditingId(c.id);
    setForm({ name: c.name || "", reg: c.reg || "", vat: c.vat || "", address: c.address || "", contact: c.contact || "", phone: c.phone || "", email: c.email || "" });
    setShowNew(false);
  }
  function cancelEdit() {
    setEditingId(null);
    setShowNew(false);
    setForm({ name: "", reg: "", vat: "", address: "", contact: "", phone: "", email: "" });
  }
  function submit(e) {
    e.preventDefault();
    if (!form.name.trim()) return;
    if (editingId) {
      updateClient(editingId, form);
    } else {
      addClient(form);
    }
    cancelEdit();
  }
  function handleDelete(c) {
    if (window.confirm(`Remove client "${c.name}"? This does not delete their invoices or quotes.`)) {
      deleteClient(c.id);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: showNew || editingId ? 14 : 0 }}>
          <SectionTitle>{editingId ? "Edit client" : "Clients"}</SectionTitle>
          {!showNew && !editingId && <Button onClick={() => setShowNew(true)}>+ New client</Button>}
        </div>
        {(showNew || editingId) && (
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <input className="ledger-input" type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} style={inputStyle} placeholder="Client name" required autoFocus />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input className="ledger-input" type="text" value={form.reg} onChange={e => setForm({ ...form, reg: e.target.value })} style={{ ...inputStyle, flex: "1 1 140px" }} placeholder="Reg no." />
              <input className="ledger-input" type="text" value={form.vat} onChange={e => setForm({ ...form, vat: e.target.value })} style={{ ...inputStyle, flex: "1 1 140px" }} placeholder="VAT no." />
            </div>
            <input className="ledger-input" type="text" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} style={inputStyle} placeholder="Address" />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input className="ledger-input" type="text" value={form.contact} onChange={e => setForm({ ...form, contact: e.target.value })} style={{ ...inputStyle, flex: "1 1 140px" }} placeholder="Contact person" />
              <input className="ledger-input" type="text" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} style={{ ...inputStyle, flex: "1 1 140px" }} placeholder="Phone/Cell" />
            </div>
            <input className="ledger-input" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} style={inputStyle} placeholder="Email" />
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <Button type="submit">{editingId ? "Save changes" : "Add client"}</Button>
              <button type="button" onClick={cancelEdit} style={{ background: "none", border: "none", color: COLORS.textMute, cursor: "pointer", fontSize: 12 }}>Cancel</button>
            </div>
          </form>
        )}
      </Card>

      <Card>
        <SectionTitle>All clients ({clients.length})</SectionTitle>
        {clients.length === 0 ? (
          <div style={{ color: COLORS.textMute, fontSize: 13 }}>No clients yet.</div>
        ) : (
          <table className="ledger-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr className="ledger-row-line">
                {["Name", "Contact", "Phone", "Email", ""].map(h => (
                  <th key={h} style={{ textAlign: "left", padding: "6px", color: COLORS.textMute, fontWeight: 600, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.4 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {clients.map(c => (
                <tr key={c.id} className="ledger-row-line">
                  <td style={{ padding: "8px 6px", fontWeight: 600 }}>{c.name}</td>
                  <td style={{ padding: "8px 6px", color: COLORS.textMute }}>{c.contact || "—"}</td>
                  <td style={{ padding: "8px 6px", color: COLORS.textMute }}>{c.phone || "—"}</td>
                  <td style={{ padding: "8px 6px", color: COLORS.textMute }}>{c.email || "—"}</td>
                  <td style={{ padding: "8px 6px", textAlign: "right", whiteSpace: "nowrap" }}>
                    <button onClick={() => startEdit(c)} style={{ background: "none", border: "none", color: COLORS.brass, cursor: "pointer", fontSize: 12, marginRight: 10 }}>Edit</button>
                    <button onClick={() => handleDelete(c)} style={{ background: "none", border: "none", color: COLORS.textMute, cursor: "pointer", fontSize: 12 }}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
// ---------- Quotes Tab ----------
// Terms & conditions options on a quotation: attach or not, and the payment milestones (deposit, draws ...)
function TermsEditor({ terms, setTerms, total }) {
  const B = useBranding();
  const off = B.terms_enabled === false;
  const t = terms || { include: true, plan: clonePlan() };
  const plan = t.plan || clonePlan();
  const set = patch => setTerms({ ...t, plan, ...patch });
  const upd = (id, patch) => set({ plan: plan.map(p => p.id === id ? { ...p, ...patch } : p) });
  const sum = plan.reduce((a, p) => a + (Number(String(p.pct).replace(",", ".")) || 0), 0);
  const cell = { ...inputStyle, padding: "6px 8px", fontSize: 13 };
  return (
    <div style={{ border: `1px solid ${COLORS.line}`, borderRadius: 8, padding: 12 }}>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 600 }}>
        <input data-testid="terms-include" type="checkbox" disabled={off} checked={!off && t.include !== false} onChange={e => set({ include: e.target.checked })} />
        Attach the Terms &amp; Conditions as the last pages of this quotation
      </label>
      {off && <div style={{ fontSize: 11, color: COLORS.textMute, marginTop: 4 }}>Terms &amp; Conditions are switched off for the whole company (Branding tab).</div>}
      {!off && t.include !== false && (
        <div style={{ marginTop: 10 }}>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginBottom: 10 }}>
            <input data-testid="terms-witness" type="checkbox" checked={!!t.witness} onChange={e => set({ witness: e.target.checked })} />
            Add witness lines to the signature block (optional)
          </label>
          <Label>Payment milestones (clause "Payment Terms") – add as many draws as the job needs</Label>
          {plan.map((p, i) => (
            <div key={p.id} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
              <input data-testid={`ms-label-${i}`} style={{ ...cell, flex: "1 1 160px" }} value={p.label} onChange={e => upd(p.id, { label: e.target.value })} placeholder="Milestone name" />
              <input data-testid={`ms-pct-${i}`} style={{ ...cell, width: 70, textAlign: "right" }} inputMode="decimal" value={p.pct} onChange={e => upd(p.id, { pct: e.target.value })} placeholder="%" /><span style={{ fontSize: 12 }}>%</span>
              <span style={{ fontSize: 11, color: COLORS.textMute, width: 90 }} className="ledger-mono">{total > 0 ? fmtMoney(total * (Number(String(p.pct).replace(",", ".")) || 0) / 100) : ""}</span>
              <input style={{ ...cell, flex: "3 1 260px" }} value={p.text} onChange={e => upd(p.id, { text: e.target.value })} title="Wording used in the clause. {pct} is replaced by the percentage." />
              <button type="button" onClick={() => set({ plan: plan.filter(x => x.id !== p.id) })} style={{ background: "none", border: "none", color: COLORS.rust, cursor: "pointer", fontSize: 12 }}>Remove</button>
            </div>
          ))}
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <button type="button" data-testid="add-draw" onClick={() => set({ plan: [...plan.slice(0, -1 || undefined), { id: uid(), label: "Progress Payment " + (plan.length - 1), pct: "", text: NEW_DRAW_TEXT }, ...plan.slice(-1)] })} style={{ background: "none", border: `1px solid ${COLORS.line}`, borderRadius: 999, padding: "4px 12px", cursor: "pointer", fontSize: 12, color: COLORS.textMain }}>+ Add a draw</button>
            <span style={{ fontSize: 12, fontWeight: 600, color: Math.abs(sum - 100) < 0.001 ? COLORS.green : COLORS.rust }}>Total {String(Math.round(sum * 100) / 100).replace(".", ",")}%{Math.abs(sum - 100) < 0.001 ? "" : " – should be 100%"}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function QuotesTab({ projects, onSend, quotes, addQuote, updateQuote, updateQuoteStatus, deleteQuote, convertQuoteToInvoice, copyQuoteToInvoice, onPrint, clients, addClient }) {
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState({ client: "", project: "", issueDate: todayISO(), validUntil: todayISO(), status: "draft" });
  const [items, setItems] = useState([{ id: uid(), description: "", quantity: 1, unitPrice: "" }]);
  const [terms, setTerms] = useState({ include: true, plan: clonePlan() });
    const [editingId, setEditingId] = useState(null);
    const [showNewClient, setShowNewClient] = useState(false);
    const [newClient, setNewClient] = useState({ name: "", reg: "", vat: "", address: "", contact: "", phone: "", email: "" });

  function startEdit(q) {
    setEditingId(q.id);
    setForm({ client: q.client, projectId: q.projectId || null, project: q.project || "", issueDate: q.issueDate, validUntil: q.validUntil, status: q.status, layout: q.layout || "detailed" });
    setItems(q.items && q.items.length > 0 ? q.items : [{ id: uid(), description: "", quantity: 1, unitPrice: "" }]);
    setTerms(q.terms ? { include: q.terms.include !== false, witness: !!q.terms.witness, plan: (q.terms.plan || clonePlan()).map(p => ({ ...p, id: p.id || uid() })) } : { include: true, plan: clonePlan() });
    const known = clients.find(c => c.name === q.client);
    if (known) {
      setShowNewClient(false);
    } else {
      setShowNewClient(true);
      const ci = q.clientInfo || { name: q.client };
      setNewClient({ name: ci.name || q.client || "", reg: ci.reg || "", vat: ci.vat || "", address: ci.address || "", contact: ci.contact || "", phone: ci.phone || "", email: ci.email || "" });
    }
  }
  function startCopy(q) {
    startEdit(q);
    setEditingId(null);
    const v = new Date(); v.setDate(v.getDate() + 30);
    setForm(f => ({ ...f, issueDate: todayISO(), validUntil: v.toISOString().slice(0, 10), status: "draft" }));
    setItems((q.items && q.items.length > 0 ? q.items : [{ description: "Services quoted", quantity: 1, unitPrice: q.amount }]).map(it => ({ ...it, id: uid() })));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function cancelEdit() {
    setEditingId(null);
    setForm({ client: "", project: "", issueDate: todayISO(), validUntil: todayISO(), status: "draft" });
    setItems([{ id: uid(), description: "", quantity: 1, unitPrice: "" }]);
    setTerms({ include: true, plan: clonePlan() });
    setShowNewClient(false);
    setNewClient({ name: "", reg: "", vat: "", address: "", contact: "", phone: "", email: "" });
  }

  function submit(e) {
    e.preventDefault();
    const amt = computeItemsTotal(items);
    let clientInfo;
    if (showNewClient) {
      if (!newClient.name.trim() || amt <= 0) return;
      clientInfo = { name: newClient.name.trim(), reg: newClient.reg.trim(), vat: newClient.vat.trim(), address: newClient.address.trim(), contact: newClient.contact.trim(), phone: newClient.phone.trim(), email: newClient.email.trim() };
      addClient(clientInfo);
    } else {
      if (!form.client || amt <= 0) return;
      clientInfo = clients.find(c => c.name === form.client) || { name: form.client };
    }
    const record = { ...form, client: clientInfo.name, clientInfo, items, amount: amt, terms };
    if (editingId) {
      updateQuote(editingId, record);
      setEditingId(null);
    } else {
      addQuote(record);
    }
    setForm({ client: "", project: "", issueDate: todayISO(), validUntil: todayISO(), status: "draft" });
    setItems([{ id: uid(), description: "", quantity: 1, unitPrice: "" }]);
    setTerms({ include: true, plan: clonePlan() });
    setShowNewClient(false);
    setNewClient({ name: "", reg: "", vat: "", address: "", contact: "", phone: "", email: "" });
  }
  const [flt, setFlt] = useState(EMPTY_FILTER);
  const sorted = applyFilter([...quotes].sort((a, b) => new Date(b.issueDate) - new Date(a.issueDate)), flt, "issueDate", "client", ["client", "project", "reference"]);
  const totalOpen = quotes.filter(q => q.status !== "converted" && q.status !== "declined").reduce((s, q) => s + Number(q.amount), 0);
  const totalConverted = quotes.filter(q => q.status === "converted").reduce((s, q) => s + Number(q.amount), 0);

  const statusColors = {
    draft: { bg: COLORS.warnSoft, fg: COLORS.warn },
    sent: { bg: COLORS.warnSoft, fg: COLORS.warn },
    accepted: { bg: COLORS.greenSoft, fg: COLORS.green },
    declined: { bg: COLORS.rustSoft, fg: COLORS.rust },
    converted: { bg: COLORS.greenSoft, fg: COLORS.green },
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Card>
        <SectionTitle>{editingId ? "Edit quote" : "New quote"}</SectionTitle>
                <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
             <div style={{ flex: showNewClient ? "1 1 100%" : "1 1 180px", minWidth: 150 }}>
              <Label>Client</Label>
              {showNewClient ? (
                <div style={{ border: `1px solid ${COLORS.line}`, borderRadius: 6, padding: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: COLORS.textMute, textTransform: "uppercase" }}>New client</span>
                    {clients.length > 0 && <button type="button" onClick={() => { setShowNewClient(false); setForm({ ...form, client: "" }); }} style={{ background: "none", border: "none", color: COLORS.textMute, cursor: "pointer", fontSize: 11 }}>Choose existing</button>}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <input className="ledger-input" type="text" value={newClient.name} onChange={e => setNewClient({ ...newClient, name: e.target.value })} style={inputStyle} placeholder="Client name" required autoFocus />
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <input className="ledger-input" type="text" value={newClient.reg} onChange={e => setNewClient({ ...newClient, reg: e.target.value })} style={{ ...inputStyle, flex: "1 1 140px" }} placeholder="Reg no." />
                      <input className="ledger-input" type="text" value={newClient.vat} onChange={e => setNewClient({ ...newClient, vat: e.target.value })} style={{ ...inputStyle, flex: "1 1 140px" }} placeholder="VAT no." />
                    </div>
                    <input className="ledger-input" type="text" value={newClient.address} onChange={e => setNewClient({ ...newClient, address: e.target.value })} style={inputStyle} placeholder="Address" />
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <input className="ledger-input" type="text" value={newClient.contact} onChange={e => setNewClient({ ...newClient, contact: e.target.value })} style={{ ...inputStyle, flex: "1 1 140px" }} placeholder="Contact person" />
                      <input className="ledger-input" type="text" value={newClient.phone} onChange={e => setNewClient({ ...newClient, phone: e.target.value })} style={{ ...inputStyle, flex: "1 1 140px" }} placeholder="Phone/Cell" />
                    </div>
                    <input className="ledger-input" type="email" value={newClient.email} onChange={e => setNewClient({ ...newClient, email: e.target.value })} style={inputStyle} placeholder="Email" />
                  </div>
                </div>
              ) : (
                <select className="ledger-input" value={form.client} onChange={e => {
                  if (e.target.value === "__new__") { setShowNewClient(true); setForm({ ...form, client: "" }); setNewClient({ name: "", reg: "", vat: "", address: "", contact: "", phone: "", email: "" }); }
                  else { setForm({ ...form, client: e.target.value }); }
                }} style={inputStyle} required>
                  <option value="" disabled>Select client</option>
                  <option value="__new__">+ New client</option>
                  {clients.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              )}
            </div>
            <div style={{ flex: "1 1 180px", minWidth: 150 }}>
              <Label>Project / Reference</Label>
              <input className="ledger-input" type="text" value={form.project} onChange={e => setForm({ ...form, project: e.target.value })} style={inputStyle} />
              <select value={form.projectId || ""} onChange={e => { const p = (projects || []).find(x => x.id === e.target.value); setForm({ ...form, projectId: e.target.value || null, project: p && !form.project ? p.name : form.project }); }} style={{ ...inputStyle, marginTop: 6 }} title="Link to a project so costs and profit are tracked"><option value="">Project (optional – links costs &amp; profit)</option>{(projects || []).map(p => <option key={p.id} value={p.id}>{p.code ? p.code + " – " : ""}{p.name}</option>)}</select>
            </div>
            <div style={{ width: 150 }}>
              <Label>Issue date</Label>
              <input className="ledger-input" type="date" value={form.issueDate} onChange={e => setForm({ ...form, issueDate: e.target.value })} style={inputStyle} required />
            </div>
            <div style={{ width: 150 }}>
              <Label>Valid until</Label>
              <input className="ledger-input" type="date" value={form.validUntil} onChange={e => setForm({ ...form, validUntil: e.target.value })} style={inputStyle} required />
            </div>
          </div>
          <LineItemsEditor items={items} setItems={setItems} layout={form.layout} setLayout={v => setForm({ ...form, layout: v })} />
          <TermsEditor terms={terms} setTerms={setTerms} total={computeItemsTotal(items)} />
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <Button type="submit">{editingId ? "Update quote" : "Add quote"}</Button>
            {editingId && <button type="button" onClick={cancelEdit} style={{ background: "none", border: "none", color: COLORS.textMute, cursor: "pointer", fontSize: 12 }}>Cancel edit</button>}
          </div>
        </form>
      </Card>

      <Card>
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
          <StatBlock label="Open quotes" value={fmtMoney(totalOpen)} color={COLORS.brass} />
          <StatBlock label="Converted to invoices" value={fmtMoney(totalConverted)} color={COLORS.green} />
        </div>
      </Card>

      <Card>
        <SectionTitle>All quotes ({quotes.length})</SectionTitle>
        <FilterBar f={flt} setF={setFlt} names={quotes.map(q => q.client)} total={quotes.length} shown={sorted.length} textPlaceholder="Search client, project or number…" extra={sorted.length > 0 && <span style={{ fontSize: 12, color: COLORS.textMute }}>Total shown: <b>{fmtMoney(sorted.reduce((s, q) => s + (Number(q.amount) || 0), 0))}</b></span>} />
        {sorted.length === 0 ? (
          <div style={{ color: COLORS.textMute, fontSize: 13 }}>{quotes.length ? "No quotes match this search." : "No quotes yet."}</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="ledger-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr className="ledger-row-line">
                  {["No.", "Client", "Project", "Issued", "Valid until", "Amount", "Status", ""].map(h => (
                    <th key={h} style={{ textAlign: h === "Amount" ? "right" : "left", padding: "6px", color: COLORS.textMute, fontWeight: 600, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.4 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map(q => {
                  const sc = statusColors[q.status] || statusColors.draft;
                  return (
                    <React.Fragment key={q.id}>
                    <tr className="ledger-row-line" onClick={() => setOpenId(openId === q.id ? null : q.id)} style={{ cursor: "pointer" }} title="Click to see the items and prices">
                      <td style={{ padding: "8px 6px", whiteSpace: "nowrap" }} className="ledger-mono">{openId === q.id ? "▾" : "▸"} {q.reference || "—"}</td>
                      <td style={{ padding: "8px 6px" }}>{q.client}</td>
                      <td style={{ padding: "8px 6px" }}>{q.project || "—"}</td>
                      <td style={{ padding: "8px 6px" }} className="ledger-mono">{q.issueDate}</td>
                      <td style={{ padding: "8px 6px" }} className="ledger-mono">{q.validUntil}</td>
                      <td style={{ padding: "8px 6px", textAlign: "right", fontWeight: 600 }} className="ledger-mono">{fmtMoney(q.amount)}</td>
                      <td onClick={e => e.stopPropagation()} style={{ padding: "8px 6px" }}>
                        <select
                          value={q.status}
                          onChange={e => updateQuoteStatus(q.id, e.target.value)}
                          disabled={q.status === "converted"}
                          style={{
                            fontSize: 11, fontWeight: 700, padding: "3px 6px", borderRadius: 10, textTransform: "uppercase",
                            background: sc.bg, color: sc.fg, border: "none",
                          }}
                        >
                          <option value="draft">Draft</option>
                          <option value="sent">Sent</option>
                          <option value="accepted">Accepted</option>
                          <option value="declined">Declined</option>
                          {q.status === "converted" && <option value="converted">Converted</option>}
                        </select>
                      </td>
                      <td onClick={e => e.stopPropagation()} style={{ padding: "8px 6px", textAlign: "right", whiteSpace: "nowrap" }}>
                        <button onClick={() => onPrint({ type: "quote", payload: { quote: q } })} style={{ background: "none", border: "none", color: COLORS.brass, cursor: "pointer", fontSize: 12, marginRight: 10 }}>Print</button>
                        <button onClick={() => onSend({ kind: "quotation", ref: q.reference, clientName: q.client, clientEmail: q.clientInfo && q.clientInfo.email, project: q.project, printTarget: { type: "quote", payload: { quote: q } }, filename: `Quotation ${q.reference || ""}` })} style={{ background: "none", border: "none", color: COLORS.brass, cursor: "pointer", fontSize: 12, marginRight: 10 }}>Send</button>
                        <button onClick={() => startEdit(q)} style={{ background: "none", border: "none", color: COLORS.brass, cursor: "pointer", fontSize: 12, marginRight: 10 }}>Edit</button>
                        <button onClick={() => startCopy(q)} style={{ background: "none", border: "none", color: COLORS.brass, cursor: "pointer", fontSize: 12, marginRight: 10 }}>Copy</button>
                        <button onClick={() => copyQuoteToInvoice(q)} style={{ background: "none", border: "none", color: COLORS.brass, cursor: "pointer", fontSize: 12, marginRight: 10 }}>Copy to invoice</button>
                        {q.status === "accepted" && (
                          <button onClick={() => convertQuoteToInvoice(q)} style={{ background: "none", border: "none", color: COLORS.green, cursor: "pointer", fontSize: 12, marginRight: 10, fontWeight: 600 }}>Convert to Invoice</button>
                        )}
                        <button onClick={() => deleteQuote(q.id)} style={{ background: "none", border: "none", color: COLORS.textMute, cursor: "pointer", fontSize: 12 }}>Remove</button>
                      </td>
                    </tr>
                    {openId === q.id && <DocDetails doc={q} kind="quote" colSpan={8} />}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
// ---------- Reports Tab ----------
const FISCAL_MONTH_ORDER = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1]; // Mar..Feb
function isInFiscalYear(dateStr, year) {
  const d = new Date(dateStr);
  const m = d.getMonth();
  return (m >= 2 && d.getFullYear() === year) || (m < 2 && d.getFullYear() === year + 1);
}

function ReportsTab({ transactions, invoices, onPrint }) {
  const years = useMemo(() => {
    const s = new Set(transactions.map(t => {
      const d = new Date(t.date);
      return d.getMonth() >= 2 ? d.getFullYear() : d.getFullYear() - 1;
    }));
    const now = new Date();
    s.add(now.getMonth() >= 2 ? now.getFullYear() : now.getFullYear() - 1);
    return [...s].sort((a, b) => b - a);
  }, [transactions]);

  const [mode, setMode] = useState("monthly");
  const [year, setYear] = useState(years[0]);
  const [month, setMonth] = useState(new Date().getMonth());

  useEffect(() => { if (!years.includes(year)) setYear(years[0]); }, [years]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Card>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
          <div>
            <Label>Report</Label>
            <select value={mode} onChange={e => setMode(e.target.value)} style={{ ...inputStyle, width: 150 }}>
              <option value="monthly">Monthly</option>
              <option value="annual">Annual</option>
            </select>
          </div>
          <div>
            <Label>Year</Label>
            <select value={year} onChange={e => setYear(Number(e.target.value))} style={{ ...inputStyle, width: 110 }}>
              {years.map(y => <option key={y} value={y}>{y}/{y + 1}</option>)}
            </select>
          </div>
          {mode === "monthly" && (
            <div>
              <Label>Month</Label>
              <select value={month} onChange={e => setMonth(Number(e.target.value))} style={{ ...inputStyle, width: 130 }}>
                {MONTH_NAMES.map((m, idx) => <option key={m} value={idx}>{m}</option>)}
              </select>
            </div>
          )}
          <Button
            variant="secondary"
            onClick={() => {
              if (mode === "monthly") {
                const monthTx = transactions.filter(t => {
                  const d = new Date(t.date);
                  return d.getFullYear() === year && d.getMonth() === month;
                });
                onPrint({ type: "monthlyReport", payload: { year, month, transactions: monthTx } });
              } else {
                const yearTx = transactions.filter(t => isInFiscalYear(t.date, year));
                const monthlyData = FISCAL_MONTH_ORDER.map(idx => {
                  const tx = yearTx.filter(t => new Date(t.date).getMonth() === idx);
                  const inc = tx.filter(t => t.type === "income").reduce((s, t) => s + Number(t.amount), 0);
                  const exp = tx.filter(t => t.type === "expense").reduce((s, t) => s + Number(t.amount), 0);
                  return { name: MONTH_NAMES[idx], Income: inc, Expenses: exp, Net: inc - exp };
                });
                onPrint({ type: "annualReport", payload: { year, transactions: yearTx, monthlyData } });
              }
            }}
          >
            Print / Save as PDF
          </Button>
        </div>
      </Card>

      {mode === "monthly"
        ? <MonthlyReport transactions={transactions} invoices={invoices} year={year} month={month} />
        : <AnnualReport transactions={transactions} invoices={invoices} year={year} />}
    </div>
  );
}

function categoryBreakdown(list, type) {
  const map = {};
  list.filter(t => t.type === type).forEach(t => {
    map[t.category] = (map[t.category] || 0) + Number(t.amount);
  });
  return Object.entries(map).sort((a, b) => b[1] - a[1]);
}

function CategoryBars({ data, color, total }) {
  if (data.length === 0) return <div style={{ color: COLORS.textMute, fontSize: 13 }}>None recorded.</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {data.map(([cat, amt]) => (
        <div key={cat}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3 }}>
            <span>{cat}</span>
            <span className="ledger-mono" style={{ fontWeight: 600 }}>{fmtMoney(amt)}</span>
          </div>
          <div style={{ background: COLORS.paperDark, borderRadius: 3, height: 7, overflow: "hidden" }}>
            <div style={{ width: `${total ? (amt / total) * 100 : 0}%`, background: color, height: "100%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function MonthlyReport({ transactions, invoices, year, month }) {
  const monthTx = transactions.filter(t => {
    const d = new Date(t.date);
    return d.getFullYear() === year && d.getMonth() === month;
  });
  const income = monthTx.filter(t => t.type === "income").reduce((s, t) => s + Number(t.amount), 0);
  const expense = monthTx.filter(t => t.type === "expense").reduce((s, t) => s + Number(t.amount), 0);
  const net = income - expense;

  const cashNet = monthTx.filter(t => t.method === "cash").reduce((s, t) => s + (t.type === "income" ? Number(t.amount) : -Number(t.amount)), 0);
  const bankNet = monthTx.filter(t => t.method === "bank").reduce((s, t) => s + (t.type === "income" ? Number(t.amount) : -Number(t.amount)), 0);

  const invIssued = invoices.filter(i => {
    const d = new Date(i.issueDate);
    return d.getFullYear() === year && d.getMonth() === month;
  });

  return (
    <>
      <Card>
        <SectionTitle sub={`${MONTH_NAMES[month]} ${year}`}>Profit & loss</SectionTitle>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
          <StatBlock label="Income" value={fmtMoney(income)} color={COLORS.green} />
          <StatBlock label="Expenses" value={fmtMoney(expense)} color={COLORS.rust} />
          <StatBlock label="Net profit" value={fmtMoney(net)} color={net >= 0 ? COLORS.green : COLORS.rust} />
        </div>
      </Card>

      <Card>
        <SectionTitle sub={`${MONTH_NAMES[month]} ${year}`}>Cash & bank movement</SectionTitle>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
          <StatBlock label="Cash" value={fmtMoney(cashNet)} color={cashNet >= 0 ? COLORS.green : COLORS.rust} />
          <StatBlock label="Bank" value={fmtMoney(bankNet)} color={bankNet >= 0 ? COLORS.green : COLORS.rust} />
        </div>
      </Card>

      <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
        <Card style={{ flex: "1 1 300px" }}>
          <SectionTitle>Income by category</SectionTitle>
          <CategoryBars data={categoryBreakdown(monthTx, "income")} color={COLORS.green} total={income} />
        </Card>
        <Card style={{ flex: "1 1 300px" }}>
          <SectionTitle>Expenses by category</SectionTitle>
          <CategoryBars data={categoryBreakdown(monthTx, "expense")} color={COLORS.rust} total={expense} />
        </Card>
      </div>

      <Card>
        <SectionTitle sub="Invoices issued this month">Accounts receivable</SectionTitle>
        {invIssued.length === 0 ? (
          <div style={{ color: COLORS.textMute, fontSize: 13 }}>No invoices issued in {MONTH_NAMES[month]}.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <tbody>
              {invIssued.map(i => (
                <tr key={i.id} className="ledger-row-line">
                  <td style={{ padding: "6px" }}>{i.client}</td>
                  <td style={{ padding: "6px" }} className="ledger-mono">{i.dueDate}</td>
                  <td style={{ padding: "6px", textTransform: "capitalize" }}>{i.status}</td>
                  <td style={{ padding: "6px", textAlign: "right", fontWeight: 600 }} className="ledger-mono">{fmtMoney(i.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

function AnnualReport({ transactions, invoices, year }) {
  const yearTx = transactions.filter(t => isInFiscalYear(t.date, year));
  const income = yearTx.filter(t => t.type === "income").reduce((s, t) => s + Number(t.amount), 0);
  const expense = yearTx.filter(t => t.type === "expense").reduce((s, t) => s + Number(t.amount), 0);
  const net = income - expense;

  const monthlyData = FISCAL_MONTH_ORDER.map(idx => {
    const tx = yearTx.filter(t => new Date(t.date).getMonth() === idx);
    const inc = tx.filter(t => t.type === "income").reduce((s, t) => s + Number(t.amount), 0);
    const exp = tx.filter(t => t.type === "expense").reduce((s, t) => s + Number(t.amount), 0);
    return { name: MONTH_NAMES[idx], Income: inc, Expenses: exp, Net: inc - exp };
  });

  const yearInvoices = invoices.filter(i => isInFiscalYear(i.issueDate, year));
  const outstanding = yearInvoices.filter(i => i.status !== "paid").reduce((s, i) => s + Number(i.amount), 0);
  const collected = yearInvoices.filter(i => i.status === "paid").reduce((s, i) => s + Number(i.amount), 0);

  return (
    <>
      <Card>
        <SectionTitle sub={`Mar ${year} – Feb ${year + 1}`}>Annual profit & loss</SectionTitle>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
          <StatBlock label="Total income" value={fmtMoney(income)} color={COLORS.green} />
          <StatBlock label="Total expenses" value={fmtMoney(expense)} color={COLORS.rust} />
          <StatBlock label="Net profit" value={fmtMoney(net)} color={net >= 0 ? COLORS.green : COLORS.rust} />
        </div>
      </Card>

      <Card>
        <SectionTitle sub="Net movement for the year">Cash & bank</SectionTitle>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
          <StatBlock label="Cash" value={fmtMoney(yearTx.filter(t => t.method === "cash").reduce((s, t) => s + (t.type === "income" ? Number(t.amount) : -Number(t.amount)), 0))} />
          <StatBlock label="Bank" value={fmtMoney(yearTx.filter(t => t.method !== "cash").reduce((s, t) => s + (t.type === "income" ? Number(t.amount) : -Number(t.amount)), 0))} />
        </div>
      </Card>

      <Card>
        <SectionTitle>Monthly trend</SectionTitle>
        <div style={{ width: "100%", height: 260 }}>
          <ResponsiveContainer>
            <BarChart data={monthlyData} margin={{ left: -10 }}>
              <CartesianGrid stroke={COLORS.line} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: COLORS.textMute }} axisLine={{ stroke: COLORS.line }} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: COLORS.textMute }} axisLine={false} tickLine={false} tickFormatter={v => `R${v}`} />
              <Tooltip formatter={v => fmtMoney(v)} contentStyle={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, borderRadius: 6, border: `1px solid ${COLORS.line}` }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Income" fill={COLORS.green} radius={[3, 3, 0, 0]} />
              <Bar dataKey="Expenses" fill={COLORS.rust} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
        <Card style={{ flex: "1 1 300px" }}>
          <SectionTitle>Income by category</SectionTitle>
          <CategoryBars data={categoryBreakdown(yearTx, "income")} color={COLORS.green} total={income} />
        </Card>
        <Card style={{ flex: "1 1 300px" }}>
          <SectionTitle>Expenses by category</SectionTitle>
          <CategoryBars data={categoryBreakdown(yearTx, "expense")} color={COLORS.rust} total={expense} />
        </Card>
      </div>

      <Card>
        <SectionTitle sub={`Invoices issued Mar ${year} – Feb ${year + 1}`}>Accounts receivable</SectionTitle>
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
          <StatBlock label="Collected" value={fmtMoney(collected)} color={COLORS.green} />
          <StatBlock label="Outstanding" value={fmtMoney(outstanding)} color={COLORS.brass} />
        </div>
      </Card>
    </>
  );
}
