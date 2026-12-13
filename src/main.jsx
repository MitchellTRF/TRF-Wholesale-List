import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import OrderPage from './OrderPage'

// Buyers arrive with ?o=<order code>; everyone else gets the admin app.
const code = new URLSearchParams(window.location.search).get('o')

ReactDOM.createRoot(document.getElementById('root')).render(
  code ? <OrderPage code={code} /> : <App />
)
