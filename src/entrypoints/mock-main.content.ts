import { installMock } from '@/mock/mainWorld';

/**
 * A separate content script in the MAIN world: only it sees the page's real window.fetch / XMLHttpRequest.
 * Works regardless of the page CSP (unlike <script src="chrome-extension://…">).
 * There are no extension APIs here: the rest of the extension is reached through window.postMessage (see content/mock.ts).
 */
export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    installMock();
  },
});
