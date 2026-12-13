import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = 'https://xorcvmiubamxwubjaeyc.supabase.co'
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhvcmN2bWl1YmFteHd1YmphZXljIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI5NzM1NzMsImV4cCI6MjA4ODU0OTU3M30.gcNF8sRC1VmURUaSEAo8LZttR7jh6a7o5ACrT6umTBo'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
