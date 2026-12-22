import Link from 'next/link'
import { ArticleCard, Backdrop, CtaBand, ProcessSteps, ProjectCard, ServiceCard } from '@/components/blocks/blocks'
import { Icon, type IconName } from '@/components/ui/Icon'
import { Button, CheckList, Container, Section, SectionHeading, Tag, TextLink } from '@/components/ui/primitives'
import { SocConsole } from '@/components/visuals/SocConsole'
import { PhotoBand } from '@/components/media/PhotoBand'
import { industries } from '@/content/industries'
import { articles } from '@/content/insights'
import { publishedProjects } from '@/content/projects'
import { getSiteContent } from '@/server/siteConfig'

const capabilityStrip: { icon: IconName; title: string; text: string; href: string }[] = [
  { icon: 'shield', title: 'Cybersecurity', text: 'SOC Labs & security services', href: '/soc-labs/' },
  { icon: 'server', title: 'Infrastructure', text: 'Managed servers & networks', href: '/services/managed-infrastructure/' },
  { icon: 'code', title: 'Software Engineering', text: 'Platforms, web & mobile', href: '/services/software-engineering/' },
  { icon: 'cloud', title: 'Cloud & DevOps', text: 'Automation & delivery', href: '/services/cloud-devops/' },
  { icon: 'globe', title: 'Web & Hosting', text: 'Hosting, domains & email', href: '/hosting/' },
  { icon: 'compass', title: 'Consulting', text: 'Strategy & transformation', href: '/services/it-consulting/' },
]

const differentiators: { icon: IconName; title: string; text: string }[] = [
  { icon: 'server', title: 'We run our own infrastructure', text: 'Hosting, billing and SOC Labs operate on servers we manage ourselves, so we understand operations from the inside.' },
  { icon: 'lock', title: 'Security is built in, not bolted on', text: 'Every build and every managed environment starts from a hardened, monitored baseline.' },
  { icon: 'users', title: 'One accountable partner', text: 'Engineering, infrastructure and security from one team, without hand-offs between vendors.' },
  { icon: 'eye', title: 'Honest, transparent engagement', text: 'Clear scopes, documented systems you own, and reporting you can actually read.' },
]

const deliveryModel = [
  { title: 'Discover', text: 'We learn your goals, constraints and risks before recommending anything.' },
  { title: 'Design', text: 'Architecture, scope and milestones agreed in writing, with no surprises.' },
  { title: 'Build & secure', text: 'Disciplined engineering with security review and testing built in.' },
  { title: 'Operate & improve', text: 'Monitoring, support and continuous improvement after launch.' },
]

export const revalidate = 300

export default async function HomePage() {
  const { services } = await getSiteContent()
  return (
    <>
      {/* ------------------------------------------------------------ Hero */}
      <section className="surface-dark relative overflow-hidden pt-32 sm:pt-40">
        <Backdrop />
        <Container className="relative">
          <div className="grid grid-cols-1 items-center gap-14 pb-16 lg:grid-cols-[1.05fr_1fr] lg:pb-24">
            <div className="min-w-0 animate-fade-up">
              <Tag tone="dark">Metlamarc Group</Tag>
              <h1 className="mt-6 text-[2.35rem] font-extrabold leading-[1.04] sm:text-6xl lg:text-[4.1rem]">
                Engineering Technology.
                <br />
                <span className="text-gradient">Securing</span> Possibilities.
              </h1>
              <p className="mt-7 max-w-xl text-lg leading-8 text-slate-300">
                We build, manage and secure the digital infrastructure that enables businesses to operate, innovate and grow. From managed servers and
                hosting to software engineering and security operations at Metlamarc SOC Labs.
              </p>
              <div className="mt-10 flex flex-wrap gap-3">
                <Button href="/services/">Explore Our Solutions</Button>
                <Button href="/contact/" variant="secondary" icon="message">
                  Talk to Our Experts
                </Button>
              </div>
            </div>

            <div className="relative min-w-0 animate-fade-up [animation-delay:200ms]">
              <div className="pointer-events-none absolute -inset-8 rounded-[2rem] bg-electric-500/10 blur-3xl" />
              <SocConsole className="relative" />
              <p className="mt-3 text-center font-mono text-[0.65rem] tracking-wider text-slate-500">
                Sanitized demonstration · Live consoles are never publicly exposed
              </p>
            </div>
          </div>

          {/* capability strip */}
          <div className="relative grid grid-cols-2 gap-px overflow-hidden rounded-t-2xl border border-b-0 border-white/10 bg-white/10 sm:grid-cols-3 lg:grid-cols-6">
            {capabilityStrip.map((c) => (
              <Link key={c.title} href={c.href} className="group bg-ink-900/90 p-5 backdrop-blur transition-colors hover:bg-ink-800">
                <Icon name={c.icon} className="size-6 text-electric-400 transition-transform group-hover:-translate-y-0.5" />
                <p className="mt-3 text-sm font-semibold text-white">{c.title}</p>
                <p className="mt-1 text-xs text-slate-400">{c.text}</p>
              </Link>
            ))}
          </div>
        </Container>
      </section>

      {/* ------------------------------------------------- Differentiators */}
      <Section>
        <Container>
          <div className="grid grid-cols-1 gap-14 lg:grid-cols-[1fr_1.4fr] lg:items-center">
            <SectionHeading
              eyebrow="Why Metlamarc"
              title="A trusted technology partner for growth."
              lead="Delivering reliable, secure and scalable solutions for a digital world, with the operational depth of a team that runs its own platforms."
            />
            <div className="grid gap-5 sm:grid-cols-2">
              {differentiators.map((d) => (
                <div key={d.title} className="rounded-[var(--radius-card)] border border-mist-200 p-6">
                  <Icon name={d.icon} className="size-6 text-electric-600" />
                  <h3 className="mt-4 font-bold">{d.title}</h3>
                  <p className="mt-2 text-[0.95rem] leading-7">{d.text}</p>
                </div>
              ))}
            </div>
          </div>
        </Container>
        <PhotoBand slot="home-feature" spaced />
      </Section>

      {/* -------------------------------------------------------- SOC Labs */}
      <Section tone="dark">
        <Backdrop />
        <Container className="relative">
          <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-2">
            <div>
              <Tag tone="dark">Our flagship capability</Tag>
              <h2 className="mt-6 text-3xl font-extrabold sm:text-5xl">
                Metlamarc <span className="text-gradient">SOC Labs</span>
              </h2>
              <p className="mt-3 text-lg font-semibold text-electric-300">Intelligence. Visibility. Protection.</p>
              <p className="mt-5 max-w-xl text-lg leading-8 text-slate-300">
                Our Security Operations Centre gives your organisation continuous visibility of security events, structured threat detection and a clear
                path from alert to resolution, operated on infrastructure we manage ourselves.
              </p>
              <div className="mt-8 grid gap-x-8 sm:grid-cols-2">
                <CheckList tone="dark" items={['SIEM & log monitoring (Wazuh)', 'Threat detection & response', 'Vulnerability assessment']} />
                <CheckList tone="dark" className="mt-3 sm:mt-0" items={['Infrastructure monitoring', 'Incident investigation', 'Security reporting']} />
              </div>
              <div className="mt-10 flex flex-wrap gap-3">
                <Button href="/soc-labs/">Explore SOC Labs</Button>
                <Button href="/contact/?topic=soc-assessment" variant="secondary" icon={null}>
                  Request a Security Assessment
                </Button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {(
                [
                  { icon: 'radar', t: 'Proactive security', d: 'Detection rules tuned to your environment, not generic noise.' },
                  { icon: 'activity', t: 'Continuous monitoring', d: 'Coverage hours and response times defined in your agreement.' },
                  { icon: 'chart', t: 'Real-time insights', d: 'Dashboards and reports that leadership can understand.' },
                ] as const
              ).map((f) => (
                <div key={f.t} className="glass rounded-[var(--radius-card)] p-6">
                  <Icon name={f.icon} className="size-7 text-electric-300" />
                  <h3 className="mt-5 font-bold">{f.t}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-400">{f.d}</p>
                </div>
              ))}
            </div>
          </div>
        </Container>
      </Section>

      {/* -------------------------------------------------------- Solutions */}
      <Section tone="mist">
        <Container>
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <SectionHeading
              eyebrow="Our solutions"
              title="Technology solutions under one roof."
              lead="From hosting and domains to enterprise software and cybersecurity, Metlamarc Group delivers end-to-end technology solutions."
            />
            <Button href="/services/" variant="ghost" className="shrink-0">
              View All Services
            </Button>
          </div>
          <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {services.slice(0, 7).map((s) => (
              <ServiceCard key={s.slug} service={s} />
            ))}
            <Link
              href="/hosting/"
              className="group flex flex-col justify-between rounded-[var(--radius-card)] bg-electric-600 p-7 text-white transition-all hover:-translate-y-1 hover:bg-electric-700"
            >
              <Icon name="layers" className="size-8" />
              <div>
                <h3 className="text-lg font-bold text-white">Hosting store</h3>
                <p className="mt-2 text-sm text-white/90">Web hosting, VPS, managed servers, domains, SSL and business email.</p>
                <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold">
                  Browse hosting <Icon name="arrow" className="size-4 transition-transform group-hover:translate-x-1" />
                </span>
              </div>
            </Link>
          </div>
        </Container>
      </Section>

      {/* -------------------------------------------------------- How we work */}
      <Section>
        <Container>
          <SectionHeading eyebrow="How we work" title="A delivery model built for accountability." align="center" />
          <div className="mt-14">
            <ProcessSteps steps={deliveryModel} />
          </div>
        </Container>
      </Section>

      {/* -------------------------------------------------------- Projects */}
      {publishedProjects.length ? (
        <Section tone="mist">
          <Container>
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <SectionHeading eyebrow="Our work" title="Platforms we build and operate." lead="Systems we build and run ourselves, with the same engineering we bring to every client engagement." />
              <Button href="/projects/" variant="ghost" className="shrink-0">
                View Our Projects
              </Button>
            </div>
            <div className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {publishedProjects.slice(0, 6).map((p) => (
                <ProjectCard key={p.slug} project={p} />
              ))}
            </div>
          </Container>
        </Section>
      ) : null}

      {/* -------------------------------------------------------- Industries */}
      <Section>
        <Container>
          <div className="grid grid-cols-1 gap-14 lg:grid-cols-[1fr_1.6fr]">
            <div>
              <SectionHeading eyebrow="Industries" title="Built for organisations that cannot afford downtime." />
              <TextLink href="/industries/" className="mt-8">
                Explore industries
              </TextLink>
            </div>
            <div className="grid gap-px overflow-hidden rounded-[var(--radius-card)] border border-mist-200 bg-mist-200 sm:grid-cols-2">
              {industries.slice(0, 6).map((i) => (
                <div key={i.id} className="flex gap-4 bg-white p-6">
                  <Icon name={i.icon} className="mt-0.5 size-6 shrink-0 text-electric-600" />
                  <div>
                    <h3 className="font-bold">{i.name}</h3>
                    <p className="mt-1.5 text-sm leading-6">{i.summary}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Container>
      </Section>

      {/* -------------------------------------------------------- Partners */}
      <Section tone="dark" className="py-20">
        <Backdrop />
        <Container className="relative">
          <div className="grid items-center gap-10 lg:grid-cols-[1.5fr_1fr]">
            <div>
              <p className="eyebrow">Partners & investors</p>
              <h2 className="mt-4 text-3xl font-extrabold sm:text-4xl">Let’s build a stronger digital future together.</h2>
              <p className="mt-4 max-w-2xl text-lg text-slate-300">
                Metlamarc Group combines recurring managed services with high-value engineering. We welcome technology partners, resellers and investors who
                share our long-term view.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 lg:justify-end">
              <Button href="/investors/">Partner With Us</Button>
              <Button href="/contact/?topic=investor" variant="secondary" icon={null}>
                Investor Enquiries
              </Button>
            </div>
          </div>
        </Container>
      </Section>

      {/* -------------------------------------------------------- Insights */}
      <Section>
        <Container>
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <SectionHeading eyebrow="Insights" title="Practical thinking on security, infrastructure and software." />
            <TextLink href="/insights/">All insights</TextLink>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {articles.slice(0, 3).map((a) => (
              <ArticleCard key={a.slug} article={a} />
            ))}
          </div>
        </Container>
      </Section>

      <CtaBand />
    </>
  )
}
