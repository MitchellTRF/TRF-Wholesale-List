import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import { DAYS, orderLink } from './lib'

const BLANK = { name: '', contact_name: '', email: '', phone: '', delivery_day: 'Tuesday', notes: '' }

export default function Accounts() {
  const [accounts, setAccounts] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(BLANK)
  const [editing, setEditing] = useState(null) // account id
  const [edit, setEdit] = useState(BLANK)
  const [copied, setCopied] = useState('')
  const [err, setErr] = useState('')
  const [showArchived, setShowArchived] = useState(false)

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const { data, error } = await supabase.from('wholesale_accounts').select('*').order('name')
    if (error) setErr(error.message); else setAccounts(data || [])
    setLoading(false)
  }

  async function add() {
    if (!form.name.trim()) { setErr('Name is required.'); return }
    const row = clean(form)
    const { data, error } = await supabase.from('wholesale_accounts').insert(row).select().single()
    if (error) { setErr(error.message); return }
    setErr(''); setForm(BLANK)
    setAccounts(prev => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)))
  }

  async function save(id) {
    const row = clean(edit)
    const { error } = await supabase.from('wholesale_accounts').update(row).eq('id', id)
    if (error) { setErr(error.message); return }
    setAccounts(prev => prev.map(a => a.id === id ? { ...a, ...row } : a))
    setEditing(null)
  }

  async function setActive(id, active) {
    const { error } = await supabase.from('wholesale_accounts').update({ active }).eq('id', id)
    if (error) { setErr(error.message); return }
    setAccounts(prev => prev.map(a => a.id === id ? { ...a, active } : a))
  }

  async function newCode(a) {
    if (!window.confirm('Make a new ordering link for ' + a.name + '? Their old link will stop working, and you must update their Mailchimp ORDERCODE.')) return
    const code = Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 8)
    const { error } = await supabase.from('wholesale_accounts').update({ order_code: code }).eq('id', a.id)
    if (error) { setErr(error.message); return }
    setAccounts(prev => prev.map(x => x.id === a.id ? { ...x, order_code: code } : x))
  }

  function copy(text, key) {
    navigator.clipboard.writeText(text).then(() => { setCopied(key); setTimeout(() => setCopied(''), 1500) })
  }

  const active = accounts.filter(a => a.active)
  const archived = accounts.filter(a => !a.active)

  return (
    <div>
      <div className="panel">
        <div className="panel-title" style={{ marginBottom: '1rem' }}>Add account</div>
        <AccountFields f={form} set={setForm} />
        <button className="btn-green" style={{ marginTop: 10 }} onClick={add}>+ Add account</button>
        {err && <div className="error">{err}</div>}
      </div>

      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">Accounts</span>
          <span className="badge">{active.length}</span>
        </div>
        {loading ? <div className="empty">Loading...</div> : active.length === 0 ? <div className="empty">No accounts yet.</div> :
          active.map(a => editing === a.id ? (
            <div key={a.id} className="edit-row col">
              <AccountFields f={edit} set={setEdit} />
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn-green" onClick={() => save(a.id)}>Save</button>
                <button className="btn-outline" onClick={() => setEditing(null)}>Cancel</button>
                <button className="link-btn" onClick={() => newCode(a)}>New link</button>
              </div>
            </div>
          ) : (
            <div key={a.id} className="acct-row">
              <div className="acct-main">
                <div className="acct-name">{a.name}</div>
                <div className="acct-sub">
                  {[a.contact_name, a.email, a.phone].filter(Boolean).join(' · ') || <span className="warn">no contact info</span>}
                  {' · '}{a.delivery_day}
                </div>
                <div className="acct-code">Mailchimp ORDERCODE: <code>{a.order_code}</code>
                  <button className="link-btn" onClick={() => copy(a.order_code, 'c' + a.id)}>{copied === 'c' + a.id ? 'Copied' : 'Copy code'}</button>
                  <button className="link-btn" onClick={() => copy(orderLink(a.order_code), 'l' + a.id)}>{copied === 'l' + a.id ? 'Copied' : 'Copy link'}</button>
                  <a className="link-btn" href={orderLink(a.order_code)} target="_blank" rel="noreferrer">Open</a>
                </div>
              </div>
              <button className="btn-outline sm" onClick={() => { setEditing(a.id); setEdit({ ...BLANK, ...strip(a) }) }}>Edit</button>
              <button className="btn-danger" title="Archive (can be restored)" onClick={() => setActive(a.id, false)}>×</button>
            </div>
          ))}
      </div>

      <div className="panel muted small">
        <b>Mailchimp:</b> each buyer's contact needs their code in a merge field named <code>ORDERCODE</code>
        (Audience → Settings → Audience fields, add a text field with tag ORDERCODE; then paste the code on each wholesale contact).
        The weekly list's "Order online" link uses <code>*|ORDERCODE|*</code> so every buyer gets their own link.
      </div>

      {archived.length > 0 && (
        <div className="panel">
          <button className="link-btn" onClick={() => setShowArchived(s => !s)}>{showArchived ? 'Hide' : 'Show'} archived accounts ({archived.length})</button>
          {showArchived && archived.map(a => (
            <div key={a.id} className="master-item archived">
              <span className="mi-name">{a.name}</span>
              <button className="btn-outline sm" onClick={() => setActive(a.id, true)}>Restore</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function AccountFields({ f, set }) {
  const u = (k) => (e) => set(prev => ({ ...prev, [k]: e.target.value }))
  return (
    <div className="acct-fields">
      <div className="field"><label>Business name</label><input value={f.name} onChange={u('name')} placeholder="e.g. Brew 421" /></div>
      <div className="field"><label>Contact</label><input value={f.contact_name || ''} onChange={u('contact_name')} placeholder="Chef / buyer name" /></div>
      <div className="field"><label>Ordering email</label><input type="email" value={f.email || ''} onChange={u('email')} /></div>
      <div className="field"><label>Phone</label><input value={f.phone || ''} onChange={u('phone')} /></div>
      <div className="field"><label>Delivery day</label>
        <select value={f.delivery_day} onChange={u('delivery_day')}>{DAYS.map(d => <option key={d}>{d}</option>)}</select>
      </div>
      <div className="field grow2"><label>Notes</label><input value={f.notes || ''} onChange={u('notes')} placeholder="Back door, invoice terms..." /></div>
    </div>
  )
}

function clean(f) {
  return {
    name: f.name.trim(), contact_name: f.contact_name?.trim() || null, email: f.email?.trim() || null,
    phone: f.phone?.trim() || null, delivery_day: f.delivery_day || 'Tuesday', notes: f.notes?.trim() || null,
  }
}
function strip(a) {
  return { name: a.name, contact_name: a.contact_name || '', email: a.email || '', phone: a.phone || '', delivery_day: a.delivery_day, notes: a.notes || '' }
}
