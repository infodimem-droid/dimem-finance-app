// Standard Terms & Conditions: default text, payment plan and the little parser used to lay them out.
// The text is edited on the Branding tab. Mark-up (one line each):
//   # Title                      the document title
//   ## Heading                   a numbered clause heading (numbers are automatic: 1, 2, 3 ...)
//   * Sub-clause text            a numbered sub-clause (1.1, 1.2 ... automatic)
//   - bullet text                a bullet under the clause above
//   plain text                   a normal paragraph
//   **bold**                     bold words
//   {{quote_ref}} {{client}} {{project}} {{date}}      filled in from the quotation
//   {{payment_terms}}            the payment milestones typed on the quotation (deposit, draws ...)
//   {{pay_first}} {{pay_last}}   the clause numbers of the first and last payment milestone
//   {{signature}}                the signature block

export const DEFAULT_PLAN = [
  { id: "p1", label: "Deposit", pct: 50, text: "A deposit of {pct}% of the total contract price shall be payable immediately upon signature of this agreement, prior to the ordering of materials or commencement of any fabrication works." },
  { id: "p2", label: "Delivery of Materials", pct: 25, text: "A progress payment of {pct}% of the total contract price shall become due and payable immediately upon the physical delivery of materials, goods, or fabricated components to the Client\u2019s site, workshop, or designated delivery location." },
  { id: "p3", label: "Practical Completion", pct: 15, text: "A progress payment of {pct}% of the total contract price shall become due and payable immediately upon Practical Completion of the Works, defined as the point at which the Works are substantially completed and functional for their intended purpose, notwithstanding minor snag list items or aesthetic adjustments." },
  { id: "p4", label: "Final Balance and Handover", pct: 10, text: "The remaining balance of {pct}% shall become due and payable immediately upon final handover of the Works by DiMEM to the Client." },
];
export const NEW_DRAW_TEXT = "A progress payment of {pct}% of the total contract price shall become due and payable upon ____________.";
export const clonePlan = () => DEFAULT_PLAN.map(p => ({ ...p }));

export const DEFAULT_TERMS_TEXT = `# STANDARD TERMS AND CONDITIONS OF SALE AND SERVICES
These Standard Terms and Conditions of Sale and Services (“Terms and Conditions”) apply to and form an integral part of every quotation, proposal, order, or instruction issued by DiMEM (Pty) Ltd (“DiMEM”), unless expressly agreed otherwise in writing by DiMEM.
## Definitions and Interpretation
* “Client” means the person, company, close corporation, trust, or other legal entity accepting a quotation issued by DiMEM or requesting goods and/or services from DiMEM.
* “DiMEM” means DiMEM (Pty) Ltd, including its directors, employees, agents, and subcontractors.
* “Quotation” means the written quotation issued by DiMEM, including any annexures, specifications, drawings, or schedules referenced therein.
* “Works” means the goods, services, fabrication, installation, or related activities to be provided by DiMEM as described in the quotation.
## Scope of Work
* The scope of work shall be strictly limited to the works described in the accepted quotation bearing reference number: **Quotation Reference No.: {{quote_ref}}**
* The scope of work shall be executed strictly in accordance with:
- the accepted quotation;
- any approved drawings; and
- any approved technical specifications.
* No work, service, or supply not expressly included in the quotation shall be deemed included unless agreed to in writing by DiMEM.
## Quotations and Acceptance
* All quotations issued by DiMEM shall remain valid for thirty (30) calendar days from the date of issue, unless stated otherwise in writing.
* DiMEM shall not be obliged to commence any work unless and until:
- the quotation and these Terms and Conditions have been signed, dated, and returned by the Client; and
- any required deposit has been received and cleared in DiMEM’s bank account.
* Any variation, deviation, or additional work requested by the Client shall:
- be quoted separately; and
- require written approval by the Client prior to execution.
## Pricing and VAT
* DiMEM (Pty) Ltd is not registered for Value-Added Tax (VAT) in terms of the Value-Added Tax Act, 89 of 1991.
* All prices quoted are exclusive of VAT, and no VAT shall be charged unless and until VAT registration becomes legally applicable.
## Payment Terms and Certification
Unless otherwise agreed in writing, payments shall be made strictly in accordance with the following milestone structure:
{{payment_terms}}
* **Independence of Payment Obligations (No "Pay-When-Paid")**
- Direct Privity of Contract: The Client’s obligation to make timeous payments to DiMEM strictly under clauses {{pay_first}} through {{pay_last}} is absolute, independent, and unconditional.
- Non-Dependence on Third Parties: Under no circumstances shall DiMEM’s payment terms or entitlement to payment be contingent upon, linked to, or delayed by any payment schedules, approvals, disputes, or funds received (or not received) by the Client from its own customer, employer, principal contractor, or ultimate end-user.
- Irrelevance of End-User Acceptance: Payment directly to DiMEM shall remain fully due and enforceable regardless of whether the Client’s customer is the final user or owner of the supplied goods and services rendered.
* **Progress Invoices and Certification** For extended or phased deliverables, DiMEM reserves the right to issue interim progress claims. All progress invoices issued by DiMEM are payable within ten (10) business days from the date of invoice issuance.
* **Job Cards, Delivery Notes, and Sign-Off** The Client shall ensure that all job cards, delivery notes, completion certificates, and progress claim documentation are signed timeously by an authorized representative of the Client upon delivery, handover, or progress measurement.
* **Deemed Approval** Failure or refusal by the Client or its authorized representative to sign delivery or completion documentation within three (3) working days of presentation shall not invalidate or delay the payment due date. DiMEM reserves the right to rely on site records, delivery receipts, photographic evidence, or written communication as conclusive proof of delivery, completion, or progress for invoicing purposes.
* **Retention** No retention amount shall be withheld by the Client unless expressly stipulated and agreed to in writing by DiMEM prior to contract signature.
* **Default and Late Payment Interest** Amounts overdue shall automatically accrue interest at the maximum rate permitted by the South African National Credit Act / applicable statutory legislation, calculated daily and compounded monthly from the due date until full payment is settled.
## Ownership and Risk
* Ownership of all goods, materials, and fabricated items supplied by DiMEM shall remain vested in DiMEM until full and final payment has been received.
* Risk shall pass to the Client upon delivery to site or handover, whichever occurs first.
## Suspension and Withholding of Work
* DiMEM reserves the right, without prejudice to any other rights, to:
- suspend ongoing work;
- withhold delivery, installation, or handover; and/or
- suspend completed works,
if the Client’s account is in arrears or not compliant with the agreed payment terms.
## Health, Safety, and Compliance
* DiMEM operates in high-risk industrial and mechanical environments and adheres to applicable health and safety legislation and regulations.
* Unless expressly stated otherwise in writing, the quotation does not include the preparation, submission, or implementation of a site-specific safety file.
* Where a safety file is required by the Client, principal contractor, or site regulations, such safety file shall be provided at the Client’s additional cost, subject to site-specific requirements.
* The minimum charge for a safety file shall be R 3,000.00 (Three Thousand Rand), which amount may increase depending on the complexity, regulatory requirements, and specific site rules.
* The Client warrants that the site shall be safe, accessible, and compliant with all statutory requirements prior to commencement of the works.
## Warranties and Guarantees
* DiMEM provides a workmanship guarantee on services performed, subject to proper use and maintenance.
* Material warranties shall be limited strictly to the manufacturer’s warranty terms.
* The guarantee shall not cover defects or damage arising from:
- misuse or abuse;
- unauthorised modifications;
- accidents or negligence; or
- natural disasters or force majeure events.
## Limitation of Liability
* DiMEM shall not be liable for any indirect, consequential, or economic loss, including but not limited to loss of profit, loss of income, or business interruption.
* DiMEM’s total liability, whether arising in contract, delict, or otherwise, shall in all circumstances be limited to the total value of the accepted quotation.
## Force Majeure
* DiMEM shall not be liable for any delay or failure to perform arising from events beyond its reasonable control, including but not limited to:
- natural disasters;
- labour unrest;
- shortages of materials or labour;
- power failures;
- acts or omissions of authorities; or
- any other event outside DiMEM’s reasonable control.
## Governing Law and Jurisdiction
* These Terms and Conditions shall be governed by and interpreted in accordance with the laws of the Republic of South Africa.
* The courts of the Republic of South Africa shall have exclusive jurisdiction.
## Acceptance and Deemed Acceptance
* By signing below, the Client confirms that they have read, understood, and accepted these Standard Terms and Conditions of Sale and Services together with the quotation.
* Without limiting the generality of the above, the Client expressly agrees that any payment made, whether in part or in full, including a deposit, progress payment, or final payment, shall constitute deemed acceptance of:
- the quotation;
- these Standard Terms and Conditions of Sale and Services; and
- all documents, specifications, drawings, or correspondence referenced therein.
* Such payment shall be binding and legally enforceable and shall have the same force and effect as if these Terms and Conditions had been formally signed and returned.
## Signatures
By signing below, the Client agrees to these Standard Terms and Conditions of Sale and Services (“Terms and Conditions”).
{{signature}}`;

const fillVars = (s, v) => String(s || "").replace(/\{\{(quote_ref|client|project|date)\}\}/g, (_, k) => v[k] ?? "");

// Turns the mark-up text into a flat list of blocks the layout code can measure and paginate.
export function buildTermsBlocks(text, vars, plan, total, fmt) {
  const lines = String(text || "").split(/\r?\n/);
  const blocks = []; let h = 0, s = 0, payFirst = "", payLast = "";
  const pl = (plan || []).filter(p => p && (p.label || p.text));
  for (const raw of lines) {
    const line = raw.trimEnd(); if (!line.trim()) continue;
    if (line.startsWith("# ")) blocks.push({ kind: "title", text: fillVars(line.slice(2), vars) });
    else if (line.startsWith("## ")) { h++; s = 0; blocks.push({ kind: "heading", num: `${h}.`, text: fillVars(line.slice(3), vars) }); }
    else if (line.trim() === "{{signature}}") blocks.push({ kind: "signature" });
    else if (line.trim() === "{{payment_terms}}") {
      pl.forEach((p, i) => {
        s++; const num = `${h}.${s}`; if (i === 0) payFirst = num; payLast = num;
        const t = String(p.text || "").replace(/\{pct\}/g, String(p.pct ?? "").toString().replace(".", ",") || "____");
        const pn = Number(String(p.pct ?? "").replace(",", ".")) || 0;
        const pay = `${String(p.pct ?? "").toString().replace(".", ",") || "____"}%` + (total > 0 && fmt ? `  =  ${fmt(total * pn / 100)}` : "");
        blocks.push({ kind: "item", num, text: `**${p.label || "Payment"}** ${t}`, pay });
      });
    }
    else if (line.startsWith("* ")) { s++; blocks.push({ kind: "item", num: `${h}.${s}`, text: fillVars(line.slice(2), vars) }); }
    else if (line.startsWith("- ")) blocks.push({ kind: "bullet", text: fillVars(line.slice(2), vars) });
    else blocks.push({ kind: "para", text: fillVars(line, vars) });
  }
  blocks.forEach(b => { if (b.text) b.text = b.text.replace(/\{\{pay_first\}\}/g, payFirst || "5.1").replace(/\{\{pay_last\}\}/g, payLast || "5.4"); });
  return blocks;
}
