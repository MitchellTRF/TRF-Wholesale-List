import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import { CATS, formatDate, money, cutoffLabel } from './lib'

// Harvest/pack totals across accounts, and a pack list per account, for one week.
export default function Orders() {
  const [weeks, setWeeks] = useState([])
  const [weekId, setWeekId] = useState('')
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from('wholesale_weeks').select('*').order('week_of', { ascending: false }).limit(30)
      if (error) { setErr(error.message); setLoading(false); return }
      setWeeks(data || [])
      const firstSent = (data || []).find(w => w.status === 'sent') || (data || [])[0]
      if (firstSent) setWeekId(firstSent.id); else setLoading(false)
    })()
  }, [])

  useEffect(() => { if (weekId) load(weekId) }, [weekId])

  async function load(id) {
    setLoading(true)
    const { data, error } = await supabase.from('wholesale_orders')
      .select('id, note, submitted_at, updated_at, account:wholesale_accounts(name, delivery_day, contact_name, phone), lines:wholesale_order_lines(qty, price_each, item:wholesale_items(id, cat, name, unit))')
      .eq('week_id', id)
    if (error) setErr(error.message)
    else setOrders((data || []).sort((a, b) => a.account.name.localeCompare(b.account.name)))
    setLoading(false)
  }

  const week = weeks.find(w => w.id === weekId)

  // totals by item
  const totals = {}
  for (const o of orders) for (const l of o.lines) {
    const k = l.item.id
    totals[k] = totals[k] || { item: l.item, qty: 0, value: 0, who: [] }
    totals[k].qty += Number(l.qty)
    totals[k].value += Number(l.qty) * Number(l.price_each || 0)
    totals[k].who.push(o.account.name + ' ' + Number(l.qty))
  }
  const totalRows = Object.values(totals).sort((a, b) => CATS.indexOf(a.item.cat) - CATS.indexOf(b.item.cat) || a.item.name.localeCompare(b.item.name))
  const grand = totalRows.reduce((s, r) => s + r.value, 0)

  return (
    <div>
      <div className="panel no-print">
        <div className="date-row">
          <div className="field">
            <label>Delivery week</label>
            <select value={weekId} onChange={e => setWeekId(e.target.value)}>
              {weeks.map(w => <option key={w.id} value={w.id}>{formatDate(w.week_of)}{w.status === 'sent' ? '' : ' (draft)'}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Cutoff</label>
            <div className="static">{week ? cutoffLabel(week.cutoff_at) + (new Date(week.cutoff_at) > new Date() ? ' (open)' : ' (closed)') : '—'}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-outline" onClick={() => load(weekId)}>Refresh</button>
          <button className="btn-outline" onClick={() => window.print()}>Print harvest + pack lists</button>
        </div>
        {err && <div className="error">{err}</div>}
      </div>

      {loading ? <div className="empty">Loading...</div> : !week ? <div className="panel empty">No weeks saved yet.</div> : orders.length === 0 ? (
        <div className="panel empty">No orders for the week of {formatDate(week.week_of)} yet.</div>
      ) : (
        <>
          <div className="panel print-block">
            <div className="panel-header">
              <span className="panel-title">Harvest / pack totals — week of {formatDate(week.week_of)}</span>
              <span className="badge">{orders.length} orders · {money(grand)}</span>
            </div>
            {totalRows.map(r => (
              <div key={r.item.id} className="tot-row">
                <span className="tot-qty">{r.qty}</span>
                <span className="tot-name">{r.item.name}{r.item.unit ? ' (' + r.item.unit + ')' : ''}</span>
                <span className="tot-who">{r.who.join(', ')}</span>
              </div>
            ))}
          </div>

          {orders.map(o => {
            const sum = o.lines.reduce((s, l) => s + Number(l.qty) * Number(l.price_each || 0), 0)
            return (
              <div key={o.id} className="panel print-block page-break">
                <div className="panel-header">
                  <span className="panel-title">{o.account.name}</span>
                  <span className="muted small">{o.account.delivery_day} · ordered {new Date(o.updated_at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                </div>
                {o.lines.sort((a, b) => a.item.name.localeCompare(b.item.name)).map(l => (
                  <div key={l.item.id} className="pack-row">
                    <span className="pack-box">☐</span>
                    <span className="tot-qty">{Number(l.qty)}</span>
                    <span className="tot-name">{l.item.name}{l.item.unit ? ' (' + l.item.unit + ')' : ''}</span>
                    <span className="pack-price">{money(l.price_each)}</span>
                    <span className="pack-price">{money(Number(l.qty) * Number(l.price_each || 0))}</span>
                  </div>
                ))}
                {o.note && <div className="pack-note">Note: {o.note}</div>}
                <div className="order-total"><span>Total</span><b>{money(sum)}</b></div>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
