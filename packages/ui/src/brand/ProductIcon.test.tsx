import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { ProductIcon, productIconSvg } from './ProductIcon';
import { PRODUCT_ICONS, PRODUCT_IDS } from './productIcons.generated';
import type { ProductIconData } from './types';

const ACME: ProductIconData = {
  name: 'Acme', accent: '#123456',
  iconSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><circle cx="32" cy="32" r="30" fill="#123456"/></svg>',
  avatarSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect width="64" height="64" fill="#123456"/></svg>',
};

describe('ProductIcon：外部图标数据', () => {
  it('icon 传 ProductIconData：渲染外部图形，名称取数据里的产品名', () => {
    const { getByRole } = render(<><ProductIcon icon={ACME} size={20} /><ProductIcon icon={ACME} variant="avatar" label="头像" /></>);
    const el = getByRole('img', { name: 'AcmeGlint' });
    expect(el.querySelector('svg')!.getAttribute('width')).toBe('20');
    expect(el.querySelector('circle')).not.toBeNull();
    expect(getByRole('img', { name: '头像' }).querySelector('rect')).not.toBeNull();
    expect(productIconSvg(ACME, 48)).toContain('width="48" height="48"');
  });

  it('未内置的 id、不完整的数据、根元素尺寸不符都报错，不静默渲染', () => {
    expect(() => productIconSvg('acme' as never, 24)).toThrow(/unknown product id "acme"/);
    expect(() => productIconSvg({ ...ACME, iconSvg: '' }, 24)).toThrow(/complete ProductIconData/);
    expect(() => productIconSvg({ ...ACME, accent: 'acme' }, 24)).toThrow(/CSS color/);
    expect(() => productIconSvg({ ...ACME, iconSvg: '<svg viewBox="0 0 64 64"/>' }, 24)).toThrow(/width="64"/);
  });
});

describe('ProductIcon', () => {
  it.each(PRODUCT_IDS)('%s：内联品牌 svg，按 size 设定尺寸', (id) => {
    const { getByRole } = render(<ProductIcon id={id} size={24} />);
    const el = getByRole('img', { name: `${PRODUCT_ICONS[id].name}Glint` });
    const svg = el.querySelector('svg')!;
    expect(svg.getAttribute('width')).toBe('24');
    expect(svg.getAttribute('height')).toBe('24');
    expect(svg.getAttribute('viewBox')).toBe('0 0 64 64');
    expect(el.style.width).toBe('24px');
  });

  it('avatar 变体用满铺头像；decorative 对读屏隐藏；可自定义 label', () => {
    const { container, getByRole } = render(<><ProductIcon id="desk" variant="avatar" decorative /><ProductIcon id="gate" label="Gate 控制台" /></>);
    const hidden = container.querySelector('[aria-hidden="true"]')!;
    expect(hidden.querySelector('rect[width="64"][height="64"]')).not.toBeNull();
    expect(getByRole('img', { name: 'Gate 控制台' })).toBeTruthy();
  });

  it('productIconSvg 只改根元素尺寸，其余与品牌原文一致', () => {
    expect(productIconSvg('loca', 48)).toBe(PRODUCT_ICONS.loca.iconSvg.replace('width="64" height="64"', 'width="48" height="48"'));
    expect(productIconSvg('loca', 48, 'avatar')).toBe(PRODUCT_ICONS.loca.avatarSvg.replace('width="64" height="64"', 'width="48" height="48"'));
  });
});
