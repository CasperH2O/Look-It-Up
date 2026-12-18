import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
export const lib = (name) => require(`../look-it-up/lib/${name}`);
// Lets pending promises, and short timers such as the picture's fade before leaving (leaveMs 0), run.
export const flush = async () => {
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
    await new Promise((r) => setTimeout(r, 2));
  }
};

export const quiet = { info() {}, warn() {}, error() {} };

const folders = [];
process.on('exit', () => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));
// A file that does not exist yet, in its own folder that goes when the tests end.
export function temporaryFile(name) {
  const root = mkdtempSync(join(tmpdir(), 'look-it-up-test-')), path = join(root, name);
  folders.push(root);
  return { path, write(text) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); } };
}

// A fake face view manager. `remove` controls the removal of a view: 'ok', 'fail', 'never' or a number
// of ms; `add` its opening: 'ok', 'fail' or 'never'.
export function fakeViews(options = {}) {
  const views = {
    currentView: null, viewStackLength: 1, remove: options.remove || 'ok', add: options.add || 'ok',
    ActionData: { CALLBACK: 'callback' }, GESTURE: { SWIPE_DOWN: 'swipeDown' }, TRANSITION: { IN: 'in', OUT: 'out' },
    created: [],
    createView(type, config) {
      const view = { type, config, state: 'active', actions: [], viewStateStacked: false,
        addAction(kind, data, a, b, gesture) { this.actions.push({ kind, data, gesture }); } };
      views.created.push(view);
      return view;
    },
    changeView(options, done, failed) {
      if (options.addView) {
        if (views.add === 'fail') failed();
        else if (views.add === 'ok') { views.currentView = options.addView; done(); }
        // 'manual': the screen appears when the test calls views.opened().
        else if (views.add === 'manual') views.opened = () => { views.currentView = options.addView; done(); };
        return;
      }
      if (typeof views.remove === 'number') { setTimeout(() => { views.currentView = null; done(); }, views.remove); return; }
      if (views.remove === 'ok') { views.currentView = null; done(); }
      else if (views.remove === 'fail') failed();
    }
  };
  return views;
}

export class FakeBeSkill {
  constructor() { this.exits = 0; this.log = { info() {}, warn() {}, error() {} }; }
  exit() { this.exits++; }
  destroy(done) { done(); }
}
