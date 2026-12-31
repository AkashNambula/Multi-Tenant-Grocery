import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useForm, type FieldValues, type Path, type UseFormRegister } from 'react-hook-form'
import { z } from 'zod'
import { Problem } from '../common/ui'
import { StoredImage } from '../common/StoredImage'
import { useTranslation } from '../common/Language'
import { saveImage, type UploadTarget } from '../../services/images'

export type FieldSpec = {
  name: string; label: string; type?: 'number' | 'email' | 'password' | 'tel' | 'textarea' | 'select' | 'checkbox'
  options?: { value: string; label: string }[]; wide?: boolean; placeholder?: string; autoComplete?: string; inputMode?: 'numeric'; disabled?: boolean; hint?: string; required?: boolean
}
export const options = (values: readonly string[]) => values.map(value => ({ value, label: value }))

export function Field<T extends FieldValues>({ spec, register, error, onChange }: { spec: FieldSpec; register: UseFormRegister<T>; error?: string; onChange?: (value: string) => void }) {
  const t = useTranslation()
  const { name, label, type, wide, placeholder, autoComplete, inputMode, disabled, hint, required } = spec
  const id = useId()
  const [visible, setVisible] = useState(false)
  const binding = register(name as Path<T>, { valueAsNumber: type === 'number', onChange: event => onChange?.(event.target.value) })
  const describedBy = error ? id + '-error' : hint ? id + '-hint' : undefined
  const common = { ...binding, id, placeholder: placeholder && t(placeholder), autoComplete, disabled, required, 'aria-labelledby': id + '-label', 'aria-invalid': !!error, 'aria-describedby': describedBy }
  if (type === 'password') return <div className={'field' + (wide ? ' wide' : '')}>
    <label id={id + '-label'} htmlFor={id}>{t(label)}</label>
    <div className="password-field">
      <input {...common} type={visible ? 'text' : 'password'}/>
      <button type="button" className="icon-btn password-toggle" disabled={disabled} aria-controls={id}
        aria-label={t(visible ? 'Hide {field}' : 'Show {field}', { field: t(label).toLocaleLowerCase() })} onClick={() => setVisible(!visible)}>
        {visible ? <EyeOff size={19} aria-hidden="true"/> : <Eye size={19} aria-hidden="true"/>}
      </button>
    </div>
    {hint && !error && <small className="muted" id={id + '-hint'}>{t(hint)}</small>}
    {error && <small className="field-error" id={id + '-error'}>{t(error)}</small>}
  </div>
  return <label className={'field ' + (wide ? 'wide ' : '') + (type === 'checkbox' ? 'check-field' : '')} htmlFor={id}>
    {type !== 'checkbox' && <span id={id + '-label'}>{t(label)}</span>}
    {type === 'textarea' ? <textarea {...common} rows={3}/> : type === 'select' ? <select {...common}>{spec.options?.map(option => <option key={option.value} value={option.value}>{t(option.label)}</option>)}</select> :
      <input {...common} type={type ?? 'text'} inputMode={inputMode} step={type === 'number' ? 'any' : undefined}/>}
    {type === 'checkbox' && <span id={id + '-label'}>{t(label)}</span>}
    {hint && !error && <small className="muted" id={id + '-hint'}>{t(hint)}</small>}
    {error && <small className="field-error" id={id + '-error'}>{t(error)}</small>}
  </label>
}

export function DataForm<S extends z.ZodType>({ schema, initial, fields, submit, label, children, onFieldChange, beforeValidate, syncedFields }: {
  schema: S; initial: Record<string, string | number | boolean>; fields: FieldSpec[]
  submit: (value: z.output<S>) => string | void | Promise<string | void>; label: string; children?: ReactNode
  onFieldChange?: (name: string, value: string, setValue: (name: string, value: string) => void) => void
  syncedFields?: Record<string, string>
  beforeValidate?: (values: Record<string, string | number | boolean>) => void
}) {
  const t = useTranslation()
  const form = useForm<Record<string, string | number | boolean>>({ defaultValues: initial })
  const previousSyncedFields = useRef(syncedFields)
  const { setValue, clearErrors } = form
  useEffect(() => {
    if (previousSyncedFields.current === syncedFields) return
    previousSyncedFields.current = syncedFields
    for (const [field, value] of Object.entries(syncedFields ?? {})) {
      setValue(field, value)
      clearErrors(field)
    }
  }, [syncedFields, setValue, clearErrors])
  const [problem, setProblem] = useState('')
  const onSubmit = form.handleSubmit(async value => {
    form.clearErrors()
    setProblem('')
    const result = schema.safeParse(value)
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = issue.path[0]
        if (typeof field === 'string') form.setError(field, { message: issue.message }, { shouldFocus: true })
        else setProblem(issue.message)
      }
      return
    }
    setProblem((await submit(result.data)) || '')
  })
  return <form className="form-grid" onSubmit={event => {
    if (beforeValidate) {
      event.preventDefault()
      beforeValidate(form.getValues())
      return
    }
    if (event.currentTarget.querySelector('[aria-busy="true"]')) {
      event.preventDefault()
      setProblem('Wait for the image upload to finish before saving.')
      return
    }
    void onSubmit(event)
  }} noValidate>
    {fields.map(spec => <Field key={spec.name} spec={spec} register={form.register} error={form.formState.errors[spec.name]?.message} onChange={value => onFieldChange?.(spec.name, value, form.setValue)}/>)}
    {children}
    <div className="wide"><Problem>{problem}</Problem><button className="btn primary" disabled={form.formState.isSubmitting} type="submit">{t(form.formState.isSubmitting ? 'Saving…' : label)}</button></div>
  </form>
}

export function ImageField({ value, change, label, target }: { value: string; change: (image: string) => void; label: string; target: UploadTarget }) {
  return <ImagePicker target={target} values={value ? [value] : []} change={images => change(images[0] ?? '')} label={label}/>
}

export function ImagePicker({ target, values, change, label, multiple = false, maxImages = 8 }: {
  target: UploadTarget; values: string[]; change: (images: string[]) => void; label: string; multiple?: boolean; maxImages?: number
}) {
  const [problem, setProblem] = useState('')
  const t = useTranslation()
  const [loading, setLoading] = useState(false)
  return <div className="wide image-field" aria-busy={loading}><label className="field"><span>{t(label)}</span><input type="file" multiple={multiple} disabled={loading} accept="image/png,image/jpeg,image/webp,image/gif" onChange={async event => {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    setProblem('')
    if (!files.length) return
    if (files.some(file => !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      setProblem('Choose PNG, JPEG, WebP or GIF images up to 5 MB each.')
      return
    }
    if (multiple && files.length + values.length > maxImages) {
      setProblem(maxImages === 8 ? 'Choose up to eight product images.' : t('Choose up to {count} images.', { count: maxImages }))
      return
    }
    setLoading(true)
    try {
      const images = await Promise.all(files.map(file => saveImage(file, target)))
      change(multiple ? [...values, ...images] : images)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The images could not be uploaded.')
    } finally {
      setLoading(false)
    }
  }}/></label>{loading && <p role="status">{t('Saving images…')}</p>}
    <div className="row">{values.map((value, index) => <div className="image-preview" key={value}><StoredImage reference={value} alt={t('Upload preview')}/>
      <button type="button" className="link-btn" disabled={loading} aria-label={t('Remove image {number}', { number: index + 1 })} onClick={() => change(values.filter(item => item !== value))} >{t('Remove')}</button></div>)}</div><Problem>{problem}</Problem></div>
}
