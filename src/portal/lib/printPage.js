import { useEffect } from 'react'

// Print set-up for the document pages.
//
// The page margin is set to zero, which stops the browser from printing its
// own header and footer (date, page title, web address, page numbers).
//   'a4'      the invoice or quote fits on one A4 page, scaled down only if it is too long
//   'receipt' an 80 mm till roll, exactly as long as the receipt
const A4_WIDTH_PX = 794 // 210 mm at 96 dpi
const A4_HEIGHT_PX = 1110 // 297 mm less a little room
const ROLL_WIDTH_PX = 302 // 80 mm

function measure(el, widthPx) {
  const prev = el.style.cssText
  el.style.width = `${widthPx}px`
  el.style.maxWidth = 'none'
  const h = el.scrollHeight
  el.style.cssText = prev
  return h
}

export function usePrintSetup(sheetRef, mode = 'a4') {
  useEffect(() => {
    const style = document.createElement('style')
    style.setAttribute('data-print-page', mode)
    style.textContent = mode === 'receipt' ? '@page { size: 80mm 200mm; margin: 0; }' : '@page { size: A4; margin: 0; }'
    document.head.appendChild(style)

    const before = () => {
      const el = sheetRef.current
      if (!el) return
      if (mode === 'receipt') {
        const mm = Math.ceil((measure(el, ROLL_WIDTH_PX) / 96) * 25.4) + 8
        style.textContent = `@page { size: 80mm ${mm}mm; margin: 0; }`
      } else {
        const zoom = Math.min(1, A4_HEIGHT_PX / measure(el, A4_WIDTH_PX))
        el.style.setProperty('--print-zoom', zoom.toFixed(3))
      }
    }
    window.addEventListener('beforeprint', before)
    return () => {
      window.removeEventListener('beforeprint', before)
      style.remove()
    }
  }, [sheetRef, mode])
}
