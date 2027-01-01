import type { ReactElement } from 'react';
import type { TableProps } from 'antd';
import { DataTable } from '../data/DataTable';
import type { GlintColumn } from '../data/tablePrefs';
import type { ListPageViewProps } from './ListPageView';

interface Props {
  table: TableProps<object>;
  dataTable: NonNullable<ListPageViewProps<object>['dataTable']>;
  rowSelection: TableProps<object>['rowSelection'];
}

/** ListPageView 传入 dataTable 时按需加载的包装：把 antd Table 属性转成 DataTable（独立块，不进首屏） */
export default function ListPageDataTable({ table, dataTable, rowSelection }: Props): ReactElement {
  // DataTable 自管行高（size），这里剔除
  const { columns, size: _size, ...rest } = table;
  return <DataTable<object> {...rest} {...dataTable} columns={(columns ?? []) as GlintColumn<object>[]} rowSelection={rowSelection} />;
}
