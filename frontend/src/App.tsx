import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { Toast } from './components/common/ui'
import { AppRoutes } from './routes'
import { LanguageProvider } from './components/common/Language'

export default function App() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  const translated = pathname === '/' || /^\/(store|shop-admin)(\/|$)/.test(pathname)
  return <LanguageProvider enabled={translated}><AppRoutes/><Toast/></LanguageProvider>
}
