import { afterAll, afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

// CI 机器与其他任务共用，高负载下 findBy*/waitFor 默认 1s 不够：仅 CI 放宽到 5s（本地保持默认，慢用例照样暴露）
if (process.env.CI) configure({ asyncUtilTimeout: 5_000 });

// antd 依赖的浏览器 API，jsdom 没有
// 个别测试用 @vitest-environment node 运行（如 next 入口），此时没有 window，直接跳过浏览器 polyfill
const hasWindow = typeof window !== 'undefined';
if (hasWindow && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
      dispatchEvent: () => false,
    }),
  });
}
// jsdom 不支持 getComputedStyle 的第二个参数（伪元素，如 '::-webkit-scrollbar'），传入时会打印 "Not implemented" 噪声。
// antd 测量滚动条宽度时会传入它。这里丢弃该参数、退化为取元素本身的样式：jsdom 不做布局，
// 伪元素样式本来就拿不到真实值，所以不影响任何断言，只是去掉噪声。仅测试环境生效。
if (hasWindow) {
  const rawGetComputedStyle = window.getComputedStyle.bind(window);
  window.getComputedStyle = ((elt: Element) => rawGetComputedStyle(elt)) as typeof window.getComputedStyle;
}
// jsdom 没有 PointerEvent，fireEvent.pointerDown 会退化成普通 Event，丢失 clientX / pointerId。
// 用 MouseEvent 补一个最小实现，让拖拽类测试能带坐标
if (hasWindow && typeof window.PointerEvent === 'undefined') {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
    }
  }
  (window as unknown as { PointerEvent: unknown }).PointerEvent = PointerEventPolyfill;
}
class NoopResizeObserver { observe() {} unobserve() {} disconnect() {} }
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= NoopResizeObserver;

afterEach(() => {
  cleanup();
  if (hasWindow) window.localStorage.clear();
});

// antd/rc-component 的延迟状态定时器（如 useDelayState）在组件卸载后不会清除；
// 每个测试文件结束前稍等，让残留定时器在 jsdom 仍在时触发，避免 CI 较慢时出现 "window is not defined"
afterAll(() => new Promise<void>((resolve) => setTimeout(resolve, 500)));
