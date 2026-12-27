import i18n from 'i18next'

/** Arabic first, English second, side by side so that a missing translation is easy to see. */
const S = {
  // Common
  save: ['حفظ', 'Save'], cancel: ['إلغاء', 'Cancel'], close: ['إغلاق', 'Close'], remove: ['حذف', 'Remove'], add: ['إضافة', 'Add'], edit: ['تعديل', 'Edit'],
  loading: ['جارٍ التحميل…', 'Loading…'], none: ['بلا', 'None'], yes: ['نعم', 'Yes'], arabic: ['بالعربية', 'Arabic'], english: ['بالإنجليزية', 'English'],
  up: ['أعلى', 'Up'], down: ['أسفل', 'Down'], copy: ['نسخة', 'Copy'], download: ['تنزيل', 'Download'], retry: ['إعادة المحاولة', 'Try again'],
  // Errors
  'error.VALIDATION_FAILED': ['في التصميم ما يحتاج إلى تصحيح', 'Something in the design needs fixing'],
  'error.CONCURRENCY_CONFLICT': ['عُدّل هذا التصميم من مكان آخر. أعد تحميل الصفحة لترى آخر نسخة.', 'This design was changed elsewhere. Reload the page to see the latest version.'],
  'error.DESIGN_IN_USE': ['هذا التصميم مستخدم الآن للفواتير كلها أو لفاتورة لم تصدر بعد. اختر لها تصميماً آخر قبل أرشفته.', 'This design is in use, for all invoices or for one that is not issued yet. Choose another one there before archiving it.'],
  'error.DESIGN_NOT_PUBLISHED': ['انشر التصميم قبل استخدامه.', 'Publish the design before using it.'],
  'error.NOTHING_TO_PUBLISH': ['لا توجد تعديلات جديدة للنشر.', 'There are no new changes to publish.'],
  'error.CODE_IN_USE': ['هذا الرمز مستخدم لحقل آخر.', 'Another field already uses this code.'],
  'error.FIELD_IN_USE': ['هذا الحقل مستخدم في أحد التصاميم. احذفه من التصميم أولاً.', 'A design uses this field. Remove it from the design first.'],
  'error.ALREADY_ISSUED': ['صدر هذا المستند ولا يمكن تغييره.', 'This document is issued and cannot change.'],
  'error.NO_DESIGN': ['لا يوجد تصميم منشور لهذا النوع.', 'There is no published design for this type.'],
  'error.ELEMENT_LOCKED': ['في التصميم جزء قفله مدير المنصة ولا يمكن تغييره. تراجع عن آخر تعديل.', 'The platform admin locked a part of this design, so it cannot change. Undo your last change.'],
  'error.other': ['تعذر إتمام العملية. حاول مرة أخرى.', 'That did not work. Try again.'],
  // Designs list
  designs: ['التصاميم', 'Designs'], myDesigns: ['تصاميمي', 'My designs'], generalDesigns: ['التصاميم العامة', 'General designs'],
  myDesignsHint: ['تصاميم الفواتير والتقارير الخاصة بمؤسستك.', 'Invoice and report designs that belong to your organization.'],
  generalDesignsHint: ['ما تنشره هنا يظهر في معرض كل المستأجرين.', 'What you publish here appears in every tenant’s gallery.'],
  newDesign: ['تصميم جديد', 'New design'], create: ['إنشاء', 'Create'], kind: ['النوع', 'Type'], nameAr: ['الاسم بالعربية', 'Name in Arabic'], nameEn: ['الاسم بالإنجليزية', 'Name in English'],
  required: ['هذا الحقل مطلوب', 'This field is required'], noDesigns: ['لا توجد تصاميم بعد.', 'No designs yet.'], version: ['الإصدار {{n}}', 'Version {{n}}'],
  'status.DRAFT': ['مسودة', 'Draft'], 'status.PUBLISHED': ['منشور', 'Published'], 'status.ARCHIVED': ['مؤرشف', 'Archived'], unpublished: ['تعديلات غير منشورة', 'Unpublished changes'],
  archive: ['أرشفة', 'Archive'], restore: ['استعادة', 'Restore'], use: ['استخدام', 'Use'], inUse: ['مستخدم الآن', 'In use'], updated: ['آخر تعديل', 'Updated'],
  // Gallery
  gallery: ['معرض التصاميم', 'Design gallery'], galleryHint: ['اختر تصميماً جاهزاً بهويتك، أو انسخه وعدّله، أو أنشئ تصميمك من الصفر.', 'Use a ready design with your branding, copy and change it, or start from blank.'],
  copyEdit: ['نسخ وتعديل', 'Copy and edit'], run: ['تشغيل', 'Run'], defaultDesign: ['التصميم الافتراضي', 'Default design'],
  newer: ['يتوفر إصدار أحدث ({{n}})', 'A newer version ({{n}}) is available'], accept: ['التحديث إليه', 'Update to it'], chosen: ['سيُستخدم هذا التصميم من الآن.', 'This design will be used from now on.'],
  currentDesign: ['التصميم المستخدم', 'Design in use'],
  // Reports
  reports: ['التقارير', 'Reports'], reportsHint: ['تقارير مؤسستك والتقارير العامة، وكلها تعمل على بياناتك أنت.', 'Your reports and the general ones. All of them run on your own data.'],
  ownReport: ['خاص بك', 'Yours'], generalReport: ['عام', 'General'], noReports: ['لا توجد تقارير منشورة بعد.', 'No published reports yet.'], show: ['عرض', 'Show'],
  truncated: ['عُرض أول 5000 صف فقط. ضيّق المدة أو المرشحات لترى نتيجة كاملة.', 'Only the first 5,000 rows are shown. Narrow the period or filters for a complete result.'],
  // Documents
  documentDesign: ['التصميم', 'Design'], usualDesign: ['المعتاد: {{name}}', 'Usual: {{name}}'], noUsualDesign: ['المعتاد', 'Usual'], designFor: ['تصميم الفاتورة {{n}}', 'Design of invoice {{n}}'],
  designNote: ['اختر تصميماً لفاتورة وحدها، أو اتركها على التصميم المعتاد لكل الفواتير. لا تظهر في القائمة إلا تصاميم الفواتير المنشورة.', 'Choose a design for one invoice, or leave it on the usual design for all invoices. The list shows published invoice designs only.'],
  documents: ['الفواتير (مثال)', 'Invoices (example)'], documentsHint: ['فواتير تجريبية لتجربة التصاميم. سيحل محلها نظام الفواتير الفعلي بعد الدمج.', 'Sample invoices for trying designs. The real sales module replaces them after the merge.'],
  number: ['الرقم', 'Number'], date: ['التاريخ', 'Date'], party: ['العميل', 'Customer'], total: ['الإجمالي', 'Total'], issue: ['إصدار', 'Issue'], issued: ['صدرت', 'Issued'],
  issueNote: ['بعد الإصدار يُحفظ ملف PDF كما هو، ولا يتغير حتى لو تغير التصميم.', 'After issuing, the PDF is kept as it is, even if the design changes.'], extraData: ['بيانات إضافية', 'Extra data'],
  // Custom fields
  customFields: ['الحقول الإضافية', 'Custom fields'], customFieldsHint: ['حقول تضيفها إلى فواتيرك، مثل رقم أمر الشراء، ثم تستخدمها في تصاميمك.', 'Fields you add to your invoices, such as a PO number, and then use in your designs.'],
  code: ['الرمز', 'Code'], codeHint: ['أحرف إنجليزية صغيرة وأرقام و _', 'Small English letters, digits and _'], noFields: ['لا توجد حقول إضافية بعد.', 'No custom fields yet.'],
  'type.TEXT': ['نص', 'Text'], 'type.NUMBER': ['رقم', 'Number'], 'type.DATE': ['تاريخ', 'Date'],
  // Designer
  back: ['رجوع', 'Back'], undo: ['تراجع', 'Undo'], redo: ['إعادة', 'Redo'], preview: ['معاينة PDF', 'PDF preview'], publish: ['نشر', 'Publish'], published: ['نُشر الإصدار {{n}}.', 'Version {{n}} is published.'],
  saved: ['حُفظت المسودة', 'Draft saved'], saving: ['جارٍ الحفظ…', 'Saving…'], unsaved: ['تعديلات لم تُحفظ', 'Unsaved changes'], notSaved: ['لم تُحفظ', 'Not saved'],
  blocks: ['العناصر', 'Blocks'], dataTab: ['البيانات', 'Data'], properties: ['الخصائص', 'Properties'], pageSettings: ['إعدادات الصفحة', 'Page settings'], zoom: ['التكبير', 'Zoom'],
  'roll.header': ['رأس الإيصال', 'Top of the receipt'], 'roll.body': ['المحتوى', 'Body'], 'roll.footer': ['أسفل الإيصال', 'Bottom of the receipt'],
  'section.header': ['رأس الصفحة (يتكرر)', 'Page header (repeats)'], 'section.body': ['المحتوى', 'Body'], 'section.footer': ['تذييل الصفحة (يتكرر)', 'Page footer (repeats)'],
  dropHere: ['اسحب عنصراً إلى هنا', 'Drag a block here'], sampleData: ['بيانات تجريبية', 'Sample data'], data: ['البيانات', 'Data'],
  addHint: ['اسحب العنصر إلى الصفحة، أو اضغطه لإضافته بعد العنصر المحدد.', 'Drag a block to the page, or click it to add it after the selected block.'],
  'block.text': ['نص', 'Text'], 'block.field': ['حقل', 'Field'], 'block.image': ['صورة أو شعار', 'Image or logo'], 'block.table': ['جدول', 'Table'], 'block.totals': ['ملخص مبالغ', 'Totals'],
  'block.columns': ['أعمدة', 'Columns'], 'block.free': ['مساحة حرة', 'Free area'], 'block.chart': ['رسم بياني', 'Chart'], 'block.kpi': ['بطاقة مؤشر', 'KPI card'], 'block.pivot': ['جدول محوري', 'Pivot table'],
  'block.line': ['خط فاصل', 'Line'], 'block.spacer': ['مسافة', 'Spacer'], 'block.qr': ['رمز QR', 'QR code'], 'block.pageBreak': ['صفحة جديدة', 'Page break'],
  needsData: ['أضف مصدر بيانات أولاً من تبويب البيانات.', 'Add a dataset first, in the Data tab.'],
  notHere: ['لا يمكن وضع هذا العنصر هنا.', 'That block cannot go here.'],
  // Data panel
  datasets: ['مصادر البيانات', 'Datasets'], addDataset: ['إضافة مصدر بيانات', 'Add dataset'], parameters: ['معاملات التشغيل', 'Parameters'], addParam: ['إضافة معامل', 'Add parameter'],
  calculated: ['حقول محسوبة', 'Calculated fields'], addCalculated: ['إضافة حقل محسوب', 'Add calculated field'], fields: ['الحقول', 'Fields'],
  paramsHint: ['قيم يدخلها من يشغّل التقرير، مثل المدة.', 'Values asked for when the report runs, such as the period.'],
  source: ['المصدر', 'Source'], columns: ['الأعمدة', 'Columns'], filters: ['المرشحات', 'Filters'], sort: ['الترتيب', 'Sorting'], limit: ['أول عدد من الصفوف', 'First rows only'], limitHint: ['صفر يعني كل الصفوف، حتى 5000.', 'Zero means every row, up to 5,000.'],
  match: ['يظهر السجل إذا طابق', 'Show a record when it matches'], 'match.ALL': ['كل المرشحات', 'all filters'], 'match.ANY': ['أي مرشح', 'any filter'],
  resultPreview: ['معاينة النتيجة', 'Result preview'], rowsCount: ['{{n}} صفاً', '{{n}} rows'], addColumn: ['إضافة عمود', 'Add column'], addFilter: ['إضافة مرشح', 'Add filter'], addSort: ['إضافة مستوى ترتيب', 'Add sort level'],
  calculation: ['الحساب', 'Calculation'], dateStep: ['التجميع الزمني', 'Date step'], label: ['العنوان', 'Label'], value: ['القيمة', 'Value'], fromParam: ['من معامل', 'From parameter'], fixedValue: ['قيمة ثابتة', 'Fixed value'],
  'agg.NONE': ['بدون تجميع', 'Not summarised'], 'agg.SUM': ['مجموع', 'Sum'], 'agg.AVG': ['متوسط', 'Average'], 'agg.MIN': ['الأقل', 'Lowest'], 'agg.MAX': ['الأعلى', 'Highest'], 'agg.COUNT': ['عدد السجلات', 'Row count'], 'agg.COUNT_DISTINCT': ['عدد القيم المختلفة', 'Distinct count'],
  'step.NONE': ['اليوم', 'Day'], 'step.MONTH': ['الشهر', 'Month'], 'step.YEAR': ['السنة', 'Year'],
  'op.EQ': ['يساوي', 'equals'], 'op.NE': ['لا يساوي', 'does not equal'], 'op.GT': ['أكبر من', 'is more than'], 'op.GTE': ['أكبر من أو يساوي', 'is at least'], 'op.LT': ['أقل من', 'is less than'], 'op.LTE': ['أقل من أو يساوي', 'is at most'],
  'op.BETWEEN': ['بين', 'is between'], 'op.CONTAINS': ['يحتوي', 'contains'], 'op.STARTS_WITH': ['يبدأ بـ', 'starts with'], 'op.IN': ['أحد القيم (بفاصلة)', 'is one of (comma separated)'], 'op.IS_EMPTY': ['فارغ', 'is empty'], 'op.NOT_EMPTY': ['غير فارغ', 'is not empty'],
  ASC: ['تصاعدي', 'Ascending'], DESC: ['تنازلي', 'Descending'], defaultValue: ['القيمة الابتدائية', 'Default value'], requiredParam: ['إلزامي', 'Required'],
  'default.fixed': ['قيمة محددة', 'Fixed'], 'default.@today': ['اليوم', 'Today'], 'default.@monthStart': ['أول الشهر', 'Start of month'], 'default.@yearStart': ['أول السنة', 'Start of year'],
  expression: ['المعادلة', 'Expression'], expressionHint: ['مثال: [total] * 0.15 أو IF([quantity] > 3, "كبير", "صغير")', 'For example [total] * 0.15 or IF([quantity] > 3, "Large", "Small")'], expressionBad: ['في المعادلة خطأ', 'The expression has a problem'],
  list: ['القائمة', 'List'], removeUsed: ['هذا العنصر مستخدم في التصميم. احذف ما يستخدمه أولاً.', 'The design uses this. Remove what uses it first.'],
  // Properties
  text: ['النص', 'Text'], field: ['الحقل', 'Field'], showLabel: ['إظهار عنوان', 'Show a label'], formatAs: ['التنسيق', 'Format'], 'format.text': ['نص', 'Text'], 'format.number': ['رقم', 'Number'], 'format.currency': ['مبلغ', 'Amount'], 'format.date': ['تاريخ', 'Date'], 'format.percent': ['نسبة', 'Percent'],
  look: ['المظهر', 'Look'], size: ['الحجم', 'Size'], bold: ['عريض', 'Bold'], align: ['المحاذاة', 'Alignment'], 'align.start': ['البداية', 'Start'], 'align.center': ['الوسط', 'Centre'], 'align.end': ['النهاية', 'End'],
  color: ['اللون', 'Colour'], background: ['الخلفية', 'Background'], border: ['الإطار', 'Border'], padding: ['الحشوة (مم)', 'Padding (mm)'], brandColor: ['لون الهوية', 'Brand colour'], auto: ['تلقائي', 'Automatic'], custom: ['مخصص', 'Custom'],
  condition: ['شرط الظهور', 'Show only when'], always: ['يظهر دائماً', 'Always shown'], 'cond.exists': ['له قيمة', 'has a value'], 'cond.eq': ['يساوي', 'equals'], 'cond.ne': ['لا يساوي', 'does not equal'], 'cond.gt': ['أكبر من', 'is more than'], 'cond.lt': ['أقل من', 'is less than'],
  height: ['الارتفاع (مم)', 'Height (mm)'], width: ['العرض', 'Width'], imageSource: ['الصورة', 'Image'], logo: ['شعار المؤسسة', 'Company logo'], upload: ['رفع صورة', 'Upload an image'], imageBad: ['اختر صورة PNG أو JPEG أصغر من 290 كيلوبايت.', 'Choose a PNG or JPEG under 290 KB.'],
  striped: ['تظليل الصفوف بالتناوب', 'Shade alternate rows'], groupLevels: ['التجميع حسب', 'Group by'], addGroup: ['إضافة مستوى تجميع', 'Add group level'], columnTotal: ['الإجمالي', 'Total'], rowNumber: ['رقم الصف', 'Row number'],
  lockTitle: ['قفل للمنشآت', 'Lock for tenants'], lockBlock: ['قفل هذا العنصر', 'Lock this element'], lockPage: ['قفل إعدادات الصفحة', 'Lock the page settings'],
  lockBlockHint: ['من ينسخ هذا التصميم لا يستطيع تعديل العنصر ولا نقله ولا حذفه، ولا تغيير بياناته.', 'Whoever copies this design cannot change, move or remove the element, or change its data.'],
  lockPageHint: ['من ينسخ هذا التصميم لا يستطيع تغيير الورق والهوامش والألوان والخطوط والخلفية والعلامة المائية.', 'Whoever copies this design cannot change the paper, margins, colours, fonts, background or watermark.'],
  locked: ['مقفل', 'Locked'], lockedHint: ['قفل مدير المنصة هذا العنصر، فلا يمكن تعديله أو نقله أو حذفه.', 'The platform admin locked this element. It cannot be changed, moved or removed.'],
  lockedInside: ['هذا العنصر داخل عنصر مقفل أو يحتوي على عنصر مقفل، فلا يمكن تعديل خصائصه أو نقله أو حذفه.', 'This element is inside a locked one or holds one, so its settings and place cannot change.'],
  lockedPage: ['قفل مدير المنصة إعدادات الصفحة في هذا التصميم.', 'The platform admin locked the page settings of this design.'], someLocked: ['فيه أجزاء مقفلة', 'Has locked parts'],
  fieldAccess: ['الحقول المتاحة للمنشآت', 'Fields for tenants'], fieldAccessHint: ['أزل العلامة عن حقل لإخفائه عن كل المنشآت. التصميم الذي يستخدم الحقل من قبل يبقى يعمل، ولا يُضاف الحقل إلى تصميم جديد.', 'Clear a field to hide it from all tenants. A design that already uses the field keeps working, but new designs cannot add it.'],
  searchFields: ['ابحث عن حقل', 'Search fields'], hiddenCount: ['مخفي: {{n}}', '{{n}} hidden'], reportSource: ['بيانات التقارير', 'Report data'], reportCompany: ['بيانات الشركة في التقارير', 'Company details in reports'],
  sideMargins: ['هامش مختلف لكل جهة', 'A different margin for each side'], 'side.top': ['أعلى (مم)', 'Top (mm)'], 'side.bottom': ['أسفل (مم)', 'Bottom (mm)'], 'side.right': ['يمين (مم)', 'Right (mm)'], 'side.left': ['يسار (مم)', 'Left (mm)'],
  pageBackground: ['خلفية الصفحة', 'Page background'], uploadBackground: ['صورة خلفية', 'Background picture'], backgroundHint: ['PNG أو JPEG، مثل ورقة الشركة الرسمية. تُصغَّر الصورة الكبيرة تلقائياً.', 'PNG or JPEG, such as your letterhead. A large picture is made smaller automatically.'], backgroundBad: ['تعذر استخدام هذا الملف. اختر صورة PNG أو JPEG.', 'This file cannot be used. Choose a PNG or JPEG picture.'],
  logoBackground: ['استخدام الشعار خلفية باهتة', 'Use the logo, faded'], fit: ['الملاءمة', 'Fit'], 'fit.cover': ['تملأ الصفحة', 'Fill the page'], 'fit.contain': ['كاملة في الوسط', 'Whole, centred'], 'fit.stretch': ['تمديد', 'Stretch'], opacity: ['الوضوح (%)', 'Opacity (%)'], scale: ['الحجم (%)', 'Size (%)'], firstPageOnly: ['الصفحة الأولى فقط', 'First page only'], removeBackground: ['إزالة الخلفية', 'Remove the background'],
  watermark: ['العلامة المائية', 'Watermark'], showWatermark: ['إظهار علامة مائية', 'Show a watermark'], angle: ['الزاوية', 'Angle'],
  fonts: ['الخطوط', 'Fonts'], font: ['نوع الخط', 'Font'], lineSpacing: ['تباعد الأسطر', 'Line spacing'], italic: ['مائل', 'Italic'], underline: ['تحته خط', 'Underlined'],
  'font.noto-sans': ['نوتو سانس', 'Noto Sans Arabic'], 'font.cairo': ['القاهرة', 'Cairo'], 'font.tajawal': ['تجوال', 'Tajawal'], 'font.plex': ['آي بي إم بلكس', 'IBM Plex Sans Arabic'], 'font.kufi': ['نوتو كوفي', 'Noto Kufi Arabic'], 'font.naskh': ['نوتو نسخ', 'Noto Naskh Arabic'], 'font.amiri': ['أميري', 'Amiri'],
  partSizes: ['حجم كل جزء. اتركه فارغاً ليكون تلقائياً.', 'Size of each part. Leave empty for automatic.'],
  'part.tableHead': ['رأس الجدول', 'Table header'], 'part.tableBody': ['صفوف الجدول', 'Table rows'], 'part.totals': ['ملخص المبالغ', 'Totals'], 'part.label': ['عناوين الحقول', 'Field labels'], 'part.chart': ['نص الرسوم', 'Chart text'], 'part.kpiLabel': ['عنوان المؤشر', 'KPI label'], 'part.kpiValue': ['قيمة المؤشر', 'KPI value'], 'part.pageNumber': ['رقم الصفحة', 'Page number'],
  tableLook: ['تنسيق الجدول', 'Table style'], headFilled: ['تعبئة رأس الجدول بلون', 'Fill the header with a colour'], headBackground: ['لون رأس الجدول', 'Header colour'], headColor: ['لون نص الرأس', 'Header text colour'], stripeColor: ['لون الصفوف المظللة', 'Shaded row colour'],
  lines: ['الخطوط', 'Lines'], 'lines.rows': ['بين الصفوف', 'Between rows'], 'lines.grid': ['شبكة كاملة', 'Full grid'], 'lines.outline': ['إطار خارجي فقط', 'Outer border only'], 'lines.none': ['بلا خطوط', 'No lines'],
  lineStyle: ['شكل الخط', 'Line style'], 'lineStyle.solid': ['متصل', 'Solid'], 'lineStyle.dashed': ['متقطع', 'Dashed'], 'lineStyle.dotted': ['منقّط', 'Dotted'], lineWidth: ['السماكة (مم)', 'Thickness (mm)'], lineColor: ['لون الخطوط', 'Line colour'],
  fixedRows: ['تحديد ارتفاع الصفوف', 'Set the row height'], rowHeight: ['ارتفاع الصف (مم)', 'Row height (mm)'], rowHeightHint: ['أقل ارتفاع. الصف الذي نصه طويل يكبر تلقائياً.', 'The least height. A row with long text still grows.'],
  rules: ['ألوان حسب القيمة', 'Colours by value'], addRule: ['إضافة قاعدة', 'Add rule'], 'target.row': ['كل الصف', 'Whole row'], 'target.cell': ['الخلية', 'Cell only'],
  chartKind: ['نوع الرسم', 'Chart type'], 'chart.bar': ['أعمدة', 'Columns'], 'chart.hbar': ['أشرطة', 'Bars'], 'chart.stacked': ['أعمدة مكدسة', 'Stacked columns'], 'chart.line': ['خط', 'Line'], 'chart.area': ['مساحة', 'Area'], 'chart.pie': ['دائرة', 'Pie'], 'chart.donut': ['حلقة', 'Donut'],
  title: ['العنوان', 'Title'], category: ['الفئات', 'Categories'], series: ['السلاسل', 'Series'], addSeries: ['إضافة سلسلة', 'Add series'], showValues: ['إظهار القيم', 'Show values'], pivotRow: ['الصفوف', 'Rows'], pivotColumn: ['الأعمدة', 'Columns'],
  strong: ['بارز', 'Emphasized'], addRow: ['إضافة سطر', 'Add row'], columnCount: ['عدد الأعمدة', 'Number of columns'], position: ['الموضع (مم)', 'Position (mm)'], freeHint: ['اسحب العناصر داخل المساحة لتحريكها، ومن زاويتها لتغيير حجمها.', 'Drag blocks inside the area to move them, and the corner to resize.'],
  paper: ['الورق', 'Paper'], roll80: ['إيصال 80 مم', 'Receipt 80 mm'], roll58: ['إيصال 58 مم', 'Receipt 58 mm'], customSize: ['مقاس مخصص', 'Custom size'], paperWidth: ['العرض (مم)', 'Width (mm)'], autoHeight: ['الطول حسب المحتوى', 'As long as the content'],
  rollHint: ['صفحة واحدة متصلة بطول المحتوى، بلا أرقام صفحات ولا فواصل. يظهر التذييل بعد المحتوى مباشرة.', 'One continuous page, as long as its content, without page numbers or breaks. The footer follows the body.'], orientation: ['الاتجاه', 'Orientation'], portrait: ['طولي', 'Portrait'], landscape: ['عرضي', 'Landscape'], direction: ['اتجاه الكتابة', 'Writing direction'], rtl: ['من اليمين', 'Right to left'], ltr: ['من اليسار', 'Left to right'],
  pageLanguage: ['لغة المستند', 'Document language'], both: ['العربية والإنجليزية', 'Arabic and English'], margin: ['الهوامش (مم)', 'Margins (mm)'], pageNumbers: ['أرقام الصفحات', 'Page numbers'], fontSize: ['حجم الخط', 'Font size'], mainColor: ['اللون الرئيسي', 'Main colour'],
} satisfies Record<string, [string, string]>

export type Key = keyof typeof S

export const resources = {
  ar: { printDesigns: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])) },
  en: { printDesigns: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) },
}

/** Keys hold dots, so key splitting is turned off for this namespace. */
export const t = (key: Key, values?: Record<string, string | number>): string =>
  i18n.t(key, { ns: 'printDesigns', keySeparator: false, nsSeparator: false, ...values }) as string

export const uiLang = (): 'ar' | 'en' => (i18n.language === 'en' ? 'en' : 'ar')
export const nameOf = (x: { nameAr: string; nameEn: string }) => (uiLang() === 'en' ? x.nameEn : x.nameAr)
export const fieldLabel = (x: { labelAr: string; labelEn: string }) => (uiLang() === 'en' ? x.labelEn : x.labelAr)
