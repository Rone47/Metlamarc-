import { ImageResponse } from 'next/og'

export const dynamic = 'force-static'
export const alt = 'Metlamarc Group: Engineering Technology. Securing Possibilities.'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 80,
          background: 'radial-gradient(ellipse at 30% 0%, #1d63ea 0%, #061026 55%, #030817 100%)',
          color: 'white',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', fontSize: 30, fontWeight: 800, letterSpacing: 4 }}>METLAMARC GROUP</div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05 }}>Engineering Technology.</div>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, color: '#8ab8ff' }}>Securing Possibilities.</div>
        </div>
        <div style={{ display: 'flex', fontSize: 28, color: '#a8b8d8' }}>Managed Infrastructure · SOC Labs · Software Engineering · Cloud · Hosting</div>
      </div>
    ),
    size,
  )
}
