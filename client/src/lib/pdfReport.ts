/**
 * Clean period report PDF, generated in the browser with no library
 * (keeps the bundle light). Approved colours: enhanced charcoal
 * header, tangerine/amber accents, warm cream summary band.
 */
export interface PdfReportData {
  periodLabel: string;
  generatedOn: string;
  currency: string;
  totals: { income: number; expenses: number; saved: number };
  categories: { category: string; amount: number; percent: number }[];
  topMerchants: { name: string; amount: number; count: number }[];
  budgets: { category: string; limit: number; spent: number; percent: number; status: string }[];
  goals: { name: string; target: number; saved: number; percent: number }[];
  topTransactions: { title: string; category: string; date: string; amount: number; type: string }[];
}

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 48;

function esc(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function money(amount: number, currency: string): string {
  const prefix = currency === 'PKR' ? 'Rs ' : `${currency} `;
  return `${prefix}${Math.round(amount).toLocaleString('en-US')}`;
}

class Pdf {
  pages: string[] = [];
  private ops: string[] = [];
  y = PAGE_H - MARGIN;

  constructor() { this.newPage(false); }

  newPage(header = true) {
    if (this.ops.length) this.pages.push(this.ops.join('\n'));
    this.ops = [];
    this.y = PAGE_H - MARGIN;
    if (header) this.headerBand('FinTrack report (continued)');
  }

  private raw(op: string) { this.ops.push(op); }

  rect(x: number, yTop: number, w: number, h: number, r: number, g: number, b: number) {
    this.raw(`${r} ${g} ${b} rg ${x} ${yTop - h} ${w} ${h} re f`);
  }

  text(x: number, yTop: number, size: number, value: string, bold = false, color = '0.15 0.15 0.17') {
    this.raw(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg ${x} ${yTop} Td (${esc(value)}) Tj ET`);
  }

  headerBand(title: string) {
    this.rect(0, PAGE_H, PAGE_W, 86, 0.125, 0.149, 0.204); // charcoal #202634
    this.rect(0, PAGE_H - 86, PAGE_W, 5, 0.91, 0.365, 0.016); // tangerine
    this.text(MARGIN, PAGE_H - 52, 24, 'FinTrack', true, '1 1 1');
    this.text(MARGIN + 118, PAGE_H - 52, 13, title, false, '0.98 0.64 0.03');
    this.y = PAGE_H - 118;
  }

  ensure(space: number) {
    if (this.y - space < MARGIN + 24) this.newPage();
  }

  heading(value: string) {
    this.ensure(42);
    this.y -= 14;
    this.text(MARGIN, this.y, 15, value, true, '0.125 0.149 0.204');
    this.rect(MARGIN, this.y - 6, 44, 3, 0.98, 0.64, 0.03);
    this.y -= 26;
  }

  row(left: string, right: string, sub = '') {
    this.ensure(sub ? 34 : 24);
    this.text(MARGIN, this.y, 11.5, left.slice(0, 58));
    const rightWidth = right.length * 6.4;
    this.text(PAGE_W - MARGIN - rightWidth, this.y, 11.5, right, true);
    this.y -= 15;
    if (sub) {
      this.text(MARGIN, this.y, 9.5, sub.slice(0, 86), false, '0.45 0.42 0.40');
      this.y -= 14;
    }
    this.rect(MARGIN, this.y + 4, PAGE_W - MARGIN * 2, 0.7, 0.93, 0.88, 0.82);
    this.y -= 6;
  }

  bar(percent: number) {
    this.ensure(18);
    const w = PAGE_W - MARGIN * 2;
    this.rect(MARGIN, this.y + 8, w, 7, 0.95, 0.90, 0.84);
    const filled = Math.max(0, Math.min(100, percent)) / 100 * w;
    if (filled > 0) this.rect(MARGIN, this.y + 8, filled, 7, 0.91, 0.365, 0.016);
    this.y -= 12;
  }

  note(value: string) {
    this.ensure(24);
    this.text(MARGIN, this.y, 10.5, value.slice(0, 92), false, '0.45 0.42 0.40');
    this.y -= 18;
  }

  finish(): Blob {
    if (this.ops.length) this.pages.push(this.ops.join('\n'));
    const objects: string[] = [];
    const add = (body: string) => { objects.push(body); return objects.length; };
    // 1 catalog, 2 pages, 3/4 fonts; page/content pairs follow.
    const pageIds: number[] = [];
    const contentIds: number[] = [];
    this.pages.forEach((content, i) => {
      const footer = `BT /F1 9 Tf 0.5 0.47 0.44 rg ${MARGIN} 34 Td (FinTrack - Smart Personal Finance Platform) Tj ET ` +
        `BT /F1 9 Tf 0.5 0.47 0.44 rg ${PAGE_W - MARGIN - 52} 34 Td (Page ${i + 1} of ${this.pages.length}) Tj ET`;
      const stream = `${content}\n${footer}`;
      contentIds.push(5 + i * 2);
      pageIds.push(6 + i * 2);
      void stream;
    });
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
    this.pages.forEach((content, i) => {
      const footer = `BT /F1 9 Tf 0.5 0.47 0.44 rg ${MARGIN} 34 Td (FinTrack - Smart Personal Finance Platform) Tj ET ` +
        `BT /F1 9 Tf 0.5 0.47 0.44 rg ${PAGE_W - MARGIN - 52} 34 Td (Page ${i + 1} of ${this.pages.length}) Tj ET`;
      const stream = `${content}\n${footer}`;
      add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentIds[i]} 0 R >>`);
    });

    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [];
    objects.forEach((body, i) => {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach((offset) => {
      pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
    });
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return new Blob([pdf], { type: 'application/pdf' });
  }
}

/** Builds the report PDF blob for the selected period. */
export function buildReportPdf(data: PdfReportData): Blob {
  const pdf = new Pdf();
  pdf.headerBand(`${data.periodLabel} report`);
  pdf.note(`Generated on ${data.generatedOn}. Amounts in ${data.currency}.`);
  pdf.y -= 4;

  // Summary band
  const boxW = (PAGE_W - MARGIN * 2 - 20) / 3;
  const summary: [string, number, string][] = [
    ['Income', data.totals.income, '0.05 0.65 0.47'],
    ['Expenses', data.totals.expenses, '0.91 0.365 0.016'],
    ['Saved', data.totals.saved, '0.125 0.149 0.204'],
  ];
  summary.forEach(([label, value, color], i) => {
    const x = MARGIN + i * (boxW + 10);
    pdf.rect(x, pdf.y, boxW, 62, 1, 0.965, 0.914);
    pdf.rect(x, pdf.y, boxW, 4, 0.98, 0.64, 0.03);
    pdf.text(x + 14, pdf.y - 24, 10, label.toUpperCase(), true, '0.45 0.42 0.40');
    pdf.text(x + 14, pdf.y - 47, 16, money(value, data.currency), true, color);
  });
  pdf.y -= 82;
  if (data.totals.income > 0) {
    pdf.note(`You saved ${Math.round((data.totals.saved / data.totals.income) * 100)}% of your income in this period.`);
  }

  pdf.heading('Spending by category');
  if (!data.categories.length) pdf.note('No expenses in this period.');
  data.categories.slice(0, 10).forEach((c) => {
    pdf.row(c.category, `${money(c.amount, data.currency)}  (${Math.round(c.percent)}%)`);
    pdf.bar(c.percent);
  });

  pdf.heading('Top places you spend');
  if (!data.topMerchants.length) pdf.note('No merchant spending recorded in this period.');
  data.topMerchants.slice(0, 8).forEach((m) => {
    pdf.row(m.name, money(m.amount, data.currency), `${m.count} transaction${m.count === 1 ? '' : 's'}`);
  });

  pdf.heading('Budgets');
  if (!data.budgets.length) pdf.note('No budgets set yet.');
  data.budgets.slice(0, 10).forEach((b) => {
    pdf.row(
      b.category,
      `${money(b.spent, data.currency)} of ${money(b.limit, data.currency)}`,
      `${Math.round(b.percent)}% used - ${b.status}`,
    );
    pdf.bar(b.percent);
  });

  pdf.heading('Savings goals');
  if (!data.goals.length) pdf.note('No savings goals yet.');
  data.goals.slice(0, 10).forEach((g) => {
    pdf.row(
      g.name,
      `${money(g.saved, data.currency)} of ${money(g.target, data.currency)}`,
      `${Math.round(g.percent)}% reached`,
    );
    pdf.bar(g.percent);
  });

  pdf.heading('Largest transactions');
  if (!data.topTransactions.length) pdf.note('No transactions in this period.');
  data.topTransactions.slice(0, 12).forEach((t) => {
    pdf.row(
      t.title,
      `${t.type === 'income' ? '+' : '-'}${money(t.amount, data.currency)}`,
      `${t.category} - ${t.date}`,
    );
  });

  return pdf.finish();
}

/** Downloads a blob as a file. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
