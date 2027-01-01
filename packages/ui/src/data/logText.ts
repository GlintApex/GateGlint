// ANSI 转义：CSI（ESC [ … 终止字节）与 OSC（ESC ] … BEL/ST）
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;
export const stripAnsi = (s: string): string => s.replace(ANSI, '');
