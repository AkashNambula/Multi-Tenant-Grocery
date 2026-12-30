import { configureStore, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Database, Session } from '../types/domain'

export type NoticeTone = 'default' | 'cart-success' | 'error'
type Notice = { message: string; tone: NoticeTone }
export const emptyDatabase: Database = {
  tenants: [], categories: [], products: [], customers: [], orders: [], stock: [],
  carts: {}, superSettings: { name: 'DailyBasket', email: '' },
}
type Workspace = { key: string; ready: boolean; error: string; db: Database; sessions: Record<string, Session> }

const dataSlice = createSlice({
  name: 'grocery',
  initialState: { key: '', ready: false, error: '', db: emptyDatabase, sessions: {}, notice: { message: '', tone: 'default' } } as Workspace & { notice: Notice },
  reducers: {
    workspaceLoaded: (state, action: PayloadAction<Workspace>) => ({ ...state, ...action.payload }),
    notify: {
      reducer: (state, action: PayloadAction<Notice>) => { state.notice = action.payload },
      prepare: (message: string, tone: NoticeTone = 'default') => ({ payload: { message, tone } }),
    },
  },
})
export const { workspaceLoaded, notify } = dataSlice.actions
export const store = configureStore({ reducer: dataSlice.reducer })
export type RootState = ReturnType<typeof store.getState>
