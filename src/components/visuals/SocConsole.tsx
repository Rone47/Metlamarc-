import { cn } from '../ui/primitives'

// Sanitized SOC Labs console mock-up.
// It is static demonstration data rendered in HTML. It never connects to, embeds
// or links to the real Wazuh, Grafana or Prometheus interfaces, which stay private.

const alerts = [
  { sev: 'high', rule: 'Multiple failed SSH logins from one source', host: 'edge-web-01', time: '09:42:18' },
  { sev: 'med', rule: 'New user added to privileged group', host: 'app-srv-02', time: '09:41:03' },
  { sev: 'low', rule: 'Package with known CVE detected', host: 'db-srv-01', time: '09:39:47' },
  { sev: 'high', rule: 'Integrity change on system binary', host: 'app-srv-03', time: '09:37:12' },
  { sev: 'info', rule: 'Agent reconnected after maintenance', host: 'mail-01', time: '09:35:55' },
  { sev: 'med', rule: 'Web request matched injection pattern', host: 'edge-web-02', time: '09:33:40' },
  { sev: 'low', rule: 'TLS certificate expires in 21 days', host: 'edge-web-01', time: '09:31:09' },
] as const

const sevStyle: Record<string, string> = {
  high: 'bg-alert-400/15 text-alert-400 ring-alert-400/30',
  med: 'bg-warn-400/15 text-warn-400 ring-warn-400/30',
  low: 'bg-electric-400/15 text-electric-300 ring-electric-400/30',
  info: 'bg-white/5 text-slate-400 ring-white/10',
}

const bars = [38, 52, 44, 61, 48, 72, 58, 66, 50, 78, 63, 70, 55, 82, 64, 74]

export function SocConsole({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border border-white/10 bg-ink-900/80 font-mono text-[0.72rem] text-slate-300 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.8),0_0_0_1px_rgb(46_123_255/0.08)] backdrop-blur-xl',
        className,
      )}
      role="img"
      aria-label="Demonstration of the Metlamarc SOC Labs monitoring console using sanitized sample data"
    >
      {/* scan line */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-24 animate-scan bg-gradient-to-b from-transparent via-electric-400/[0.06] to-transparent" />

      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex gap-1.5">
            <span className="size-2.5 rounded-full bg-white/15" />
            <span className="size-2.5 rounded-full bg-white/15" />
            <span className="size-2.5 rounded-full bg-white/15" />
          </div>
          <span className="text-slate-400">soc-labs / overview</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded bg-warn-400/15 px-1.5 py-0.5 text-[0.62rem] font-medium tracking-wider text-warn-400">DEMO DATA</span>
          <span className="flex items-center gap-1.5 text-ok-400">
            <span className="size-1.5 animate-pulse-dot rounded-full bg-ok-400" />
            MONITORING
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px bg-white/5 sm:grid-cols-4">
        {[
          { k: 'EVENTS / 24H', v: '18,406', d: 'ingested' },
          { k: 'ALERTS', v: '37', d: '31 triaged' },
          { k: 'CRITICAL', v: '02', d: 'investigating', alert: true },
          { k: 'AGENTS', v: '24/24', d: 'reporting' },
        ].map((t) => (
          <div key={t.k} className="bg-ink-900 px-4 py-3.5">
            <p className="text-[0.6rem] tracking-wider text-slate-400">{t.k}</p>
            <p className={cn('mt-1.5 font-sans text-xl font-bold', t.alert ? 'text-alert-400' : 'text-white')}>{t.v}</p>
            <p className="mt-0.5 text-[0.62rem] text-slate-400">{t.d}</p>
          </div>
        ))}
      </div>

      {!compact ? (
        <div className="border-t border-white/5 px-4 pt-4 pb-3">
          <div className="flex items-center justify-between text-[0.62rem] tracking-wider text-slate-400">
            <span>EVENT VOLUME</span>
            <span>LAST 16H</span>
          </div>
          <div className="mt-3 flex h-16 items-end gap-1.5">
            {bars.map((h, i) => (
              <span
                key={i}
                className="flex-1 origin-bottom animate-bar rounded-sm bg-gradient-to-t from-electric-600/60 to-electric-400"
                style={{ height: `${h}%`, animationDelay: `${(i % 5) * 0.35}s` }}
              />
            ))}
          </div>
        </div>
      ) : null}

      <div className="border-t border-white/5">
        <div className="flex items-center justify-between px-4 pt-3 pb-2 text-[0.62rem] tracking-wider text-slate-400">
          <span>ALERT QUEUE</span>
          <span>AUTO-REFRESH</span>
        </div>
        <div className={cn('relative overflow-hidden', compact ? 'h-36' : 'h-44')}>
          <ul className="animate-feed">
            {[...alerts, ...alerts].map((a, i) => (
              <li key={i} className="flex items-center gap-3 border-t border-white/[0.04] px-4 py-2.5">
                <span className={cn('w-11 shrink-0 rounded px-1.5 py-0.5 text-center text-[0.6rem] font-medium uppercase ring-1', sevStyle[a.sev])}>
                  {a.sev}
                </span>
                <span className="flex-1 truncate text-slate-300">{a.rule}</span>
                <span className="hidden shrink-0 text-slate-500 sm:inline">{a.host}</span>
                <span className="shrink-0 text-slate-500">{a.time}</span>
              </li>
            ))}
          </ul>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-ink-900 to-transparent" />
        </div>
      </div>
    </div>
  )
}
