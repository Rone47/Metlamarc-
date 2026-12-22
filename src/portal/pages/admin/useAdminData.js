import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/apiClient'

async function fetchAll() {
  const [clientsRes, projectsRes, invoicesRes, quotesRes, leadsRes, ticketsRes, activityRes, monitorsRes, sourcingRes] = await Promise.all([
    api.from('clients').select('*').order('company_name'),
    api.from('projects').select('*').order('created_at', { ascending: false }),
    api.from('invoices').select('*').order('due_date', { ascending: true }),
    api.from('quotes').select('*').order('created_at', { ascending: false }),
    api.from('leads').select('*').order('created_at', { ascending: false }).limit(500),
    api.from('tickets').select('*, clients(company_name)').order('last_message_at', { ascending: false }).limit(500),
    api.from('audit_log').select('*').order('occurred_at', { ascending: false }).limit(12),
    api.from('monitors').select('*').order('name'),
    api.from('sourcing_requests').select('*').order('created_at', { ascending: false }).limit(500),
  ])

  const firstError = clientsRes.error || projectsRes.error || invoicesRes.error
  if (firstError) return { error: firstError.message }

  return {
    clients: clientsRes.data || [],
    projects: projectsRes.data || [],
    invoices: invoicesRes.data || [],
    quotes: quotesRes.error ? [] : quotesRes.data || [],
    quotesUnavailable: Boolean(quotesRes.error),
    leads: leadsRes.error ? [] : leadsRes.data || [],
    leadsUnavailable: Boolean(leadsRes.error),
    tickets: ticketsRes.error ? [] : ticketsRes.data || [],
    activity: activityRes.error ? [] : activityRes.data || [],
    monitors: monitorsRes.error ? [] : monitorsRes.data || [],
    sourcing: sourcingRes.error ? [] : sourcingRes.data || [],
  }
}

export function useAdminData() {
  const [clients, setClients] = useState([])
  const [projects, setProjects] = useState([])
  const [invoices, setInvoices] = useState([])
  const [quotes, setQuotes] = useState([])
  const [quotesUnavailable, setQuotesUnavailable] = useState(false)
  const [leads, setLeads] = useState([])
  const [leadsUnavailable, setLeadsUnavailable] = useState(false)
  const [tickets, setTickets] = useState([])
  const [activity, setActivity] = useState([])
  const [monitors, setMonitors] = useState([])
  const [sourcing, setSourcing] = useState([])
  const [updatedAt, setUpdatedAt] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const applyResult = (result, setLoadingFalse) => {
    if (result.error) {
      setError(result.error)
    } else {
      setError(null)
      setClients(result.clients)
      setProjects(result.projects)
      setInvoices(result.invoices)
      setQuotes(result.quotes)
      setQuotesUnavailable(result.quotesUnavailable)
      setLeads(result.leads)
      setLeadsUnavailable(result.leadsUnavailable)
      setTickets(result.tickets)
      setActivity(result.activity)
      setMonitors(result.monitors)
      setSourcing(result.sourcing)
      setUpdatedAt(new Date())
    }
    if (setLoadingFalse) setLoading(false)
  }

  const refresh = useCallback(async () => {
    const result = await fetchAll()
    applyResult(result, false)
  }, [])

  useEffect(() => {
    let isMounted = true

    async function load() {
      const result = await fetchAll()
      if (!isMounted) return
      applyResult(result, true)
    }

    load()
    return () => {
      isMounted = false
    }
  }, [])

  return { clients, projects, invoices, quotes, quotesUnavailable, leads, leadsUnavailable, tickets, activity, monitors, sourcing, updatedAt, loading, error, refresh }
}
