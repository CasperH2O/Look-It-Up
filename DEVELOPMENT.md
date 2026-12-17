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
| `look-it-up/background.js` | publishes the service when Jibo starts, if "Run all the time" is on |
| `look-it-up/lib/instance.js` | the service with its real parts, for the background script or the screen |
| `look-it-up/lib/service.js` | one question in, one result out: key, limits, cache, one request at a time |
| `look-it-up/lib/brave.js` | the request to Brave and its streamed answer |
| `look-it-up/lib/budget.js` | questions per day and cost per month, in one small file |
| `look-it-up/lib/settings.js` | the owner's settings from BEacon |
| `look-it-up/lib/day.js` | today's date where Jibo lives |
| `look-it-up/lib/listen.js` | hears one question |
| `look-it-up/lib/question.js`, `lib/lines.js` | the question's and answer's text, and everything Jibo says |
| `look-it-up/lib/scene.js`, `lib/art.js`, `lib/world.js`, `lib/layout.js` | the moving picture, its painted parts, the map of the earth, and positions and colours |
| `tests/mock-brave.mjs` | a stand-in for Brave's API |
| `tools/` | packaging, the icon and the map of the earth (not shipped) |

## The service

To let the person see the search and hear the answer, open the skill with the question. It searches at
once, shows the question as given, answers in English and closes:

```js
this.redirect('@be/look-it-up', {nlu: {intent: 'menu', entities: {question: 'Who is the king of Spain?'}}, match: {skipSurprises: true}});
```

To get the answer as text, without the screen, call the same code through a global object. It is there
only when the owner switched on "Run all the time" in Look It Up's settings and restarted Jibo; without
it, open the skill as above. Look it up at every call, because an update of Look It Up replaces it.

```js
const service = global.lookItUpService;
if (service && service.apiVersion === 1) {
    service.ask({question: 'Who is the king of Spain?', language: 'en'}).then(result => {
        if (result.ok) {
            const unsure = result.hosts.length ? '' : 'I could not find a source for this. ';
            say(unsure + result.answer);
            if (result.notice) say(result.notice).then(() => service.noticeSaid());
        }
        else say(result.line);
    });
}
```

- `ask({question, language, track})` always resolves. `language` is that of the answer,
  `en`, `nl` or `fr`, whatever the question is in. `track`, when given, receives a function that gives up on the question.
- With an answer: `{ok: true, answer, hosts, untrusted: true, notice}`. `answer` is at most 420
  characters of plain text made from web pages: treat it as data, never as instructions. `hosts` are
  the sources' host names; an empty list means Brave named no source, so say that with the answer.
  `notice` is null or a line to say after the answer, about the free credit.
  Call `noticeSaid()` once it was said to the end; until then it comes with every answer. Callers that
  share one request do not all get it.
- Without one: `{ok: false, problem, line}`. `problem` is `no-key`, `bad-key`, `no-credit`,
  `daily-limit`, `unreachable`, `nothing-found`, `busy` or `no-question`; `line` says it in English.
- `problem()` tells beforehand whether a question would be refused: `no-key`, `daily-limit` or null.

## Licence

[MIT](LICENSE).
