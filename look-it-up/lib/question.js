'use strict';
// The question: cleaned before it leaves Jibo, and taken from a launch phrase.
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

module.exports = {MAX: MAX, clean: clean, fromLaunch: fromLaunch};
