import { useMemo, useState } from 'react'
import { units } from '../../types/domain'
import { useDb } from '../../hooks/useApp'
import { groceryApi } from '../../services/groceryApi'
import { previewProductImport, productImportTemplate } from '../../services/productImport'
import { Dialog, Pager, Problem } from '../common/ui'
import { Table } from '../tables/Table'

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob(['\uFEFF', productImportTemplate], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'dailybasket-products-template.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function ProductImport({ tenantId, close, imported }: { tenantId: string; close: () => void; imported: (count: number) => void }) {
  const db = useDb()
  const categories = db.categories.filter(category => category.tenantId === tenantId && !category.archived)
  const [file, setFile] = useState<{ name: string; csv: string }>()
  const [loading, setLoading] = useState(false)
  const [problem, setProblem] = useState('')
  const [page, setPage] = useState(1)
  const preview = useMemo(() => file && previewProductImport(db, tenantId, file.csv), [db, tenantId, file])
  const rows = preview?.rows
  const invalidCount = rows?.filter(row => row.errors.length).length ?? 0
  const size = 10

  async function readFile(selected: File) {
    setFile(undefined)
    setProblem('')
    setPage(1)
    if (!/\.csv$/i.test(selected.name) || selected.size > 1024 * 1024) {
      setProblem('Choose a CSV file up to 1 MB.')
      return
    }
    setLoading(true)
    try {
      setFile({ name: selected.name, csv: await selected.text() })
    } catch {
      setProblem('Could not read this file. Save it again as CSV and retry.')
    } finally {
      setLoading(false)
    }
  }

  return <Dialog title="Import products" close={close}><div className="product-import">
    <p>Fill in the template in Excel or Google Sheets and save it as UTF-8 CSV. Use one row per pack and repeat the product details for packs that share a SKU.</p>
    <button className="btn secondary" type="button" onClick={downloadTemplate}>Download CSV template</button>
    {categories.length ? <details>
      <summary>Categories and pack units</summary>
      <p><strong>Shop categories</strong> {categories.map(category => category.name).join(', ')}</p>
      <p><strong>Pack units</strong> {units.join(', ')}</p>
      <p>Subcategory, descriptions and Telugu fields are optional. Add images from the product editor after import.</p>
    </details> : <Problem>Create a category for this shop before importing products.</Problem>}
    <label className="field"><span>Upload CSV file</span><input type="file" accept=".csv,text/csv" disabled={loading || !categories.length} onChange={event => {
      const selected = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (selected) void readFile(selected)
    }}/></label>
    <p role="status">{loading ? 'Reading CSV…' : file?.name}</p>
    <Problem>{problem || preview?.error}</Problem>
    {rows && <>
      <p role="status">{invalidCount ? `${invalidCount} of ${rows.length} pack rows need changes. Fix them in your file and upload it again.` :
        `${preview.products.length} new ${preview.products.length === 1 ? 'product' : 'products'} · ${rows.length} pack ${rows.length === 1 ? 'row' : 'rows'} ready to import.`}</p>
      <Table rows={rows.slice((page - 1) * size, page * size)} getKey={item => String(item.row)} columns={[
        { title: 'Row', cell: item => item.row },
        { title: 'Product', cell: ({ data }) => <>{data.name}<br/><small>{data.sku}</small></> },
        { title: 'Category', cell: ({ data }) => data.category },
        { title: 'Pack', cell: ({ data }) => `${data.pack_size} ${data.unit}` },
        { title: 'MRP', cell: ({ data }) => data.mrp },
        { title: 'Price', cell: ({ data }) => data.price },
        { title: 'Stock', cell: ({ data }) => data.stock },
        { title: 'Validation', cell: item => item.errors.length ? <ul>{item.errors.map(error => <li key={error}>{error}</li>)}</ul> : 'Ready' },
      ]}/>
      <Pager page={page} size={size} count={rows.length} setPage={setPage}/>
    </>}
    <div className="row">
      <button className="btn secondary" type="button" onClick={close}>Cancel</button>
      <button className="btn primary" type="button" disabled={!rows || !!invalidCount} onClick={async () => {
        if (!file || !preview?.products || invalidCount) return
        const error = await groceryApi.importProducts(tenantId, file.csv)
        if (error) setProblem(error)
        else imported(preview.products.length)
      }}>Confirm import</button>
    </div>
  </div></Dialog>
}
