import type { ReactNode } from 'react'
import { Empty } from '../common/ui'
import { useTranslation } from '../common/Language'

export function Table<T>({ rows, getKey, columns, empty = 'No results found' }: {
  rows: T[]; getKey: (row: T) => string; columns: { title: string; cell: (row: T) => ReactNode }[]; empty?: string
}) {
  const t = useTranslation()
  if (!rows.length) return <Empty title={empty}/>
  return <div className="table-wrap"><table><thead><tr>{columns.map(column => <th key={column.title} scope="col">{t(column.title)}</th>)}</tr></thead>
    <tbody>{rows.map(row => <tr key={getKey(row)}>{columns.map(column => <td key={column.title}>{column.cell(row)}</td>)}</tr>)}</tbody></table></div>
}
