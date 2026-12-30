import type { ReactNode } from 'react'
import { Empty } from '../common/ui'
import { useTranslation } from '../common/Language'

export function Table<T>({ rows, getKey, columns, empty = 'No results found', mobileCards = false }: {
  rows: T[]; getKey: (row: T) => string; columns: { title: string; cell: (row: T) => ReactNode }[]; empty?: string; mobileCards?: boolean
}) {
  const t = useTranslation()
  if (!rows.length) return <Empty title={empty}/>
  return <div className={mobileCards ? "table-wrap table-mobile-cards" : "table-wrap"}><table role="table"><thead role="rowgroup"><tr role="row">{columns.map(column => <th key={column.title} scope="col" role="columnheader">{t(column.title)}</th>)}</tr></thead>
    <tbody role="rowgroup">{rows.map(row => <tr role="row" key={getKey(row)}>{columns.map(column => <td role="cell" key={column.title}>
      {mobileCards && <span className="mobile-cell-label" aria-hidden="true">{t(column.title)}</span>}{column.cell(row)}
    </td>)}</tr>)}</tbody></table></div>
}
