import { browser } from '#imports';

/**
 * Opens the side panel (Chrome `sidePanel`, Firefox `sidebarAction`). Must be called synchronously
 * inside a click handler: any await before it loses the user gesture, and the browser refuses.
 */
export function openSidePanel(windowId: number | undefined): Promise<void> {
  const b = browser as any;
  if (b.sidePanel?.open) return Promise.resolve(b.sidePanel.open({ windowId })).then(() => undefined);
  if (b.sidebarAction?.open) return Promise.resolve(b.sidebarAction.open()).then(() => undefined);
  return Promise.reject(new Error('The side panel API is not available'));
}
