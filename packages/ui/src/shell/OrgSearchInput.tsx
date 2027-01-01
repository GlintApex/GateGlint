import type { ReactElement } from 'react';
import { Input } from 'antd';
import { Search } from 'lucide-react';

/** 组织下拉顶部的搜索框（组织数超过阈值才出现，按需加载：首屏不包含 antd Input） */
export function OrgSearchInput({ value, placeholder, onChange }: { value: string; placeholder: string; onChange: (v: string) => void }): ReactElement {
  return (
    <Input
      size="small" autoFocus allowClear value={value} placeholder={placeholder} aria-label={placeholder}
      prefix={<Search size={14} aria-hidden />}
      onChange={(e) => onChange(e.target.value)}
      // 只拦字符键（避免菜单的首字母导航等抢走输入）；Esc、方向键、回车照常冒泡给下拉处理
      onKeyDown={(e) => { if (e.key.length === 1) e.stopPropagation(); }}
    />
  );
}
