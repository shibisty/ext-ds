// The real content script modules in a browser page (the extension API is replaced by a stub, see stub-imports.ts).
import { runStep, findTarget } from '../src/entrypoints/content/testExec';
import { buildTarget, describeForAssert } from '../src/entrypoints/content/targets';
import { setRecording } from '../src/entrypoints/content/recorder';
(window as any).__ds = { runStep, findTarget, buildTarget, describeForAssert, setRecording };
