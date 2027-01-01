import { describe, it, expect, vi } from 'vitest';
import { guardedNavigate, guardState } from './guard';

// 模拟确认流程的 chunk 加载失败（如部署后旧页面）
vi.mock('./leave', () => { throw new Error('ChunkLoadError'); });

describe('guardedNavigate', () => {
  it('确认流程加载失败时退回原生 window.confirm，不吞掉导航', async () => {
    guardState.n = 1;
    guardState.msg = '有未保存的更改';
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const navigate = vi.fn();
    guardedNavigate(navigate, '/a');
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(confirm).toHaveBeenCalledWith('有未保存的更改');
    expect(navigate).not.toHaveBeenCalled();
    guardedNavigate(navigate, '/b');
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/b'));
    expect(guardState.bypass).toBe(false);
    guardState.n = 0;
    confirm.mockRestore();
  });
});
