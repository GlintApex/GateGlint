/**
 * ListPage 传 urlState 时写入网址的参数：q 搜索、page 页码、size 每页条数（0 = 表格默认）、sort 排序列（列的 key 或 dataIndex）、order 方向。
 * 服务端分页的页面用 useUrlState(LIST_URL_SCHEMA) 读同一组参数取数；筛选条件由页面自己用 useUrlState 声明（变化时把 page 置 1）。
 */
export const LIST_URL_SCHEMA = {
  q: { type: 'string', default: '' },
  page: { type: 'number', default: 1 },
  size: { type: 'number', default: 0 },
  sort: { type: 'string', default: '' },
  order: { type: 'enum', values: ['', 'ascend', 'descend'], default: '' },
} as const;
