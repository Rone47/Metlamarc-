import './globals.css'
import Link from 'next/link'
import { Logo } from '@/components/brand/Logo'

export default function NotFound() {
  return (
    <div className="surface-dark flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <Link href="/" aria-label="Home"><Logo /></Link>
      <p className="mt-14 font-mono text-sm tracking-widest text-electric-300">ERROR 404</p>
      <h1 className="mt-4 text-4xl font-extrabold">This page could not be found.</h1>
      <p className="mt-4 max-w-md text-slate-400">The page may have moved. Head back to the homepage or contact our team.</p>
      <div className="mt-8 flex gap-3">
        <Link href="/" className="rounded-full bg-electric-600 px-6 py-3 text-sm font-semibold text-white">Go home</Link>
        <Link href="/contact/" className="rounded-full border border-white/25 px-6 py-3 text-sm font-semibold text-white">Contact us</Link>
      </div>
    </div>
  )
}
