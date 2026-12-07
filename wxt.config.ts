import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  manifestVersion: 3, // MV3 in both Chrome and Firefox
  modules: ['@wxt-dev/module-react'],
  manifest: ({ browser }) => ({
    // Name, description and shortcut labels come from public/_locales/<lang>/messages.json.
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    permissions: ['storage', 'tabs', 'activeTab', 'scripting', 'cookies', 'webRequest', 'declarativeNetRequest', 'contextMenus'],
    // Requested only on the first start of the mock server (mode B): other users never see the prompt.
    optional_permissions: ['nativeMessaging'],
    host_permissions: ['<all_urls>'],
    commands: {
      'fill-forms': {
        suggested_key: { default: 'Alt+Shift+F' },
        description: '__MSG_cmdFillForms__',
      },
      'pick-color': {
        suggested_key: { default: 'Alt+Shift+C' },
        description: '__MSG_cmdPickColor__',
      },
    },
    ...(browser === 'firefox' && {
      browser_specific_settings: { gecko: { id: 'dev-studio@local.dev' } },
    }),
  }),
});
