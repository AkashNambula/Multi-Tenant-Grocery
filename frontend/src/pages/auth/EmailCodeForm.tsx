import { useEffect, useState } from 'react'
import { Timer } from 'lucide-react'
import { z } from 'zod'
import { useTranslation } from '../../components/common/Language'
import { Problem } from '../../components/common/ui'
import { DataForm } from '../../components/forms/Fields'

const schema = z.object({ code: z.string().trim().regex(/^[0-9]{6}$/, 'Enter the six-digit code.') })

export function EmailCodeForm({ email, retryAt: initialRetryAt, verify, resend }: {
  email: string
  retryAt: number
  verify: (code: string) => Promise<string | void>
  resend: () => Promise<{ error: string; retryAfter?: number }>
}) {
  const t = useTranslation()
  const [retryAt, setRetryAt] = useState(initialRetryAt)
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((initialRetryAt - Date.now()) / 1000)))
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    const update = () => {
      const remaining = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))
      setSeconds(remaining)
      if (!remaining) window.clearInterval(timer)
    }
    const timer = window.setInterval(update, 250)
    update()
    return () => window.clearInterval(timer)
  }, [retryAt])

  return <>
    <p className="recovery-address">{email}</p>
    <DataForm schema={schema} initial={{ code: '' }} fields={[
      { name: 'code', label: 'Verification code', autoComplete: 'one-time-code', inputMode: 'numeric' },
    ]} label={t('Verify code')} submit={({ code }) => verify(code)}/>
    <Problem>{problem}</Problem>
    <div className="recovery-resend">
      <button type="button" className="btn secondary" disabled={seconds > 0 || sending} onClick={async () => {
        setSending(true)
        setProblem('')
        const result = await resend()
        setSending(false)
        if (result.retryAfter !== undefined) {
          setSeconds(result.retryAfter)
          setRetryAt(Date.now() + result.retryAfter * 1000)
        }
        if (result.error && result.retryAfter === undefined) setProblem(result.error)
      }}><Timer size={16} aria-hidden="true"/>{sending ? t('Requesting code…') : seconds > 0
        ? t('Resend code in {time}', { time: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` })
        : t('Resend code')}</button>
    </div>
  </>
}
