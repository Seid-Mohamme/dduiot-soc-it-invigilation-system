/* PDF export (loaded on demand). columns: ['Date','Course',...]  rows: array of arrays */
export async function exportPdf({ title, subtitle = '', columns, rows, filename = 'report.pdf', landscape = true }) {
  const { default: jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(14); doc.setTextColor(7, 42, 102);
  doc.text('Dire Dawa University - Institute of Technology', 40, 36);
  doc.setFontSize(12); doc.text(title, 40, 56);
  doc.setFontSize(9); doc.setTextColor(97, 112, 140);
  doc.text(subtitle + (subtitle ? '  |  ' : '') + 'Generated ' + new Date().toLocaleString('en-GB'), 40, 72);
  autoTable(doc, {
    head: [columns], body: rows, startY: 84, styles: { fontSize: 8.5, cellPadding: 4 },
    headStyles: { fillColor: [11, 61, 145], textColor: 255 }, alternateRowStyles: { fillColor: [243, 246, 251] },
    didDrawPage: () => { const w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight(); doc.setFontSize(8); doc.text('Page ' + doc.internal.getNumberOfPages(), w - 70, h - 20); },
  });
  doc.save(filename);
}
