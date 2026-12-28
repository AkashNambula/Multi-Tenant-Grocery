import { configureStore, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { dataKey, loadDatabase, loadSessions, readDatabase, saveDatabase, saveSessions, type Sessions } from '../services/persistence'
import type { Database, Session } from '../types/domain'

const dataSlice = createSlice({
  name: 'demo',
  initialState: { db: loadDatabase(), sessions: loadSessions(), notice: '' },
  reducers: {
    replaceDatabase: (state, action: PayloadAction<Database>) => { state.db = action.payload },
    setSession: (state, action: PayloadAction<{ key: string; session?: Session }>) => {
      if (action.payload.session) state.sessions[action.payload.key] = action.payload.session
      else delete state.sessions[action.payload.key]
    },
    notify: (state, action: PayloadAction<string>) => { state.notice = action.payload },
  },
})
export const { replaceDatabase, setSession, notify } = dataSlice.actions
export const store = configureStore({ reducer: dataSlice.reducer })
export type RootState = ReturnType<typeof store.getState>
let previousSessions: Sessions = store.getState().sessions
store.subscribe(() => {
  const sessions = store.getState().sessions
  if (sessions !== previousSessions) {
    saveSessions(sessions, previousSessions)
    previousSessions = sessions
  }
})

window.addEventListener('storage', event => {
  if (event.key === dataKey || event.key === null) store.dispatch(replaceDatabase(loadDatabase()))
})

export function transact(change: (db: Database) => string | void): string {
  const draft = structuredClone(readDatabase() ?? store.getState().db)
  const problem = change(draft)
  if (problem) return problem
  try { saveDatabase(draft) } catch { return 'Browser storage is unavailable or full. Try a smaller image or free some space.' }
  store.dispatch(replaceDatabase(draft))
  return ''
}
