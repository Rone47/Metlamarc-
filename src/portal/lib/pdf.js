// Saves an element as a PDF (used by the invoice, quote and receipt pages).
//
// page 'a4'      one A4 page; the document is scaled down if needed so it never spills onto a second page.
// page 'receipt' an 80 mm wide till roll, as long as the receipt.
export async function downloadPdf(element, filename, { page = 'a4' } = {}) {
  const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  if (document.fonts?.ready) await document.fonts.ready
  const canvas = await html2canvas(element, { scale: 2, useCORS: true, backgroundColor: '#ffffff' })
  const img = canvas.toDataURL('image/jpeg', 0.94)
  const ratio = canvas.height / canvas.width

  if (page === 'receipt') {
    const width = 80
    const margin = 4
    const height = (width - margin * 2) * ratio + margin * 2
    const pdf = new jsPDF({ unit: 'mm', format: [width, height], orientation: 'p', compress: true })
    pdf.addImage(img, 'JPEG', margin, margin, width - margin * 2, (width - margin * 2) * ratio)
    pdf.save(filename)
    return
  }

  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'p', compress: true })
  const pageW = 210
  const pageH = 297
  let w = pageW
  let h = w * ratio
  if (h > pageH) {
    h = pageH
    w = h / ratio
  }
  pdf.addImage(img, 'JPEG', (pageW - w) / 2, 0, w, h)
  pdf.save(filename)
}
