import { t } from '@/shared/i18n';
import type { TourStep } from '@/ui/Tour';
import type { SectionId } from './sections';

/** Steps of the side panel tour. Section steps switch the panel to that section so its content is visible behind the card. */
export function buildTourSteps(show: (id: SectionId) => void): TourStep[] {
  const section = (id: SectionId, title: string, text: string): TourStep =>
    ({ target: `[data-tour="sec-${id}"]`, title, text, before: () => show(id) });
  return [
    { target: '[data-tour="tab"]', title: t('The current tab'), text: t('Dev Studio always works with the active tab of this window. The badges show the tab number and whether the page can be reached.'), before: () => show('storage') },
    { target: '[data-tour="nav"]', title: t('Eight tools'), text: t('Switch between the tools here. With the keyboard: Tab to reach the row, then the arrow keys.') },
    section('storage', 'Storage', t('View and edit cookies, localStorage, sessionStorage and IndexedDB of the page, with import and export.')),
    section('headers', 'Headers', t('See the requests of the tab with their headers and add rules that set, append or remove request and response headers.')),
    section('redirects', 'Redirects', t('Replace one URL with another: exact match, substring or regex. A built-in tester shows what happens to a URL.')),
    section('styles', 'Styles', t('Pick an element, change its CSS as a table of properties and keep the overrides for the site.')),
    section('colors', 'Colors', t('Pick a color from the page, convert it between HEX, RGB and HSL, keep a history and check the WCAG contrast.')),
    section('forms', 'Forms', t('Fill forms with one click from profiles, variables and random data generators.')),
    section('mock', 'Mock', t('Answer fetch and XHR requests of the page with your own responses, or run a real mock server on a local port.')),
    section('tests', 'Tests', t('Record your actions on the page, replay them with assertions and export the scenario to Playwright.')),
    { target: '[data-tour="tools"]', title: t('Settings and help'), text: t('⚙ opens the settings: language, theme and accessibility. ? starts this tour again at any time.'), before: () => show('storage') },
  ];
}
