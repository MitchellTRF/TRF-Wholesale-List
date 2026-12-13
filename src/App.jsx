import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from './supabase'
import './App.css'

import { CATS, formatDate, ymd, money, priceLabel, cutoffLabel, toLocalInput, fromLocalInput, num, APP_URL, PHONE } from './lib'
import Accounts from './Accounts'
import Orders from './Orders'

function genId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }

// Next Monday (or tomorrow's Monday if today is Sunday)
function defaultDate() {
  const d = new Date()
  const day = d.getDay()
  const diff = day === 0 ? 1 : 8 - day
  d.setDate(d.getDate() + diff)
  return ymd(d)
}

// ---------------------------------------------------------------- auth shell
export default function App() {
  const [session, setSession] = useState(undefined) // undefined = still checking
  const [isAdmin, setIsAdmin] = useState(null)
  const [settingPassword, setSettingPassword] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      // Arrived from a "reset password" email: ask for a new password first
      if (event === 'PASSWORD_RECOVERY') setSettingPassword(true)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) { setIsAdmin(null); return }
    supabase.rpc('is_admin').then(({ data, error }) => setIsAdmin(!error && data === true))
  }, [session])

  return (
    <div className="app">
      <header className="top">
        <div>
          <div className="logo">Twisted River Farm</div>
          <div className="subtitle">Wholesale Availability Builder</div>
        </div>
        {session && (
          <div className="header-btns">
            <button className="btn-outline sm" onClick={() => setSettingPassword(v => !v)}>Set password</button>
            <button className="btn-outline sm" onClick={() => supabase.auth.signOut()}>Sign out</button>
          </div>
        )}
      </header>

      {session === undefined ? <div className="empty">Loading...</div>
        : !session ? <Login />
        : settingPassword ? <SetPassword onDone={() => setSettingPassword(false)} />
        : isAdmin === null ? <div className="empty">Checking access...</div>
        : !isAdmin ? <div className="panel empty">This account isn't set up as an admin. (Run the admin step in migration 001.)</div>
        : <Builder />}
    </div>
  )
}

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr(''); setMsg('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setErr(error.message + ' — or use "Email me a sign-in link" below.')
    setBusy(false)
  }

  async function sendLink() {
    if (!email.trim()) { setErr('Enter your email first.'); return }
    setBusy(true); setErr(''); setMsg('')
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + window.location.pathname },
    })
    if (error) setErr(error.message)
    else setMsg('Check your email for a sign-in link. Open it on this device.')
    setBusy(false)
  }

  return (
    <form className="panel login" onSubmit={submit}>
      <div className="panel-title" style={{ marginBottom: '1rem' }}>Sign in</div>
      <div className="field"><label>Email</label>
        <input type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} />
      </div>
      <div className="field"><label>Password</label>
        <input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
      </div>
      {err && <div className="error">{err}</div>}
      {msg && <div className="ok-msg">{msg}</div>}
      <button className="btn-green" type="submit" disabled={busy}>{busy ? 'Working...' : 'Sign in'}</button>
      <button className="btn-outline wide" type="button" onClick={sendLink} disabled={busy}>Email me a sign-in link</button>
    </form>
  )
}

function SetPassword({ onDone }) {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (pw.length < 8) { setErr('Use at least 8 characters.'); return }
    if (pw !== pw2) { setErr("The two passwords don't match."); return }
    setBusy(true); setErr('')
    const { error } = await supabase.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) setErr(error.message)
    else onDone()
  }

  return (
    <form className="panel login" onSubmit={submit}>
      <div className="panel-title" style={{ marginBottom: '1rem' }}>Set a new password</div>
      <div className="field"><label>New password</label>
        <input type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} />
      </div>
      <div className="field"><label>Same again</label>
        <input type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} />
      </div>
      {err && <div className="error">{err}</div>}
      <button className="btn-green" type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save password'}</button>
      <button className="link-btn" type="button" onClick={onDone}>Skip for now</button>
    </form>
  )
}

// ---------------------------------------------------------------- main app
function Builder() {
  const [tab, setTab] = useState('weekly')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadErr, setLoadErr] = useState('')

  useEffect(() => { loadItems() }, [])

  async function loadItems() {
    setLoading(true)
    const { data, error } = await supabase.from('wholesale_items').select('*').order('cat').order('name')
    if (error) setLoadErr(error.message)
    else setItems(data || [])
    setLoading(false)
  }

  return (
    <>
      <div className="tabs">
        <button className={tab === 'weekly' ? 'tab active' : 'tab'} onClick={() => setTab('weekly')}>Weekly list</button>
        <button className={tab === 'orders' ? 'tab active' : 'tab'} onClick={() => setTab('orders')}>Orders</button>
        <button className={tab === 'accounts' ? 'tab active' : 'tab'} onClick={() => setTab('accounts')}>Accounts</button>
        <button className={tab === 'master' ? 'tab active' : 'tab'} onClick={() => setTab('master')}>Master list</button>
      </div>
      {loadErr && <div className="panel error">Couldn't load items: {loadErr}</div>}
      {tab === 'weekly' && <Weekly items={items.filter(i => i.active !== false)} loading={loading} />}
      {tab === 'orders' && <Orders />}
      {tab === 'accounts' && <Accounts />}
      {tab === 'master' && <Master items={items} setItems={setItems} loading={loading} />}
    </>
  )
}

// ---------------------------------------------------------------- weekly tab
function Weekly({ items, loading }) {
  const [weekDate, setWeekDate] = useState(defaultDate())
  const [week, setWeek] = useState(null)          // row from wholesale_weeks, or null if not started
  const [prevWeek, setPrevWeek] = useState(null)  // most recent earlier week
  const [prevChecked, setPrevChecked] = useState(new Set())
  const [selections, setSelections] = useState({}) // item_id -> {checked, price_override, note}
  const [weekLoading, setWeekLoading] = useState(true)
  const [saveState, setSaveState] = useState('') // '', 'saving', 'saved', 'error: ...'
  const [copied, setCopied] = useState(false)
  const timers = useRef({})
  const pending = useRef(0)

  const loadWeek = useCallback(async (date) => {
    setWeekLoading(true); setSaveState('')
    const [{ data: w }, { data: p }] = await Promise.all([
      supabase.from('wholesale_weeks').select('*').eq('week_of', date).maybeSingle(),
      supabase.from('wholesale_weeks').select('*').lt('week_of', date).order('week_of', { ascending: false }).limit(1).maybeSingle(),
    ])
    setWeek(w || null)
    setPrevWeek(p || null)

    const ids = [w?.id, p?.id].filter(Boolean)
    const sel = {}, prev = new Set()
    if (ids.length) {
      const { data: rows } = await supabase.from('wholesale_week_items').select('*').in('week_id', ids)
      for (const r of rows || []) {
        if (w && r.week_id === w.id) sel[r.item_id] = { checked: r.checked, price_override: r.price_override_num ?? '', note: r.note || '' }
        if (p && r.week_id === p.id && r.checked) prev.add(r.item_id)
      }
    }
    setSelections(sel)
    setPrevChecked(prev)
    setWeekLoading(false)
  }, [])

  useEffect(() => { if (weekDate) loadWeek(weekDate) }, [weekDate, loadWeek])

  // flush pending saves when leaving the page
  useEffect(() => {
    const warn = e => { if (pending.current > 0) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  async function startWeek() {
    setWeekLoading(true)
    const { error } = await supabase.rpc('start_week', { p_week_of: weekDate })
    if (error) { setSaveState('error: ' + error.message); setWeekLoading(false); return }
    await loadWeek(weekDate)
  }

  async function track(promise) {
    pending.current++; setSaveState('saving')
    const { error } = await promise
    pending.current--
    if (error) setSaveState('error: ' + error.message)
    else if (pending.current === 0) setSaveState('saved')
  }

  function saveRow(itemId, row) {
    return track(supabase.from('wholesale_week_items').upsert({
      week_id: week.id, item_id: itemId,
      checked: row.checked, price_override_num: num(row.price_override), note: row.note || null,
      updated_at: new Date().toISOString(),
    }))
  }

  function rowFor(id, prev = selections) {
    return prev[id] || { checked: false, price_override: '', note: '' }
  }

  function toggleItem(id, checked) {
    const row = { ...rowFor(id), checked }
    setSelections(prev => ({ ...prev, [id]: row }))
    saveRow(id, row)
  }

  function updateField(id, field, val) {
    const row = { ...rowFor(id), [field]: val }
    setSelections(prev => ({ ...prev, [id]: row }))
    clearTimeout(timers.current[id])
    timers.current[id] = setTimeout(() => saveRow(id, row), 600)
  }

  function updateCutoff(val) {
    const iso = fromLocalInput(val)
    if (!iso) return
    setWeek(w => ({ ...w, cutoff_at: iso }))
    track(supabase.from('wholesale_weeks').update({ cutoff_at: iso, updated_at: new Date().toISOString() }).eq('id', week.id))
  }

  async function markSent() {
    const sent_at = new Date().toISOString()
    await track(supabase.from('wholesale_weeks').update({ status: 'sent', sent_at }).eq('id', week.id))
    setWeek(w => ({ ...w, status: 'sent', sent_at }))
  }

  async function markDraft() {
    await track(supabase.from('wholesale_weeks').update({ status: 'draft', sent_at: null }).eq('id', week.id))
    setWeek(w => ({ ...w, status: 'draft', sent_at: null }))
  }

  const byId = Object.fromEntries(items.map(i => [i.id, i]))
  const selected = items.filter(it => selections[it.id]?.checked)
  const nowChecked = new Set(selected.map(i => i.id))
  const added = selected.filter(i => !prevChecked.has(i.id))
  const dropped = [...prevChecked].filter(id => !nowChecked.has(id)).map(id => byId[id]).filter(Boolean)
  const overrides = selected.filter(i => selections[i.id]?.price_override)
  const notes = selected.filter(i => selections[i.id]?.note)

  function buildPreview() {
    if (!selected.length) return null
    let out = 'TWISTED RIVER FARM\n'
    out += 'Wholesale Availability'
    if (weekDate) out += ' — Week of ' + formatDate(weekDate)
    out += '\n' + '─'.repeat(36) + '\n\n'
    CATS.forEach(cat => {
      const list = selected.filter(i => i.cat === cat)
      if (!list.length) return
      out += cat.toUpperCase() + '\n'
      list.forEach(it => {
        const s = selections[it.id]
        const price = num(s?.price_override) ?? it.price_num
        const note = s?.note || ''
        out += '  • ' + it.name
        if (price !== null && price !== undefined) out += ' — ' + priceLabel(price, it.unit)
        if (note) out += ' (' + note + ')'
        out += '\n'
      })
      out += '\n'
    })
    out += '─'.repeat(36) + '\n'
    out += 'ORDER ONLINE: ' + APP_URL + '?o=*|ORDERCODE|*\n'
    out += 'or reply to this email with quantities.\n'
    out += '****Order by ' + (cutoffLabel(week?.cutoff_at) || 'Sunday noon') + '. ****\n'
    out += '****Delivery Tuesday. ****\n'
    out += 'Questions? ' + PHONE + '\n'
    out += 'www.twistedriverfarm.com'
    return out
  }

  function copyText() {
    const text = buildPreview()
    if (!text) return
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  const preview = buildPreview()

  return (
    <div>
      <div className="panel">
        <div className="date-row">
          <div className="field">
            <label>Week of</label>
            <input type="date" value={weekDate} onChange={e => setWeekDate(e.target.value)} />
          </div>
          <div className="field">
            <label>Order cutoff</label>
            <input type="datetime-local" value={toLocalInput(week?.cutoff_at)} disabled={!week} onChange={e => updateCutoff(e.target.value)} />
          </div>
        </div>

        {week && (
          <div className="status-row">
            {week.status === 'sent'
              ? <span className="badge sent">Sent {week.sent_at ? new Date(week.sent_at).toLocaleDateString() : ''}</span>
              : <span className="badge draft">Draft</span>}
            <span className={saveState.startsWith('error') ? 'save-state error' : 'save-state'}>
              {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'All changes saved' : saveState}
            </span>
          </div>
        )}

        {loading || weekLoading ? <div className="empty">Loading...</div>
          : items.length === 0 ? <div className="empty">No items yet — add some in the Master List tab.</div>
          : !week ? (
            <div className="start-week">
              <p>No list saved for the week of {formatDate(weekDate)} yet.</p>
              <button className="btn-green" onClick={startWeek}>
                {prevWeek ? 'Start from week of ' + formatDate(prevWeek.week_of) : 'Start this week'}
              </button>
              {saveState.startsWith('error') && <div className="error">{saveState}</div>}
            </div>
          ) : (
            CATS.filter(c => items.some(i => i.cat === c)).map(cat => (
              <div key={cat}>
                <div className="section-head">{cat}</div>
                {items.filter(i => i.cat === cat).map(it => {
                  const sel = selections[it.id] || {}
                  return (
                    <div key={it.id} className={sel.checked ? 'week-item on' : 'week-item'}>
                      <input type="checkbox" checked={!!sel.checked} onChange={e => toggleItem(it.id, e.target.checked)} />
                      <span className="wi-name">{it.name}{it.unit ? <span className="wi-unit"> /{it.unit}</span> : null}</span>
                      <input className="wi-price" type="number" step="0.01" min="0" value={sel.price_override ?? ''}
                        title="Price this week only (blank = list price)"
                        placeholder={money(it.price_num) || '?'}
                        onChange={e => updateField(it.id, 'price_override', e.target.value)} />
                      <input className="wi-note" type="text" value={sel.note || ''} placeholder="note (optional)"
                        onChange={e => updateField(it.id, 'note', e.target.value)} />
                    </div>
                  )
                })}
              </div>
            ))
          )}
      </div>

      {week && (
        <div className="panel">
          <div className="panel-header">
            <span className="panel-title">Changes since {prevWeek ? 'week of ' + formatDate(prevWeek.week_of) : 'last week'}</span>
          </div>
          {!prevWeek ? <div className="muted">No earlier week saved yet — next week this will show what changed.</div> : (
            <div className="diff">
              <div><span className="diff-label add">Added ({added.length})</span>{added.length ? added.map(i => i.name).join(', ') : '—'}</div>
              <div><span className="diff-label drop">Dropped ({dropped.length})</span>{dropped.length ? dropped.map(i => i.name).join(', ') : '—'}</div>
              {overrides.length > 0 && (
                <div><span className="diff-label over">Price overrides ({overrides.length})</span>
                  {overrides.map(i => i.name + ' ' + money(selections[i.id].price_override) + ' (list ' + money(i.price_num) + ')').join(', ')}</div>
              )}
              {notes.length > 0 && (
                <div><span className="diff-label note">Notes going out ({notes.length})</span>
                  {notes.map(i => i.name + ': ' + selections[i.id].note).join(' · ')}</div>
              )}
            </div>
          )}
        </div>
      )}

      {week && (
        <div className="panel">
          <div className="panel-header">
            <span className="panel-title">Preview</span>
            <span className="badge">{selected.length} selected</span>
          </div>
          <pre className="preview">{preview || 'Select items above to generate your list...'}</pre>
          <button className={copied ? 'copy-btn copied' : 'copy-btn'} onClick={copyText}>
            {copied ? 'Copied!' : 'Copy to clipboard'}
          </button>
          {week.status === 'sent'
            ? <button className="link-btn" onClick={markDraft}>Undo “sent”</button>
            : <button className="btn-outline wide" onClick={markSent} disabled={!selected.length}>Mark sent &amp; open online ordering</button>}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- master tab
function Master({ items, setItems, loading }) {
  const [editingId, setEditingId] = useState(null)
  const [editFields, setEditFields] = useState({})
  const [newCat, setNewCat] = useState('Greens')
  const [newName, setNewName] = useState('')
  const [newPrice, setNewPrice] = useState('')
  const [newUnit, setNewUnit] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [err, setErr] = useState('')

  const active = items.filter(i => i.active !== false)
  const archived = items.filter(i => i.active === false)

  async function addItem() {
    if (!newName.trim()) return
    const p = num(newPrice)
    const item = { id: genId(), cat: newCat, name: newName.trim(), price: p === null ? '' : money(p), price_num: p, unit: newUnit.trim() || null, sort_order: 0, active: true }
    const { error } = await supabase.from('wholesale_items').insert(item)
    if (error) { setErr(error.message); return }
    setErr('')
    setItems(prev => [...prev, item])
    setNewName(''); setNewPrice(''); setNewUnit('')
  }

  async function setActive(id, value) {
    const { error } = await supabase.from('wholesale_items').update({ active: value }).eq('id', id)
    if (error) { setErr(error.message); return }
    setItems(prev => prev.map(i => i.id === id ? { ...i, active: value } : i))
  }

  async function saveEdit(id) {
    const f = editFields[id]
    if (!f) return
    const p = num(f.price)
    const updates = { cat: f.cat, name: f.name || items.find(i => i.id === id).name, price: p === null ? '' : money(p), price_num: p, unit: f.unit?.trim() || null }
    const { error } = await supabase.from('wholesale_items').update(updates).eq('id', id)
    if (error) { setErr(error.message); return }
    setItems(prev => prev.map(i => i.id === id ? { ...i, ...updates } : i))
    setEditingId(null)
  }

  function startEdit(item) {
    if (editingId === item.id) { setEditingId(null); return }
    setEditFields(prev => ({ ...prev, [item.id]: { cat: item.cat, name: item.name, price: item.price_num ?? '', unit: item.unit || '' } }))
    setEditingId(item.id)
  }

  function updateEditField(id, field, val) {
    setEditFields(prev => ({ ...prev, [id]: { ...prev[id], [field]: val } }))
  }

  return (
    <div>
      <div className="panel">
        <div className="panel-title" style={{ marginBottom: '1rem' }}>Add item</div>
        <div className="add-row">
          <div className="field">
            <label>Category</label>
            <select value={newCat} onChange={e => setNewCat(e.target.value)}>
              {CATS.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="field grow">
            <label>Item name</label>
            <input type="text" value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => e.key === 'Enter' && addItem()} placeholder="e.g. Asparagus" />
          </div>
          <div className="field short">
            <label>Price</label>
            <input type="number" step="0.01" min="0" value={newPrice} onChange={e => setNewPrice(e.target.value)} placeholder="4.00" />
          </div>
          <div className="field short">
            <label>Unit</label>
            <input type="text" value={newUnit} onChange={e => setNewUnit(e.target.value)} placeholder="bunch" />
          </div>
          <button className="btn-green" onClick={addItem}>+ Add</button>
        </div>
        {err && <div className="error">{err}</div>}
      </div>

      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">All items</span>
          <span className="badge">{active.length} items</span>
        </div>
        {loading ? <div className="empty">Loading...</div> : active.length === 0 ? (
          <div className="empty">No items yet.</div>
        ) : (
          CATS.filter(c => active.some(i => i.cat === c)).map(cat => (
            <div key={cat}>
              <div className="section-head">{cat}</div>
              {active.filter(i => i.cat === cat).map(it => editingId === it.id ? (
                <div key={it.id} className="edit-row">
                  <div className="field">
                    <label>Category</label>
                    <select value={editFields[it.id]?.cat} onChange={e => updateEditField(it.id, 'cat', e.target.value)}>
                      {CATS.map(c => <option key={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="field grow">
                    <label>Name</label>
                    <input type="text" value={editFields[it.id]?.name} onChange={e => updateEditField(it.id, 'name', e.target.value)} />
                  </div>
                  <div className="field short">
                    <label>Price</label>
                    <input type="number" step="0.01" min="0" value={editFields[it.id]?.price} onChange={e => updateEditField(it.id, 'price', e.target.value)} />
                  </div>
                  <div className="field short">
                    <label>Unit</label>
                    <input type="text" value={editFields[it.id]?.unit} onChange={e => updateEditField(it.id, 'unit', e.target.value)} />
                  </div>
                  <button className="btn-green" onClick={() => saveEdit(it.id)}>Save</button>
                  <button className="btn-outline" onClick={() => setEditingId(null)}>Cancel</button>
                </div>
              ) : (
                <div key={it.id} className="master-item">
                  <span className="mi-name">{it.name}</span>
                  <span className={it.price_num == null || !it.unit ? 'mi-price warn' : 'mi-price'} title={it.price_num == null ? 'No number price yet' : !it.unit ? 'No unit' : ''}>
                    {it.price_num != null ? priceLabel(it.price_num, it.unit) : (it.price || 'no price') + ' ⚠'}{it.price_num != null && !it.unit ? ' ⚠' : ''}
                  </span>
                  <button className="btn-outline sm" onClick={() => startEdit(it)}>Edit</button>
                  <button className="btn-danger" title="Archive (can be restored)" onClick={() => setActive(it.id, false)}>×</button>
                </div>
              ))}
            </div>
          ))
        )}
      </div>

      {archived.length > 0 && (
        <div className="panel">
          <button className="link-btn" onClick={() => setShowArchived(s => !s)}>
            {showArchived ? 'Hide' : 'Show'} archived items ({archived.length})
          </button>
          {showArchived && archived.map(it => (
            <div key={it.id} className="master-item archived">
              <span className="mi-name">{it.name}</span>
              <span className="mi-price">{priceLabel(it.price_num, it.unit) || it.price}</span>
              <button className="btn-outline sm" onClick={() => setActive(it.id, true)}>Restore</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
