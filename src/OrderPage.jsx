import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import { CATS, PHONE, formatDate, money, priceLabel, cutoffLabel } from './lib'
import './App.css'

// Public page for a buyer: /?o=<order code>. No login; the code is the key.
export default function OrderPage({ code }) {
  const [form, setForm] = useState(null)
  const [qty, setQty] = useState({})      // item_id -> string
  const [note, setNote] = useState('')
  const [state, setState] = useState('loading') // loading | ready | saving | error
  const [msg, setMsg] = useState('')
  const [justSaved, setJustSaved] = useState(false)

  async function load() {
    const { data, error } = await supabase.rpc('get_order_form', { p_code: code })
    if (error) { setState('error'); setMsg(error.message); return }
    setForm(data)
    const q = {}
    for (const l of data?.order?.lines || []) q[l.item_id] = String(Number(l.qty))
    setQty(q)
    setNote(data?.order?.note || '')
    setState('ready')
  }

  useEffect(() => { load() }, [code])

  async function submit() {
    const lines = Object.entries(qty)
      .map(([item_id, v]) => ({ item_id, qty: Number(v) }))
      .filter(l => l.qty > 0)
    if (!lines.length && !form?.order) { setMsg('Enter a quantity for at least one item.'); return }
    if (!lines.length && !window.confirm('Remove all items and cancel this order?')) return
    setState('saving'); setMsg('')
    const { data, error } = await supabase.rpc('submit_order', { p_code: code, p_lines: lines, p_note: note || null })
    if (error) { setState('ready'); setMsg('Something went wrong: ' + error.message + ' — please call ' + PHONE); return }
    if (data?.error === 'closed') { setMsg('Ordering for this week has closed. Please call ' + PHONE + '.'); await load(); return }
    if (data?.error) { setState('ready'); setMsg('That didn\'t go through (' + data.error + '). Please call ' + PHONE + '.'); return }
    await load()
    setJustSaved(data?.cancelled ? 'cancelled' : 'saved')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (state === 'loading') return <div className="app"><div className="empty">Loading...</div></div>

  if (state === 'error' || form?.error === 'not_found') {
    return (
      <div className="app order-page">
        <Header />
        <div className="panel">
          <p>This ordering link isn't working. Please reply to the availability email or call {PHONE}.</p>
        </div>
      </div>
    )
  }

  const week = form.week
  const items = form.items || []
  const open = !!week?.open
  const total = items.reduce((s, it) => s + (Number(qty[it.id]) || 0) * (Number(it.price) || 0), 0)
  const priceById = Object.fromEntries((form.order?.lines || []).map(l => [l.item_id, l.price_each]))

  return (
    <div className="app order-page">
      <Header />
      <div className="panel">
        <div className="order-who">{form.account.name}</div>
        {!week ? (
          <p className="muted">There's no availability list out right now. Watch your email for the next one.</p>
        ) : (
          <>
            <div className="order-week">Delivery week of {formatDate(week.week_of)}</div>
            {open
              ? <div className="order-cutoff">Order or change by <b>{cutoffLabel(week.cutoff_at)}</b> · delivery {form.account.delivery_day || 'Tuesday'}</div>
              : <div className="order-cutoff closed">Ordering closed {cutoffLabel(week.cutoff_at)}. For changes call {PHONE}.</div>}
          </>
        )}
        {justSaved === 'saved' && (
          <div className="order-ok">✓ Order received{form.order?.updated_at ? ' (' + new Date(form.order.updated_at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) + ')' : ''}. You can change it with this same link until the cutoff.</div>
        )}
        {justSaved === 'cancelled' && <div className="order-ok">Your order for this week was cancelled.</div>}
        {form.order && !justSaved && open && <div className="order-ok subtle">You've already ordered for this week. Change anything below and press Update order.</div>}
      </div>

      {week && (open ? (
        <div className="panel">
          {CATS.filter(c => items.some(i => i.cat === c)).map(cat => (
            <div key={cat}>
              <div className="section-head">{cat}</div>
              {items.filter(i => i.cat === cat).map(it => {
                const q = qty[it.id] || ''
                const line = (Number(q) || 0) * (Number(it.price) || 0)
                return (
                  <div key={it.id} className={q && Number(q) > 0 ? 'order-item on' : 'order-item'}>
                    <div className="oi-main">
                      <div className="oi-name">{it.name}</div>
                      <div className="oi-sub">{priceLabel(it.price, it.unit)}{it.note ? ' · ' + it.note : ''}</div>
                    </div>
                    <input className="oi-qty" type="number" inputMode="decimal" min="0" step="1" placeholder="0"
                      value={q} onChange={e => setQty(prev => ({ ...prev, [it.id]: e.target.value }))} />
                    <div className="oi-line">{line ? money(line) : ''}</div>
                  </div>
                )
              })}
            </div>
          ))}
          <div className="field" style={{ marginTop: '1rem' }}>
            <label>Notes for Steve (optional)</label>
            <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Substitutions OK? Delivery instructions?" />
          </div>
          <div className="order-total"><span>Estimated total</span><b>{money(total) || '$0.00'}</b></div>
          {msg && <div className="error">{msg}</div>}
          <button className="btn-green order-submit" onClick={submit} disabled={state === 'saving'}>
            {state === 'saving' ? 'Sending...' : form.order ? 'Update order' : 'Place order'}
          </button>
          <div className="muted small">Prices are per unit shown. Final invoice reflects what's delivered.</div>
        </div>
      ) : form.order ? (
        <div className="panel">
          <div className="panel-title" style={{ marginBottom: '0.5rem' }}>Your order</div>
          {(form.order.lines || []).map(l => {
            const it = items.find(i => i.id === l.item_id)
            return <div key={l.item_id} className="master-item"><span className="mi-name">{it ? it.name : l.item_id}</span><span>{Number(l.qty)} × {money(priceById[l.item_id])}</span></div>
          })}
          {form.order.note && <div className="muted" style={{ marginTop: 8 }}>Note: {form.order.note}</div>}
        </div>
      ) : null)}
    </div>
  )
}

function Header() {
  return (
    <header>
      <div className="logo">Twisted River Farm</div>
      <div className="subtitle">Wholesale order</div>
    </header>
  )
}
