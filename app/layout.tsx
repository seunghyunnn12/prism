import type { Metadata, Viewport } from 'next'
import { JetBrains_Mono } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'

/*
 * Pretendard is loaded via the official jsDelivr CDN (dynamic subset, variable
 * font). Pretendard is not on Google Fonts, so we cannot use `next/font/google`
 * for it. Korean is a primary audience here, and Pretendard's Hangul glyphs
 * are tightly tuned to its Latin metrics — using next/font for a Latin-only
 * sans plus a system Korean fallback would produce visible weight/x-height
 * mismatches when text mixes scripts.
 */

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jetbrains',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Prism · 멀티 AI 워크스페이스',
  description:
    '여러 AI를 한 화면에서 — Solo / Parallel / Debate / Pipeline 4가지 모드로 협업.',
}

export const viewport: Viewport = {
  themeColor: '#0E0E0F',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ko" className="dark bg-background">
      <head>
        <link
          rel="preconnect"
          href="https://cdn.jsdelivr.net"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          as="style"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className={`${jetbrainsMono.variable} font-sans antialiased`}>
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
