import Link from 'next/link'
import type { ReactNode } from 'react'

export const publicLinks = [
  ['/privacy', 'Privacy Policy'],
  ['/terms', 'Terms of Service'],
  ['/data-deletion', 'Data Deletion Instructions'],
  ['/business', 'Business & Contact'],
] as const

export function PublicFooter() {
  return <footer className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-3 px-6 py-8 text-sm sm:px-10">
    {publicLinks.map(([href, label]) => <Link className="underline underline-offset-4" key={href} href={href}>{label}</Link>)}
  </footer>
}

export function PublicInformation({ title, children }: { title: string; children: ReactNode }) {
  return <div className="min-h-screen bg-[#f4f6ef] text-[#172b24]">
    <header className="mx-auto max-w-3xl px-6 py-8"><Link href="/" className="text-xl font-semibold">TeamInbox</Link></header>
    <main className="mx-auto max-w-3xl space-y-6 px-6 pb-12 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-semibold [&_p]:leading-7 [&_a]:underline [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6">
      <h1 className="text-4xl font-semibold">{title}</h1>
      <p>Updated 7 December 2026</p>
      {children}
    </main>
    <PublicFooter />
  </div>
}

export function OperatorContact() {
  return <address className="space-y-2 not-italic">
    <p>Operator: Hatim Maula, sole proprietor trading as TeamInbox.</p>
    <p>Registered enterprise name: TEAMINBOX</p>
    <p>Udyam Registration: UDYAM-TN-02-0532778</p>
    <p>Public business location: Chennai, Tamil Nadu, India.</p>
    <p>Support, privacy and deletion requests: <a href="mailto:hatimmaula@gmail.com">hatimmaula@gmail.com</a></p>
  </address>
}
