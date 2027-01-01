THE LEDGER - PHASE 2 UPDATE
===========================
(Install Phase 1 first if you have not. This zip contains the whole project, so it replaces everything.)

WHAT'S NEW
1. New look, inspired by Ledgerly: light header, pill tabs, soft green accents, rounded cards,
   welcome heading and quick-action buttons on the Dashboard. Printed documents keep their layout.
2. BRANDING tab (admin only): upload / replace / REMOVE the logo, the footer photo strip and the QR code;
   edit the note printed on quotes and invoices (or switch it off); edit company details, slogan and
   banking details. Changes apply to every printed quote, invoice, statement and report.
   The first time the app starts, your current logo, photos, QR code, wording and bank details are copied
   into Supabase, so nothing is lost.
3. Quotes and invoices:
   - Quantity accepts 0.5, 0.75, 0,5 (comma or dot) - e.g. a 50% deposit = quantity 0.5.
   - "Copy" on any quote or invoice: loads it into the form as a NEW document (new reference number, today's
     date). Change what you need, then click Add.
   - "Copy to invoice" on any quote: creates a new unpaid invoice from the quote (quote stays unchanged).
4. HR & PAYROLL tab (admin and finance manager only):
   - Employees (monthly / daily / hourly pay, PAYE none / fixed / automatic, UIF).
   - Leave records and yearly totals.
   - Payroll: pick a month, click New payroll, adjust days/hours, overtime, bonus, allowances, other
     deductions; PAYE and UIF are calculated. Print payslips and a payroll summary, export CSV,
     finalise (lock), and record the total net pay in Transactions as a Payroll expense.
   - Payroll settings: UIF %, UIF ceiling, SDL %, PAYE tax table. Defaults are the SARS 2026/27 figures
     (checked on sars.gov.za). Update them each March. Please check your first payroll with your
     accountant.

5. SECTIONED QUOTATIONS / TENDERS (new in this version)
   On the Quotes and Invoices forms you now have three buttons: + Add item, + Add section, + Add note.
   - Section = a title band (e.g. HOT DIPPED GALVANISED STEEL ELEMENTS). Items below it belong to it.
   - Note = description / specification text with no price (e.g. "Refer to drawing no. ...").
   - Items have a Unit (t, kg, m2, No, ...) shown next to the quantity.
   - Move any row up or down with the arrows.
   - The printed document shows a total after each section and a "Summary of sections" before the final
     total. Table headings repeat on every printed page.
   - Choose "Sections only" to print just each section title with its price (item prices hidden).
   - "Create quote" from a Steel Costing estimate now makes a sectioned quote automatically.
   Old quotes and invoices keep working exactly as before.

STEP 1 - RUN THE SQL (once each, in this order, BEFORE deploying the code)
Supabase > SQL Editor > New query > paste and Run:
   a) supabase/phase2.sql
   b) supabase/phase3.sql

STEP 2 - UPDATE THE CODE
1. Unzip over your project folder (keep your .env).
2. PowerShell, inside the project folder, one line at a time:
     npm install
     npm run build
3. If the build passes:
     git add -A
     git commit -m "Phase 2: branding, restyle, copy, fractional qty, HR and payroll"
     git push
4. Vercel > Deployments: wait for "Ready", then refresh the app.

IF THE BRANDING TAB IS EMPTY OR A TAB IS MISSING
- Make sure phase2.sql ran without errors.
- Your own user must have role "admin" in Supabase > Table Editor > profiles.


=========================================================
UPDATE 2c - Estimates as worksheets, Macsteel + fasteners, dark theme
=========================================================
NO new SQL is needed for this update.

1. STEEL ESTIMATES ARE NOW WORKSHEETS ONLY
   - The separate "Quotation" tab inside Steel Costing is gone.
   - In Costing (or in the Estimates list) press "Create quotation".
     A normal quotation is made in the main Quotes tab with the next
     SQ number (same numbering as all your other quotes). Edit/print/
     send/copy-to-invoice it there. Valid-days comes from Defaults.
   - The estimate list shows which quotation was made from it.
   - After revising an estimate you can press Create quotation again
     (it asks first) to make a new quotation.

2. MATERIAL LIST (Macsteel + fasteners)
   - The price list now holds 1839 items: Macsteel lists, special steel
     round bars, and 60 fasteners (priced PER PIECE).
   - It loads automatically the first time you open Steel Costing if
     the list is empty. If you already loaded the old list, go to
     Price list > "Add missing items from Macsteel lists" (your own
     edits and items are kept).
   - IMPORTANT: Macsteel prices in the files are old (2014/2017) and the
     fastener prices are estimates (M22-M30 especially). Please update
     prices in Steel Costing > Price list.

3. DARK THEME
   - Button at the top right: "Dark" / "Bright". Your choice is
     remembered on that computer/browser. Printing is always bright.


=========================================================
UPDATE 2d - Full-width screen, search by client/month, timesheets
=========================================================
RUN supabase/phase4.sql FIRST (Supabase > SQL Editor > New query > paste > Run).
It only adds the timesheets table. Then install the code as usual.

1. The app now uses the full width of the screen.
2. Quotes, Invoices and Steel estimates each have a search bar: type
   a client/project/number, pick one client, and/or pick a month.
   The list also shows the total of what is displayed. Quotes and
   invoices now show their numbers (SQ.../INV...) in the list.
3. Payroll: find a payroll month in the list; inside a payroll,
   find an employee by name.
4. HR & Payroll > Timesheets: choose employee + month, enter hours
   (hourly staff) or days (daily staff, e.g. 1 or 0.5) per day,
   Save, and Print (with signature lines). In the payroll press
   "Fill days/hours from timesheets"; new payrolls use timesheet
   totals automatically.


=========================================================
UPDATE 2e - Stock & Inventory, Assets register
=========================================================
RUN supabase/phase5.sql FIRST (Supabase > SQL Editor > New query > Run).
Then install the code as usual (npm install, npm run build, git push).

STOCK (new tab)
 - + New item (code, name, category, unit, location, minimum level).
 - "Stock in" when material arrives (cost per unit; the average cost
   updates automatically), "Stock out" when material is used (pick the
   project it was used on), "Adjust" for stock-takes.
 - Items at or below the minimum show LOW / OUT. Tick "Low stock only"
   to see an order list. Stock value is shown at the top.
 - Movements tab: full history, search by item/project/reference and
   filter by month. Print the stock list or export CSV.
ASSETS (new tab)
 - Register of machines, tools and vehicles with serial number,
   location, who has it, status (Active / In repair / Retired).
 - Set "service every N days" and the last service date; the next
   service date is worked out. OVERDUE and DUE SOON (30 days) show in
   the list. Press "Serviced today" after a service.
WHO CAN DO WHAT
 - Stock: admin, finance manager and store controller can change;
   project manager and workshop supervisor can view.
 - Assets: admin, finance manager and workshop supervisor can change;
   others who can see it, view only.
 - Users get these roles in Supabase > profiles > role
   (e.g. store_controller, workshop_supervisor).


=========================================================
UPDATE 2f - Job cards, Documents, Alerts, Users & roles, My Work
=========================================================
RUN supabase/phase6.sql FIRST (Supabase > SQL Editor > New query > Run).
Then: npm install, npm run build, git add -A, git commit -m "Phase 2f", git push.

JOB CARDS: a card per workshop job (client, project, assigned person,
 due date, priority, status Open > In progress > Waiting > Done >
 Invoiced, amount quoted, labour cost per hour). Inside a card: log hours,
 issue materials from Stock (deducted from stock and costed to the job),
 see total cost and margin versus the quote, print the job card.
DOCUMENTS: upload drawings, contracts, certificates, photos (max 10 MB each)
 per project/client; search, filter, open and delete.
NEEDS ATTENTION (Dashboard): overdue invoices, quotes expiring, low stock,
 asset services due, late jobs, finished jobs not invoiced. Click to open.
USERS (admin only): change anybody's role. New people: create them in Supabase
 > Authentication > Users, they appear after their first sign-in.
MY WORK (role "employee"): the person sees only their own timesheet (can fill
 in their hours) and their own finalised payslips. Their e-mail on their
 login must match the e-mail on their record in HR > Employees.


=========================================================
UPDATE 2g - Theme, projects from estimates, Job Costing, job cards from invoices, Send
=========================================================
RUN supabase/phase7.sql FIRST (Supabase > SQL Editor > New query > Run).
(Phases 1-6 must already have been run, in order.)
Then: npm install, npm run build, git add -A, git commit -m "Phase 2g", git push, Ctrl+F5.

THEME: new navy-blue dark theme; text contrast raised in dark AND bright themes.
PROJECTS: created only from an estimate (Steel Costing > Create project from estimate).
  Client is chosen from the client list (type to search). The project copies the
  estimate data, links back to it, and shows on the Dashboard "Project board".
  Quotes and invoices can be linked to a project (new "Project" dropdown).
EMPLOYEE CATEGORY: Permanent / Temporary-project-based / Casual (HR > Employees).
JOB CARDS: every invoice (new, copied or converted from a quotation) automatically
  creates a job card linked to that invoice and its quotation. Button "Create job
  cards for invoices without one" fills in older invoices.
JOB COSTING (new tab): record every cost against a Project, Quotation, Invoice or Job
  card (client/project/numbers are filled in automatically). Project profitability shows
  Estimated cost, Actual cost, Quoted, Invoiced, Gross profit, Margin.
EMAIL: "Send" on quotes, invoices, statements, job cards and project reports.
  It makes the PDF, fills in the client's e-mail (from Clients), subject and message from
  editable templates (Email tab), then opens Gmail / your e-mail app. Attach the PDF
  (saved in Downloads) and press Send. The Email tab logs every document prepared.

=====================================================================
PHASE 2h – BANK E-MAIL INBOX (automatic transactions from bank notifications)
=====================================================================
1. Supabase > SQL Editor > New query: paste supabase/phase8.sql > Run (after phase1..7).
2. Deploy the code as usual (npm install, npm run build, git add -A, git commit, git push).
3. In the app open  Bank Inbox > Setup / test:
   - paste one of your bank e-mails into the tester to see what the app understands;
   - copy the Google Apps Script shown there into script.google.com (signed in to the mailbox that receives the bank e-mails),
     the SEARCH line is already set to FNB (inContact@fnb.co.za); press Run once, then add a time trigger (every 5 minutes) for function "run".
4. New bank e-mails appear under "To review". Choose Income/Expense and a category, then Post (or "Post + remember" to create a rule).
5. Category rules: keyword -> category. Tick "post automatically" only for items you trust. You can also add your own categories.
Only finance_manager and admin can see or change the Bank Inbox. Items are never posted twice (each e-mail is stored once).

PHASE 2h (addition) – EXPENSES MUST BE ALLOCATED TO A JOB
- Every expense (Transactions form and Bank Inbox) must be allocated to a Project, Quotation, Invoice, Job card or "General overhead" before it can be saved/posted. Income can optionally be linked the same way.
- An expense allocated to a job is also recorded automatically as a cost line on that job (Job Costing), so profitability uses real bank figures. Deleting the transaction removes that cost line.
- Old/CSV-imported expenses show "Not allocated"; click the entry in the Transactions list to allocate it. Filter: "Expenses not allocated to a job". The Dashboard "Needs attention" panel counts them.
- Payroll postings count as General overhead. Category rules may carry the allocation "General overhead" (e.g. rent), which allows safe auto-posting.
- Same SQL file: supabase/phase8.sql (adds the allocation columns).

PHASE 2h (addition) – IMPORTING THE OLD BANK TRANSACTIONS (Mar–Nov 2026)
1. Transactions tab > Import from CSV > choose DiMEM_Bank_Transactions_Mar-Nov_2026.csv > check the preview > Import. Rows already in the app are skipped; new categories are added to the category lists automatically. Do it once only.
2. Bank balance card (top of Transactions): type the opening balance (closing balance of February) and start date 2026-03-01 > Save. OR, right after the import, type your real bank balance after the last imported transaction (14 Nov) and press "Match it". The Dashboard bank balance uses the same figure.
3. Tidy up: search (e.g. "Sasol"), tick the rows (or "Select all … shown"), then set the category and/or allocate them to a job in one step. Use the month and type filters and the "Expenses not allocated to a job" filter. The list shows 100 rows per page.

PHASE 2h (addition) – QUOTATION FROM AN ESTIMATE
- "Create quotation" now makes one normal line per estimate section: description in sentence case (only text typed in CAPITALS is changed), Qty 1, Unit price = the section total, full-detail layout (Qty / Unit price / Amount columns). Change the quantity or price in the quote as needed.
- New "Fix CAPITALS" button in the quote/invoice item editor converts descriptions typed in capitals (keeps VAT, PVC, UPN, SANS etc.).

PHASE 2h (addition) – QUOTE / INVOICE DETAILS IN THE LIST
- Click any quotation or invoice row (or its number, marked ▸) to open its details under the row: every section, item, quantity, unit price and amount, section totals and the total. Click again to close. The action buttons and the status control do not open it.

PHASE 2h (addition) – PAYROLL, HR AND SARS DOCUMENTS
1. Supabase > SQL Editor > New query: paste supabase/phase9.sql > Run (after phase8.sql).
2. HR & Payroll > Employer: fill in company details (PAYE / SDL / UIF / COIDA numbers, address, director, bank). Used on all SARS documents.
3. HR & Payroll > Employees: complete each record (names, ID, birth date, tax number, address, bank, leave days, retirement/medical, standing monthly items). Rows missing SARS data show a red warning.
4. Payroll: new payroll gets pay date and each employee's standing items. "Items" button = extra earnings, allowances, reimbursements, fringe benefits, deductions. Payslip keeps your header/footer; now shows hours x rate, itemised earnings and deductions, company contributions, year to date and leave balance. Payslips can be e-mailed.
5. Reports & SARS tab: payroll register, salary summary + EFT list, employee cost, overtime, annual summary, leave report, employee master list, EMP201, EMP501 (interim/annual), IRP5 / IT3(a) (one or all), UIF, SDL, PAYE, COIDA/Rand Mutual earnings declaration, employment contract (BCEA s29), certificate of service (s42).
   Open document > Edit > Save (kept under "Saved documents") > Print / Save as PDF > E-mail > Export CSV. "Refresh from payroll" rebuilds from current payroll.
NOTE: submissions to SARS (EMP201, EMP501, IRP5) are still filed on SARS eFiling / e@syFile. ETI and PRN are entered manually. Finalise payrolls before using documents officially. PAYE on bonuses uses simple annualisation.

PHASE 2h (addition) – OVERTIME, DEDUCTIONS, JOB COST SHEETS, PURCHASING, OLD ESTIMATES, BANK MATCHING
SQL (own new Supabase query, after phase9): supabase/phase10.sql
1. OLD ESTIMATIONS: Steel Costing > button "Load old estimations (16)" adds Q2026-001 … Q2026-016 with all materials, galvanising, labour and markups (totals agree with the old PDFs to within a few rand). Click once; the button disappears when they are all there. They are normal editable estimates.
2. TIMESHEET OVERTIME: HR > Timesheets. Enter hours worked. Weekday overtime goes in the "Overtime hours" column (1.5x). Saturday = 1.5x, Sunday = 2x, public holiday = 2x, detected from the date (public holidays list in Payroll settings, 2026/27 loaded). Choose the project per day if you want labour costed to a job. In Payroll use "Fill hours + overtime from timesheets" (also done automatically when a payroll is created). The payslip shows Overtime hours, rate and amount per multiplier.
   Hourly rate for overtime: hourly staff = rate; monthly = salary x 12 / (52 x hours per week); daily = day rate / hours per day (set hours/days per week on the employee).
3. DEDUCTIONS: HR > Deductions: loans, salary advances, equipment, damage recovery, union, other; fixed or % of gross; recurring or one-time; loans stop when recovered. Added automatically to each new payroll, shown on the payslip, history written when the payroll is finalised. Reports & SARS > Deductions report and Loan & advance balances. Medical aid and pension/provident stay on the employee record.
4. JOB COST SHEET: Job Costing > open a project. The sheet fills itself from the project's estimate (material quantities and costs, galvanising, labour hours and rates, transport, consumables, equipment, subcontractors, markup). Edit, add or delete lines. Shows Budget vs Actual vs Committed (open purchase orders) vs Variance per cost type. Tab "Estimated vs actual": per project, quotation, job or client with profit / loss.
5. PURCHASING (new tab): purchase orders per supplier and project, "Fill from project cost sheet", print / e-mail, status Draft > Ordered > Received > Paid. Open POs count as committed cost. Payroll: "Allocate labour to projects" books each employee's timesheet labour (incl. overtime) to the project chosen on the timesheet.
6. BANK: Bank Inbox now shows connection status, last sync, imported / unmatched / warnings, and matches payments to invoices (client + exact amount), purchase orders and payroll net pay. Matched items are posted automatically (switch on the status card) and the invoice / PO is marked paid. Unmatched items wait in "To review". The Dashboard has a Bank connection card.
   IMPORTANT: the bank feed only works after the Phase 2h bank steps above are done (phase8.sql, Google Apps Script in acc.dimem@gmail.com with a 5-minute trigger). Matching runs when someone opens the app (it is not a server job).


PAYROLL PERIOD START DAY (phase 11)
- Run supabase/phase11.sql. Then HR & Payroll > Payroll settings > "Payroll period starts on day" (default 26: 26 Nov - 25 Dec = December payroll; 1 = calendar month). Timesheets, payroll fill, labour allocation, payslip and My Work all follow it.


TERMS AND CONDITIONS (phase 12)
- Run supabase/phase12.sql. Edit the text on the Branding tab; per quotation choose attach / not and edit the deposit and draws.

--- v21 ---
* Payment milestones in the Terms print the percentage and amount in bold, larger type.

--- v20 ---
* New letterhead (banner with stripes, logo, tagline, contact lines) on every printed document. Logo and all texts stay editable on the Branding tab (new fields: "Text under the logo", "Line under the services"). A ready logo image is supplied: dimem_logo.png - upload it on the Branding tab.
* New "Letters" tab: choose the subject type, pick the recipient (client / supplier / employee / other), edit the text, Save & print or e-mail. Texts in [brackets] are fields to fill. The wording is generic - review it before sending.
* Typing fix: the cursor no longer disappears after each letter (Steel Costing section name, material search, and other forms).
* Run supabase/phase12.sql (one query) before using Letters / Terms.

v22 (23 Dec) – PREFAB ESTIMATOR
- New "Prefab" tab (after Steel Costing). Run supabase/phase13.sql ONCE in Supabase (new query) before using it.
- Unit types from your cost estimator (classroom, expandable house, foldable, capsule, upper floor, toilet block, blank), with all sections and your prices.
- Every quantity, unit and price is editable. "Prefab price list" tab edits the standard prices for future sections.
- "+ Add from steel price list" in every section pulls steel from the Steel Costing price list.
- Create quotation -> normal SQ quote in Quotes. Create project -> project linked to the estimate and quote.

v23 (23 Dec)
- Terms & Conditions: witness lines are now optional (tick "Add witness lines" in the quote's Terms box; off by default).
- Terms always fit on at most 3 pages (text shrinks automatically if needed) and always start on a new page after the quotation.

v24 (23 Dec)
- Invoices now print in the same compact layout as quotations (letterhead, client/document details, small item descriptions, footer).
- Terms signature block: the extra "Date" line at the bottom was removed (the "Signed at ... on this ... day of ..." line is the date).

v25 (31 Dec) – PROJECT COSTING
- Steel Costing, Prefab and Job Costing tabs are now ONE tab: "Project Costing", with buttons Steel / Prefab / Construction / Electrical / Mechanical / Actual job costs.
- Construction (brickwork), Electrical and Mechanical are new worksheets (bill by bill, own price list), blank until you load a tender list or type lines.
- Every worksheet has "Import tender list / BOQ" (Excel .xlsx/.xls or CSV). Headings -> sections, rows with a quantity -> items; blank rates stay 0 to be priced.
- Each worksheet sends to Project and Quotation as before.
- Run supabase/phase14.sql once (after phase13.sql). New package: xlsx -> run npm install.

v26 (31 Dec)
- Project Costing: "Received a tender list / BOQ? Import" box now sits at the top of the estimates list of EVERY worksheet (Steel, Prefab, Construction, Electrical, Mechanical). It creates a new estimate from the Excel/CSV file.
- Better BOQ reading: CAPITAL-LETTER headings become sections, preamble notes are ignored, descriptive lines stay with the items they apply to.

v27 (1 Jan 2027) – WORKSHOP CLOCK
- New page /kiosk.html = the clock-in phone (keypad, code, IN/OUT, works offline and syncs later).
- HR > "Workshop clock": punch codes, lunch length (adjustable), punch log (edit/add), phone set-up steps.
- Clock-out posts the hours (minus lunch) into the Timesheets automatically (weekday overtime, Saturday, Sunday, public holidays handled).
- Run supabase/phase15.sql once. Create the kiosk user in Supabase Authentication and give it the role "Kiosk" (Users tab).

v28 (1 Jan) – several clock phones
- Each clock phone can be named (tap the small gear on the phone). The punch log shows which phone was used for IN and OUT. Run supabase/phase16.sql once (after phase15.sql).

phase17.sql (no new app version): allows the role "kiosk" in the profiles table.

v29 (1 Jan) – PHOTO CHECK on the clock phone
- The phone takes a photo at every clock-in/out (front camera). "No photo, no clock-in" can be switched on/off in HR > Workshop clock > Photo check.
- Photos are stored privately in The Ledger (Supabase Storage bucket clock-photos) and shown next to each punch; WhatsApp button sends a private link to the number set there.
- Photos are deleted automatically after N days (default 45) when the Clock tab is opened.
- Offline: punch and photo wait on the phone and are sent later. Run supabase/phase18.sql once.


v30 - Electrical and Air con & Refrigeration price lists (starting prices, all editable, "q" = price to be quoted). New Project Costing button "Air con & Refrigeration". Run supabase/phase19.sql.
