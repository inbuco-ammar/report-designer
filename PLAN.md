# Report and document designer: plan

Status: the **working example is built and runs on this machine**. The next stage is the merge into the main project.
How to run it: see [README.md](README.md).

## أين توقفنا (29 ديسمبر 2026)

**المصمم مكتمل كمثال يعمل، ولم يبدأ الدمج ولا الربط مع هيئة الزكاة.**

| المرحلة | الحالة |
|---|---|
| 1. المصمم الأساسي (تصميم، نشر، استخدام، إصدار، PDF) | تم |
| 2. خيارات العرض الشامل، وتحكم مدير المنصة | تم |
| 3. الأفكار من المصممات الأخرى (المجموعات 1 و2 و3) | تم |
| 4. تسهيل الاستخدام (المجموعة A، سبع نقاط) | تم. آخر ما بُني: الجولة القصيرة |
| 5. تجهيز القالب لهيئة الزكاة (المجموعة C، قسم «شروط القالب») | **توقفنا هنا.** الشروط مكتوبة، ولم يُبنَ منها شيء |
| 6. الدمج مع المشروع الأساسي (القسم 5) | لم يبدأ، ويحتاج كود المشروع |
| 7. ميزات العمل اليومي (المجموعة B) | لم تبدأ، وأغلبها بعد الدمج |

**ننتظر من صاحب المشروع:**

- [ ] الموافقة على بدء المرحلة 5. لا تحتاج كود المشروع الأساسي ولا موعد الهيئة.
- [ ] مجلد كود المشروع الأساسي، للدمج.
- [ ] تأكيد موعد الربط لكل منشأة، وقائمة البيانات الإلزامية، من المسؤول عن الربط أو المستشار الضريبي.
- [ ] هل يطبع النظام الحالي رمز QR الخاص بالمرحلة الأولى؟

## Next work: display options

Agreed on 27 December 2026, to start on 28 December 2026, before the merge. All items are done. Next is "Later work" below, and the merge.

**Goal, in the user's words: a complete design.** Everything visible on the page can be styled from the designer: colours, logo position, font and font size, tables, paper and margins. A sample invoice or report from the user, if they send one, is the test: the designer must be able to reproduce it.

Already there: logo position and size, main colour, text, background and border colour per block, font size for the whole document (7 to 18) and per block (6 to 60).

- [x] 0. **The PDF browser's profile.** Done on 27 December 2026. PDFs are now made with Chrome in one fixed folder (`App_Data/pdf-browser` in the example). Edge is not used, because it copied the Windows user's history and favourites, and in some tests saved passwords, into every new profile. The server therefore needs Chrome installed.
- [x] 1. **Paper sizes.** Done on 27 December 2026. Custom size (30 to 600 mm wide, 20 to 1200 mm long, or as long as the content), and receipt paper of 80 and 58 mm: one continuous page in plain black lines, up to 5 metres, after which it continues on a second page. The gallery has a ready-made receipt. An A4 design switched to 58 mm keeps its columns and looks cramped, so start receipts from the ready-made one.
- [x] 2. **Table styling.** Done on 27 December 2026, for tables, pivot tables and totals. Header fill and text colour (or no fill), shaded row colour, lines between rows, full grid, outer border or none, solid, dashed or dotted, thickness and colour, and a least row height from 4 to 40 mm. Header text turns dark or white by itself to stay readable. An outer border stays open at the foot of a page when the table continues on the next one.
- [x] 3. **Fonts and font sizes.** Done on 27 December 2026. Seven free fonts with Arabic and Latin letters, served by the application itself: Noto Sans, Cairo, Tajawal, IBM Plex, Noto Kufi, Noto Naskh and Amiri, for the document and per block. Sizes for table header, table rows, totals, field labels, chart text, KPI label and value, and page numbers; the header, label and KPI sizes also per block. Italic, underline and line spacing. The closest choice wins: a block with its own size ignores the document sizes for its parts. To add a font: `renderer/fonts.ts`, `FONTS` in `model.ts`, its name in `strings.ts`, and `Font` in `DesignValidator.cs`.
- [x] 4. **Margins per side, background picture and watermark.** Done on 27 December 2026. A margin of 0 to 100 mm for each side (`page.margins`, in place of `marginMm`). A PNG or JPEG behind the whole page, margins included, such as a letterhead, or the faded brand logo; on every page or the first only. The browser makes a large picture smaller before it is saved, because the server takes 300 KB at most. In the PDF the picture is the background of `@page`: Chrome cuts everything else at the margins. A watermark with its own Arabic and English text, colour, opacity, angle, size (automatic: as large as fits) and an optional condition, on every page and above the content. Receipt rolls have no background picture. Code: `renderer/pageLook.ts`, `print.tsx`, `designer/image.ts`.
- [x] 5. **Admin control.** Done on 27 December 2026. Decision: the admin may restrict tenants, and everything is open until the admin does.
  - **Hidden fields.** The admin page "Fields for tenants" hides a field of a document type, a column inside a list, or a field of a report source from all tenants. It is gone from the tenant's field list and from the data sent to the designer, and the server refuses new use of it. A design that already uses it (its draft, its published version, or the general design it was copied from) keeps it, so nothing in use loses a value. General designs may use hidden fields. Table `PRINT_HIDDEN_FIELD` in the platform schema; code: `HiddenFields.cs`, `FieldAccess.cs`.
  - **Locks.** In a general design the admin locks single elements, the page settings, or both. A tenant's copy cannot change, move or remove them, or change the dataset, parameters and calculated fields that they read. The server compares each save with the version that was copied. Code: `DesignLocks.cs`, `tree.ts`.
  - **Limits.** Locks hold for copies only: a tenant can still design from blank. A lock added later does not reach copies made earlier. Hiding is for all tenants together, not for one.
- [x] 6. **A design for one invoice.** Added on 27 December 2026 at the user's request. The invoices page has a list next to each invoice: the usual design, the tenant's own published invoice designs, or a general one. The choice is pinned to a version like the usual one: the tenant's own design follows each publish, and a general design offers its newer version in the list. An issued invoice cannot change. A design cannot be archived while an invoice that is not issued uses it. Table `PRINT_DOCUMENT_DESIGN` in the tenant schema.

## Ideas from other designers

Looked at the public trial of Stimulsoft's designer on 28 December 2026, for ideas only. Nothing of its code, icons or templates is used.

- [x] **Group 1: easier designing.** Done on 28 December 2026, at the user's request. Only the front end changed; the design format and the server did not.
  - Rulers in millimetres. The upper one counts from the margin where reading starts, the one at the side from the free area being worked in.
  - Snapping in free areas to the edges and centres of other elements and of the area, or to a 5 mm grid. Alt switches it off while dragging.
  - Several elements at once (Ctrl or Shift and click, Ctrl+A): move, remove, copy, align, space evenly, same size.
  - Stacking order in free areas, copy and paste (also into another design), copying only the look.
  - A "Contents" tab with every element of the page.
  - A checker, always on, and shown before publishing when it found something: text or elements cut off, tables that are too wide, elements outside their area, empty text or areas, missing pictures, pale text, fields that are gone. It measures with the data on the screen, so longer texts in a real invoice can still be cut off.
  - Limits: aligning and stacking work inside one free area. The clipboard lasts until the page is reloaded.
  - Code: `designer/arrange.ts`, `actions.ts`, `check.ts`, `Rulers.tsx`, `Outline.tsx`, `Checker.tsx`, `Toolbar.tsx`.
- [x] **Small screens and side panels.** Done on 28 December 2026, at the user's request. Both side panels of the designer can be closed and opened, and the browser remembers it. The properties start open. From 768 to 1023 px the blocks start closed. On a phone the panels lie over the page, start closed, and a tap adds a block (no dragging from the list). The zoom fits the page to the window unless a percentage is chosen. Checked at 375, 768 and 1024 px in the browser with touch emulation, not on a real phone.
- [x] **A design for each printer.** Done on 28 December 2026, at the user's request. A tenant has one usual design for sheets, one for 80 mm and one for 58 mm receipts, chosen on the gallery page.
  - The paper follows from the page size of the design (`PrintPaper.cs`). A custom roll up to 65 mm wide counts as 58 mm, a wider one as 80 mm.
  - One paper is the main one: it is printed when nobody asks for a certain paper. It is the sheet until the tenant changes it.
  - The invoices page has "Print on", which each device remembers, for a till next to an office computer. The API takes `?paper=SHEET|ROLL80|ROLL58`.
  - A design chosen for one invoice counts only for its own paper.
  - Issuing keeps a file for the main paper and for each paper that the tenant chose a design for. Paper asked for later is made once from the data of the day of issue, and then kept.
  - When a new version of a design is for other paper, the usual design stays on the old version.
  - New columns: `PAPER` in four tables and `IS_MAIN` in `PRINT_DESIGN_CHOICE`. The Oracle scripts are up to date. `ExampleUpgrade.cs` updates older example data only.
- [x] **Group 2: new elements.** Done on 28 December 2026.
  - Fields inside text: a text can hold fields, picked from a list. The person sees names, `{رقم الفاتورة}`, and the design keeps paths, `{invoice.number}` or `{invoice.total:currency}` (`tokens.ts`, `TextFields.cs`). Hidden fields, locks and "field in use" count these too. In two languages, each language gets its own lines.
  - Amount in words, Arabic and English, for a field or inside text (`words.ts`). Only for amounts. 21 currencies have their names; any other is written as a number in words with its code. The wording starts from the printed figures, so the two always agree. An accountant should read the Arabic wording once.
  - Barcode: Code 128 and EAN-13 (`barcode.ts`, with the MIT library jsbarcode). A value that cannot be a barcode is printed as text, and the checker says so. It also warns about bars under 0.19 mm. Read back from the PDF with a software decoder, not with a real scanner.
  - Signature or stamp: a line, a circle or a box, with an optional picture. A picture is printed on every document that uses the design, issued or not.
  - Shapes: rectangle, ellipse, vertical line. In a free area a shape fills its box, and a new one goes behind the rest.
  - Ready design "Official with signature and stamp" (`6-official.json`) uses all of them. The example adds missing ready designs at every start.
  - No database change.
- [x] **Group 3: output and start.** Done on 28 December 2026.
  - Excel export of a report, next to PDF on the report page (`excel.ts`, with the MIT library fflate for the zip). The file is made in the browser from the same data as the page, so the server needs no Excel.
    - The first sheet has the company, the period, the other questions and the KPI cards. Every table, pivot table and chart has a sheet of its own, right to left for an Arabic report.
    - Numbers and dates are real values with formats. Totals are formulas that follow Excel's filter. Text can never become a formula.
    - A group heading becomes a column, so the subtotals of groups are not in the file: filter by the column to see them. Charts come as their figures, not as Excel charts. Colours by value stay in the PDF.
    - The screen and PDF show up to 5,000 rows, a file takes up to 50,000 (`MaxExportRows`), and says so when there are more.
    - Only reports. A list of invoices is a report on the "Invoices" source.
  - Step-by-step start (`wizard.ts`, `ReportWizard.tsx`), from "New report" on the reports page and from "New design": data, content (summary or list), period and questions, look and name, with a live preview. The result is an ordinary design. A tenant can publish it at once or open it in the designer; the platform admin always opens it in the designer.
  - It does not add up averages, and it uses only the fields that the admin has left visible.
  - The report page now makes a wide page smaller to fit the window.
  - Checked: 38 files opened in Excel 16 without repair and with the same totals after recalculation. Not opened in LibreOffice or Google Sheets.
  - No database change.

- [x] **Lines to fill in with a pen.** Done on 29 December 2026. New element `pen`: up to 12 labels ("Name", "Signature", "Date"), each with an empty line after it, for writing on the printed page. Up to four side by side on a sheet, always one below the other on a receipt.
- [x] **Fields typed in for each invoice: taken off the screens.** The owner does not need them (29 December 2026). The page, the part in the Data tab and the pencil on the invoices page are gone. The server still has the tables and `/custom-fields`, so older designs that use such a field keep working. Remove them in the merge if nobody uses them.

## Later work

Suggested and accepted on 29 December 2026. **Begin each part only when the owner says so.**

### Group A: easier to use (first)

All seven are done (2026-12-29). Notes: going back uses the normal save, so undo works and locks are checked; a design saved back to its published content has no draft any more; a tenant may go back to a version with a field that was hidden later. Fixed on the way: after publishing with nothing left to save, the designer stopped saving later changes.

- [x] **Ask after publishing:** "Use this design for all invoices?" Publishing and using are two separate steps now, and the owner asked about this more than once. Only for the paper that the design fits.
- [x] **Delete drafts.** Now a design can only be archived. Only for a design that was never published and is not in use, after a confirmation.
- [x] **Duplicate one of my own designs.** Now only general designs can be copied. Locks must stay in the copy.
- [x] **Go back to an earlier version.** Published versions are kept, but no screen shows them. Going back makes a draft from the old version, so published versions still never change.
- [x] **Elements in groups:** basic, tables and charts, signature and codes, layout. Now 18 elements stand in one list.
- [x] **A small picture of each design** in "My designs", as in the gallery. Done 2026-12-29: `DesignThumb.tsx` draws the real design, unpublished changes included, once it comes into view; also in the admin list.
- [x] **A short tour the first time:** add, edit, publish, use. It can be skipped and opened again. Done 2026-12-29: `Tour.tsx`, four steps in the designer. The question mark under the page opens it again. That it was seen is kept in the browser, not in the account, so another device shows it once more.

### Group B: daily work

- [ ] **Other documents besides the sales invoice** (the most important here): quotation, receipt and payment voucher, purchase order, credit note, account statement. Each needs an `IPrintableDocumentSource` on real tables, so it belongs in or after the merge. The owner still has to say which ones.
- [ ] **Print several invoices at once** in one PDF.
- [ ] **Send an invoice** by email or as a WhatsApp link. Needs a mail service, and links that expire and cannot be guessed.
- [ ] **A different design for each branch.** Needs the branches of the main project.
- [ ] **Reports by email on a schedule,** daily or monthly.

### Before going live

- [ ] **ZATCA link: see group C.** Until it works, no invoice from this system should be treated as a ZATCA e-invoice.
- [ ] **Oracle,** a **real receipt printer,** and the other points in section 6.

### Group C: link with ZATCA (Fatoora), a project of its own

The owner confirmed on 29 December 2026 that the link is **required and not built yet**. It belongs in the main project, next to the real invoices, not in the designer. The example's QR code holds a plain summary (`invoice.summary`), not the official code.

**Date to confirm first.** Search results of 29 December 2026 say that wave 25 covers businesses with taxable turnover above SAR 187,500 in 2022, 2023, 2024 or 2025, to be linked by **1 February 2027**. Larger ones had earlier dates: wave 24, above SAR 375,000, by 30 June 2026. The pages themselves could not be opened from here, so the owner or their tax adviser must confirm the wave of each tenant with ZATCA.

What the link needs, from search summaries of ZATCA's 2022 and 2023 guidelines. Read the current versions before building:

- [ ] Connect each tenant: a one-time code from the Fatoora portal gives a certificate (CSID). Keep its private key encrypted, per tenant.
- [ ] Make every invoice and note as UBL XML, signed, numbered and chained to the one before it.
- [ ] Tax invoice to a business: ZATCA must **clear** it before the customer gets it. Simplified invoice to a consumer: **report** it within 24 hours.
- [ ] Official QR code (nine values, TLV in Base64). For a cleared invoice, use the one that ZATCA returns.
- [ ] Credit and debit notes as well.
- [ ] A queue with retries, a status for each invoice, and a screen for refused ones.
- [ ] Test on ZATCA's sandbox and simulation before the real portal.

**من يعمل ماذا:** الشهادات وملف XML والتوقيع والإرسال للهيئة تخص فريق المشروع الأساسي (قاله صاحب المشروع في 29 ديسمبر 2026). المصمم مسؤول عن القالب فقط.

#### شروط القالب

الشروط على **ما يُكتب** في الفاتورة، لا على شكلها. القائمة من معرفة عامة، ولم تُراجع مع نص الهيئة الحالي، فتُؤكد قبل البناء.

| يجب أن يظهر | فاتورة ضريبية (شركات) | مبسطة (أفراد) |
|---|---|---|
| العنوان | «فاتورة ضريبية» | «فاتورة ضريبية مبسطة» |
| اسم المنشأة ورقمها الضريبي | نعم | نعم |
| عنوان المنشأة | نعم | يُؤكد |
| رقم الفاتورة وتاريخها | نعم | نعم |
| اسم العميل وعنوانه، ورقمه الضريبي إن كان مسجلاً | نعم | لا |
| الأصناف وأسعارها | نعم | نعم |
| مبلغ الضريبة، والإجمالي شامل الضريبة | نعم | نعم |
| رمز QR الرسمي، ويُقرأ بالجوال | نعم | نعم |
| النص بالعربية، والإنجليزية بجانبها اختيارية | نعم | نعم |

- **حر في التصميم:** الألوان والخطوط والشعار وشكل الجدول وترتيب العناصر وحجم الورق والتوقيع والختم والملاحظات.
- **تنطبق على:** الفواتير الضريبية والإشعارات الدائنة والمدينة. لا تنطبق على عروض الأسعار وسندات القبض والتقارير.
- **الوضع الآن:** لا شيء يمنع حذف الرقم الضريبي أو رمز QR من القالب. قفل المدير يحمي النسخ من القوالب العامة فقط، ومن يبدأ من الصفر لا يجد تنبيهاً.
- **ما يحتاجه القالب من فريق الربط لكل فاتورة:** قيمة رمز QR كنص جاهز، ونوع الفاتورة (ضريبية أو مبسطة أو إشعار)، وحالتها (معتمدة أم لا).

What changes in the designer (stage 5, proposed on 29 December 2026, waits for the owner's yes):

- [ ] A field for the official QR value. The designer only prints it.
- [ ] A check before publishing that names what is missing, such as "This design has no tax number". For tax invoices and notes only. To decide: only warn, or refuse to publish.
- [ ] The size of the QR code. The official one holds more, so 25 mm may be too small, above all on receipt paper. Decide with a test print and a phone.
- [ ] Separate designs for tax invoice, simplified invoice and notes. Now there is one type, the sales invoice.
- [ ] "Issue" waits for the clearance of a tax invoice, because an issued file never changes.
- [ ] PDF/A-3 with the XML inside, if invoices are to be sent as PDF. Not built, and Chrome does not make it by itself.

**To decide:** build the link, or use an approved provider's API. A provider is quicker when the date is close.

Recommended order: confirm the ZATCA date first. If it is close, group C goes before everything else. Otherwise the template part of group C, then the merge, then group B and the link on the real tables.

## 1. Decisions

- Build a complete example here first, then merge it into the main project.
- The designer is a full report designer. It does not depend on the simple report builder in the current system.
- The feature is called **Print designs** (تصاميم الطباعة), because "template" already means saved report settings in the current system.
- Invoices already exist in the main project. The invoices here are sample data, to be replaced in the merge.

## 2. What the example does

| Who | Can |
|---|---|
| Platform admin | Design general invoices and reports with sample data, publish versions, archive |
| Platform admin | Hide fields from tenants, and lock parts of a general design |
| Tenant | Use a general design with its own logo and colours, copy and edit it, or design from blank |
| Tenant | Choose a design for sheets and for each receipt printer (80 and 58 mm) |
| Tenant | Choose another design for a single invoice |
| Tenant | Start a report step by step, and run reports on its own data, on screen, as PDF or as an Excel file |
| Tenant | Issue an invoice so that its PDF never changes |

**Designer.** Drag and drop, free placement in millimetres with rulers and snapping, several elements at once, copy and paste, a checker before publishing, undo and redo, autosave, zoom, PDF preview, Arabic and English, light and dark.

**Blocks.** Text (with fields in it), field, barcode, signature or stamp, lines to fill in with a pen, shape, table (grouping up to three levels, subtotals, colours by value), pivot table, chart (column, horizontal bar, stacked, line, area, pie, donut), KPI card, totals, image or logo, columns, free area, QR code, line, space, page break. Any block can have a condition for when it appears.

**Report data.** Several datasets in one report, each with columns, summaries, filters, sorting and a row limit. Parameters asked for at run time. Calculated fields with a small formula language.

## 3. How it is built

- A design is JSON. **One React renderer** draws it in the designer, on screen and in the PDF (headless Chrome).
- Report data comes only from **approved sources**: a database view with a fixed list of fields. The server builds the SQL, and values are always parameters. Users cannot enter SQL, HTML or JavaScript.
- Each tenant's data is read through that tenant's schema only.

| Folder | Moves in the merge? |
|---|---|
| `backend/src/PrintDesigns.Module` | Yes |
| `frontend/src/print-designs`, `frontend/src/print.tsx`, `frontend/print.html` | Yes |
| `backend/oracle` | Yes, as input for the project's own migrations |
| `backend/src/SampleInvoices` | No, but copy its pattern for the real invoices |
| `backend/src/ExampleHost`, `frontend/src/host` | No. They stand in for the main project's sign-in, tenants and menu |

## 4. Rules

1. Editing a published design creates a draft. Published versions never change.
2. A tenant stays on the version it chose. A newer general version waits until the tenant accepts it.
3. A tenant's own design in use follows its latest published version.
4. An issued invoice keeps its PDF and its data.
5. A design in use cannot be archived by its tenant.
6. Two people editing the same design cannot overwrite each other.
7. Hiding a field stops new use only. A locked part of a general design stays the same in its copies.
8. Invoice totals and tax come from the invoice. A design only displays them.

## 5. Merge steps

1. Copy the folders marked "Yes" into a branch of the main project.
2. Implement four small interfaces with what the project already has: `ITenantContext` (tenant schema), `IPrintDesignsDatabase` (Oracle connection), `IBrandingProvider` (logo, colours, names), `IPrintableDocumentSource` (the real invoices).
3. Create one view per report subject in every tenant schema (sales, purchases, stock and so on) and register it as a `ReportSource`.
4. Call `AddPrintDesigns(...)` and `MapPrintDesigns(platformPolicy, tenantPolicy)`, using the project's own permissions.
5. Add the tables through the project's migrations, using `backend/oracle` as the reference.
6. Add the pages to the project's menu and routes, and merge the texts from `strings.ts`.
7. On the server, run PDF creation in a Windows Service, not inside IIS.

## 6. Not tested yet

- **Oracle.** The example runs on SQLite, one file per tenant. The table scripts and the Oracle SQL are generated but have never run on an Oracle server. This is the first thing to test in the merge.
- **Windows Server, IIS and the Windows Service.** The PDF part runs inside the example's own process for now.
- **Expected load.** 48 PDFs in groups of six all succeeded on this machine, the slowest in 2 seconds. That is a small check, not a load test.
- **The main project's source code** has not been seen, so step 2 above may need changes.
- **Copying or searching Arabic text inside the PDF.** Printing is not affected. The words of a sample invoice were read back with the engine of Chrome's PDF viewer: with Amiri 23 of 26 came out right, with every other font at most 4, the rest reversed or broken. So use Amiri where the text must be copied or searched. Not tried in Adobe Reader.
- **A real receipt printer.** Receipts were checked as PDF files only. The margins assume the usual print width: 72 mm of 80 and 48 mm of 58. Cutting the paper and the printer's own page length depend on its driver.

## Disk space

Cleaned on 27 December 2026: the PDF browser's profiles, test databases, trial PDFs and the test build. Safe to delete at any time, with the example stopped:

| Folder | Comes back with |
|---|---|
| `backend/**/bin`, `backend/**/obj` (about 55 MB now) | `dotnet build backend/PrintDesigns.slnx` |
| `frontend/node_modules` | `npm --prefix frontend install` (downloads again) |
| `frontend/dist` | `npm --prefix frontend run build` |
| `backend/src/ExampleHost/App_Data` | Next start, but **your own trial designs are lost** |

## 7. Not built

An invoice as an Excel file, real Excel charts, barcodes in table rows, drill-down from one report to another, joining two sources in one dataset. What is planned stands under "Later work".

## 8. Open questions

1. Where is the main project's source code?
2. ZATCA applies and the link is not built (answered on 29 December 2026). Still open: which wave and date apply to each tenant, and build the link or use a provider? See group C.
3. Which subjects should reports cover first?
4. How many tenants and PDFs per day are expected?
