# Look It Up: development

For developers. The owner's text, which the 5x1 Store reads from the repository and BEacon shows
from the ZIP, is [README.md](README.md): BEacon's simple Markdown (headings, paragraphs, flat lists,
bold; no tables or code blocks).

Look It Up is a custom skill for Jibo running the BE ecosystem (BEam with the BEacon menu and the
5x1 Store). It sends a question to Brave's Answers API and speaks the answer.

## Build and test

Needs Node.js 20 or newer and Python 3.10 or newer; no packages to install.

```sh
node --test tests/*.test.mjs      # unit tests, with a mock Brave; nothing goes to the internet
python3 tools/package.py          # writes dist/LookItUp.zip and prints its sha256
```

Install the ZIP with BEacon: Store, Upload ZIP.

The skill runs on the robot's Node 6 and Chromium 53, so the code under `look-it-up/` is ES2015: no
`async`/`await`, object spread, optional chaining, `Object.values` or `padStart`. The tests and
tools run on a current Node.

## Layout

| Path | What |
|---|---|
| `manifest.json`, `icon.png`, `banner.png` | the store entry: permissions, launch phrases, settings |
| `look-it-up/index.js`, `lib/screen.js` | the skill: open, ask, search, speak, close |
| `look-it-up/lib/instance.js` | the service with its real parts, made by the screen |
| `look-it-up/lib/service.js` | one question in, one result out: key, limits, cache, one request at a time |
| `look-it-up/lib/brave.js` | the request to Brave and its streamed answer |
| `look-it-up/lib/budget.js` | questions per day and cost per month, in one small file |
| `look-it-up/lib/settings.js` | the owner's settings from BEacon |
| `look-it-up/lib/day.js` | today's date where Jibo lives |
| `look-it-up/lib/listen.js` | hears one question |
| `look-it-up/lib/question.js`, `lib/lines.js` | the question's and answer's text, and everything Jibo says |
| `look-it-up/lib/scene.js`, `lib/earth.js`, `lib/art.js`, `lib/world.js` | the moving picture, the turning earth, its painted parts and the map of the earth |
| `look-it-up/lib/layout.js` | positions, colours and timings, and how a text block is cut to its lines |
| `tests/mock-brave.mjs` | a stand-in for Brave's API |
| `tools/` | packaging, the icon, lossless PNG compression and the map of the earth (not shipped) |

## Opening it from another skill

To let the person see the search and hear the answer, open the skill with the question. It searches at
once, shows the question as given, answers in English and closes:

```js
this.redirect('@be/look-it-up', {nlu: {intent: 'menu', entities: {question: 'Who is the king of Spain?'}}, match: {skipSurprises: true}});
```

Without `question` it asks "What do you want to know?" and listens. There is no way to get the answer
as text without the screen: Look It Up runs only while it is open.

## Licence

[MIT](LICENSE).
