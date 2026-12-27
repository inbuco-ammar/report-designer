# Report and document designer: plan

Status: the **working example is built and runs on this machine**. The next stage is the merge into the main project.
How to run it: see [README.md](README.md).

## Next work: display options

Agreed on 27 December 2026, to start on 28 December 2026, before the merge. All items are done. Next is the merge.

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
| Tenant | Choose another design for a single invoice |
| Tenant | Run reports on its own data, on screen or as PDF |
| Tenant | Add its own fields to invoices, and issue an invoice so that its PDF never changes |

**Designer.** Drag and drop, free placement in millimetres, undo and redo, autosave, zoom, PDF preview, Arabic and English, light and dark.

**Blocks.** Text, field, table (grouping up to three levels, subtotals, colours by value), pivot table, chart (column, horizontal bar, stacked, line, area, pie, donut), KPI card, totals, image or logo, columns, free area, QR code, line, space, page break. Any block can have a condition for when it appears.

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
4. An issued invoice keeps its PDF and its data. Its extra fields can no longer be edited.
5. A design in use cannot be archived by its tenant, and a custom field in use cannot be deleted.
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

Excel export, barcodes, scheduled or emailed reports, drill-down from one report to another, joining two sources in one dataset, a different design per branch, ZATCA e-invoice format.

## 8. Open questions

1. Where is the main project's source code?
2. Do ZATCA rules apply? They affect the QR code and the PDF format.
3. Which subjects should reports cover first?
4. How many tenants and PDFs per day are expected?
