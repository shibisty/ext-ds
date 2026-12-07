const w = globalThis as any;
/** Extension API stub: everything a content script "sends to the background" goes to the test interceptor. */
export const browser: any = {
  runtime: {
    sendMessage: async (m: any) => { try { w.__report?.(JSON.parse(JSON.stringify(m))); } catch { /* the page is navigating away */ } return { ok: true, data: true }; },
    onMessage: { addListener() {}, removeListener() {} },
  },
  tabs: { sendMessage: async () => ({ ok: true, data: true }) },
};
export const storage: any = { defineItem: (_k: string, o: any) => ({ getValue: async () => o?.fallback, setValue: async () => {}, watch: () => () => {} }) };
