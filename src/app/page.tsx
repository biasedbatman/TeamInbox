import Link from 'next/link'
import { PublicFooter } from '@/components/public-information'
import { ArrowUpRight, Inbox, MessagesSquare, UsersRound } from 'lucide-react'

const copy = {
  en: {
    login: 'Sign in',
    signup: 'Create a workspace',
    title: 'One inbox for your whole team',
    description: 'Manage customer conversations, assign follow-ups, and keep contact history in a shared CRM for WhatsApp.',
    inbox: 'Shared inbox',
    team: 'Team assignments',
    customers: 'Customer history',
  },
  ta: {
    login: 'உள்நுழைக',
    signup: 'பணியிடத்தை உருவாக்குக',
    title: 'உங்கள் குழுவிற்கு ஒரே செய்திப்பெட்டி',
    description: 'WhatsApp வாடிக்கையாளர் உரையாடல்களை நிர்வகிக்கவும், தொடர் பணிகளை ஒதுக்கவும், வாடிக்கையாளர் வரலாற்றை ஒரே இடத்தில் காணவும்.',
    inbox: 'பகிரப்பட்ட செய்திப்பெட்டி',
    team: 'குழுப் பணி ஒதுக்கீடு',
    customers: 'வாடிக்கையாளர் வரலாறு',
  },
}

export default async function RootPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string | string[] }>
}) {
  const language = (await searchParams).lang === 'ta' ? 'ta' : 'en'
  const t = copy[language]
  const features = [
    { label: t.inbox, icon: Inbox },
    { label: t.team, icon: UsersRound },
    { label: t.customers, icon: MessagesSquare },
  ]

  return (
    <div lang={language} className="min-h-screen bg-[#f4f6ef] text-[#172b24]">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 sm:px-10">
        <Link href={language === 'ta' ? '/?lang=ta' : '/'} className="inline-flex items-center gap-3 text-xl font-semibold">
          <span className="rounded-xl bg-[#16443a] p-2.5 text-white"><Inbox aria-hidden="true" size={21} /></span>
          TeamInbox
        </Link>
        <div className="flex items-center gap-5 text-sm font-semibold">
          <Link href={language === 'ta' ? '/' : '/?lang=ta'} lang={language === 'ta' ? 'en' : 'ta'} className="underline underline-offset-4">
            {language === 'ta' ? 'English' : 'தமிழ்'}
          </Link>
          <Link href="/login">{t.login}</Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 pb-16 sm:px-10">
        <section className="mt-6 rounded-[2rem] bg-[#16382e] px-7 py-16 text-[#f6f8ec] sm:px-14 sm:py-24 lg:px-20">
          <h1 className="max-w-3xl text-4xl leading-tight font-semibold tracking-tight sm:text-6xl lg:text-7xl">{t.title}</h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#d1e3d7]">{t.description}</p>
          <Link href="/register" className="mt-9 inline-flex items-center gap-3 rounded-xl bg-[#e1f4a5] px-5 py-3.5 font-semibold text-[#172b24] hover:bg-[#eef9cd]">
            {t.signup}
            <ArrowUpRight size={18} aria-hidden="true" />
          </Link>
        </section>
        <ul className="mt-6 grid gap-4 sm:grid-cols-3">
          {features.map(({ label, icon: Icon }) => (
            <li key={label} className="flex items-center gap-3 rounded-2xl border border-[#d8e0d5] bg-white px-5 py-5 font-medium">
              <Icon size={22} aria-hidden="true" className="shrink-0 text-[#22634f]" />
              {label}
            </li>
          ))}
        </ul>
      </main>
      <PublicFooter />
    </div>
  )
}
