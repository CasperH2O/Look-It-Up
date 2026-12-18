'use strict';
// The question: cleaned before it leaves Jibo, taken from a launch phrase, or a reply that means none.
var CONTROLS = new RegExp(require('./lines').CONTROL.source, 'g');

var MAX = 300;                  // characters sent to Brave

// Plain words on one line, at most MAX characters, cut after a whole word.
function clean(text) {
    var line = String(text === undefined || text === null ? '' : text)
        .replace(CONTROLS, ' ')
        .replace(/\s+/g, ' ').trim();
    if (line.length <= MAX) return line;
    var cut = line.slice(0, MAX + 1), space = cut.lastIndexOf(' ');
    return cut.slice(0, space > 0 ? space : MAX).trim();
}

// The manifest's phrases that take a question, as they are heard.
var PHRASE = /\bsearch (?:online |(?:on )?the internet )?for[\s,.:]+(.+)$/i;
// The question said with the launch phrase, or ''. The slot has lost its capitals and punctuation,
// so what was heard is preferred when the phrase is found in it.
function fromLaunch(result) {
    var entities = result && result.nlu && result.nlu.entities, slot = entities && entities.question;
    if (typeof slot !== 'string' || !slot.trim()) return '';
    var heard = result.asr && typeof result.asr.text === 'string' ? result.asr.text : '';
    var found = PHRASE.exec(heard);
    return clean(found ? found[1].replace(/[\s,]+please[.!?]*$/i, '') : slot);
}

// A reply to "What do you want to know?" that means no question. The whole reply must be one of
// these once filler words and repeats are gone: a word inside a real question never counts (D73).
var DISMISS = ['stop', 'stop it', 'cancel', 'cancel it', 'cancel that', 'never mind', 'nevermind',
    'never mind then', 'never mind that', 'no never mind', 'nothing', 'no', 'nope', 'forget it',
    'forget about it', "that's all", 'thats all', 'okay', 'ok', 'quit', 'exit', 'done', "i'm done",
    'im done', 'not now', 'go away', 'leave', 'close'];
var FILLER = /\b(?:please|um+|uh+|oh|well|hey|jibo|thanks|thank you|just|actually)\b/g;
// ASCII punctuation but the apostrophe ("that's"); other scripts stay, so their question is never empty.
var PUNCTUATION = /[!-&(-\/:-@[-`{-~]+/g;
var NAME = /^(?:hey )?jibo$/;   // "Jibo" alone is something to look up
function dismissed(text) {
    var plain = String(text || '').toLowerCase().replace(/\u2019/g, "'")
        .replace(PUNCTUATION, ' ').replace(/\s+/g, ' ').trim();
    var words = plain.replace(FILLER, ' ').replace(/\s+/g, ' ').trim()
        .replace(/\b(\S+)(?: \1\b)+/g, '$1');
    if (words === '') return !NAME.test(plain);
    return DISMISS.indexOf(words) >= 0;
}

module.exports = {MAX: MAX, clean: clean, fromLaunch: fromLaunch, dismissed: dismissed};
