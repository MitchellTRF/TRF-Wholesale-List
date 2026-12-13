export const CATS = ['Greens', 'Herbs', 'Vegetables', 'Roots', 'Fruit']
export const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
export const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
export const PHONE = '641-903-1942'

// Base address of the app, e.g. https://mitchelltrf.github.io/TRF-Wholesale-List/
export const APP_URL = window.location.origin + window.location.pathname.replace(/index\.html$/, '')

export function orderLink(code) { return APP_URL + '?o=' + code }

export function formatDate(s) {
  if (!s) return ''
  const [y, m, d] = s.split('-').map(Number)
  return MONTHS[m - 1] + ' ' + d + ', ' + y
}

// Local-date YYYY-MM-DD (toISOString would shift to UTC and can land on the wrong day at night)
export function ymd(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

export function money(n) {
  if (n === null || n === undefined || n === '' || isNaN(Number(n))) return ''
  return '$' + Number(n).toFixed(2)
}

export function priceLabel(price, unit) {
  const m = money(price)
  if (!m) return ''
  return m + (unit ? '/' + unit : '')
}

// "Sunday, Dec 13 at noon" / "Sunday, Dec 13 at 3:30 PM"
export function cutoffLabel(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const h = d.getHours(), min = d.getMinutes()
  const time = h === 12 && min === 0 ? 'noon'
    : d.toLocaleTimeString([], { hour: 'numeric', minute: min ? '2-digit' : undefined })
  return DAYS[d.getDay()] + ', ' + MONTHS[d.getMonth()] + ' ' + d.getDate() + ' at ' + time
}

// For <input type="datetime-local">
export function toLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return ymd(d) + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
}

export function fromLocalInput(v) {
  return v ? new Date(v).toISOString() : null
}

export function num(v) {
  if (v === '' || v === null || v === undefined) return null
  const n = Number(String(v).replace(/[^0-9.]/g, ''))
  return isNaN(n) ? null : n
}
