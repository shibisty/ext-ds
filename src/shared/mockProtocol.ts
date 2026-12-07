import type { MockCall, MockRule } from './types';

/** window.postMessage channel between the MAIN script (fetch/XHR interception) and the isolated content script. No browser import: safe for the MAIN world. */
export const MOCK_CHANNEL = '__devstudio_mock__';

export interface ToMain {
  __ds: typeof MOCK_CHANNEL;
  dir: 'to-main';
  type: 'config';
  enabled: boolean;
  recording: boolean;
  /** Only enabled rules that apply to this site. */
  rules: MockRule[];
}
export type ToIso =
  | { __ds: typeof MOCK_CHANNEL; dir: 'to-iso'; type: 'ready' }
  | { __ds: typeof MOCK_CHANNEL; dir: 'to-iso'; type: 'call'; call: MockCall };
