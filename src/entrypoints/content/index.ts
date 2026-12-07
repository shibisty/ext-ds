import { broadcast, listenRequests, type ContentRequests } from '@/shared/messaging';
import { initI18n } from '@/shared/i18n';
import * as ws from './webStorage';
import * as idb from './idb';
import { getOverrides, initOverrides, runOverrideOp } from './overrides';
import { getRule, listSheets, describeElement, queryAll } from './styles';
import { getSelected, setSelected, startPicking, stopPicking } from './pick';
import { setBoxes } from './overlay';
import { startScreenPick } from './colorPicker';
import { clearCalls, getCalls, initMock } from './mock';
import { initRecorder, setRecording } from './recorder';
import { runStep } from './testExec';
import { buildTarget, describeForAssert } from './targets';
import { checkSelectors, closestField, describeField, insertIntoTarget, runFill, trackContextTarget } from './forms';

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  // document_start: saved style overrides are applied before the page is painted (no flash).
  runAt: 'document_start',
  main() {
    const i18nReady = initI18n();
    initOverrides();
    initMock();
    initRecorder();
    trackContextTarget();

    listenRequests<ContentRequests>({
      'content:ping': () => ({ href: location.href, readyState: document.readyState }),

      'webstorage:getAll': ({ area }) => ws.getAll(area),
      'webstorage:set': ({ area, key, value }) => ws.setItem(area, key, value),
      'webstorage:remove': ({ area, key }) => ws.removeItem(area, key),
      'webstorage:clear': ({ area }) => ws.clear(area),
      'webstorage:import': ({ area, entries }) => ws.importEntries(area, entries),

      'idb:databases': () => idb.listDatabases(),
      'idb:schema': ({ db }) => idb.getSchema(db),
      'idb:records': (p) => idb.getRecords(p),
      'idb:put': (p) => idb.putRecords(p),
      'idb:delete': ({ db, store, key }) => idb.deleteRecord(db, store, key),
      'idb:clear': ({ db, store }) => idb.clearStore(db, store),
      'idb:deleteDb': ({ db }) => idb.deleteDatabase(db),

      'styles:sheets': () => listSheets(),
      'styles:rule': ({ id }) => getRule(id),
      'styles:element': () => {
        const el = getSelected();
        return el ? describeElement(el) : null;
      },
      'styles:pick': ({ on }) => {
        if (on) {
          startPicking({
            onDone: (el) => {
              if (el) setSelected(el);
              broadcast('styles:picked', { cancelled: !el });
            },
          });
        } else stopPicking();
        return true as const;
      },
      'styles:select': ({ selector, rel, clear }) => {
        if (clear) { setSelected(null); return null; }
        let el: Element | null = getSelected();
        if (selector !== undefined) {
          try { el = document.querySelector(selector); } catch { el = null; }
        } else if (el && rel) {
          if (rel === 'parent') el = el.parentElement && el !== document.documentElement ? el.parentElement : el;
          else if (rel === 'child') el = el.firstElementChild ?? el;
          else if (rel === 'prev') el = el.previousElementSibling ?? el;
          else if (rel === 'next') el = el.nextElementSibling ?? el;
        }
        setSelected(el);
        return el ? describeElement(el) : null;
      },
      'styles:highlight': ({ selector }) => {
        const els = selector ? queryAll(selector) : [];
        setBoxes('rule', els);
        return els.length;
      },
      'styles:overrides:get': () => getOverrides(),
      'styles:overrides:op': ({ op }) => runOverrideOp(op),

      'forms:fill': (req) => runFill(req),
      'forms:pick': ({ on }) => {
        if (on) {
          startPicking({
            resolve: closestField,
            onDone: (el) => broadcast('forms:picked', el ? { cancelled: false, field: describeField(el) } : { cancelled: true }),
          });
        } else stopPicking();
        return true as const;
      },
      'forms:check': ({ selectors }) => checkSelectors(selectors),
      'forms:insert': ({ template }) => insertIntoTarget(template),

      'mock:calls': () => getCalls(),
      'mock:clearCalls': () => clearCalls(),

      'tests:rec': ({ on }) => { setRecording(on); return true as const; },
      'tests:run': ({ step, timeout }) => runStep(step, timeout),
      'tests:pick': ({ on }) => {
        if (on) {
          startPicking({
            onDone: (el) => broadcast('tests:picked', el ? { cancelled: false, target: buildTarget(el), info: describeForAssert(el) } : { cancelled: true }),
          });
        } else stopPicking();
        return true as const;
      },

      'color:pick': async ({ dataUrl }) => {
        await startScreenPick(dataUrl);
        return true as const;
      },
    }, i18nReady);
  },
});
