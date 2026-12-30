// Alle communicatie met de database loopt via de dartapp_*-functies. Geen
// rechtstreekse tabeltoegang, geen Supabase-accounts.
import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_KEY } from './config.js'

// AI-coach (edge function 'coach'): stuurt een samenvatting van je cijfers, krijgt een analyse terug.
export async function askCoach(context, question = '') {
  let res
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/coach`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY }, body: JSON.stringify({ token: getToken(), context, question }) })
  } catch { throw new Error('Geen verbinding. Probeer het later opnieuw.') }
  const out = await res.json().catch(() => ({}))
  if (!res.ok || out.error) throw new Error(out.error || `De coach gaf een fout (${res.status}).`)
  return out
}

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
})

const TOKEN = 'dartapp.token', USER = 'dartapp.user'
export const getToken = () => localStorage.getItem(TOKEN)
export const getUser = () => { try { return JSON.parse(localStorage.getItem(USER)) } catch { return null } }
export function setSession({ token, user }) { localStorage.setItem(TOKEN, token); localStorage.setItem(USER, JSON.stringify(user)) }
export function clearSession() { localStorage.removeItem(TOKEN); localStorage.removeItem(USER) }

async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args)
  if (error) {
    const err = new Error(error.message || 'Er ging iets mis.')
    err.network = !error.code && /fetch|network|failed/i.test(error.message || '')
    err.conflict = error.message === 'conflict'
    if (/uitgelogd/i.test(error.message || '')) { clearSession(); window.dispatchEvent(new Event('dartapp:logout')) }
    throw err
  }
  return data
}
const t = () => ({ p_token: getToken() })

export const api = {
  register: (username, password, displayName) => rpc('dartapp_register', { p_username: username, p_password: password, p_display_name: displayName }),
  login: (username, password) => rpc('dartapp_login', { p_username: username, p_password: password }),
  logout: () => rpc('dartapp_logout', t()).catch(() => {}),
  syncGame: (game, turns) => rpc('dartapp_sync_game', { ...t(), p_game: game, p_turns: turns }),
  deleteGame: id => rpc('dartapp_delete_game', { ...t(), p_game_id: id }),
  getData: () => rpc('dartapp_get_data', t()),
  importData: payload => rpc('dartapp_import', { ...t(), p_payload: payload }),
  deleteMyData: password => rpc('dartapp_delete_my_data', { ...t(), p_password: password }),
  deleteAccount: password => rpc('dartapp_delete_account', { ...t(), p_password: password }),
  // Online wedstrijd (zie supabase/004_online.sql)
  onlineCreate: config => rpc('dartapp_online_create', { ...t(), p_config: config }),
  onlineJoin: code => rpc('dartapp_online_join', { ...t(), p_code: code }),
  onlineState: id => rpc('dartapp_online_state', { ...t(), p_id: id }),
  onlineMove: (id, version, inputs, finished = false) => rpc('dartapp_online_move', { ...t(), p_id: id, p_version: version, p_inputs: inputs, p_finished: finished }),
  onlineLeave: id => rpc('dartapp_online_leave', { ...t(), p_id: id }),
}
