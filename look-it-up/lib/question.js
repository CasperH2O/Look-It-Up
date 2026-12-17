'use strict';
// The question: cleaned before it leaves Jibo, taken from a launch phrase, and wrapped for the
// screen. No PIXI or DOM here: wrap() is handed the function that measures a text.

var MAX = 300;                  // characters sent to Brave

// Plain words on one line, at most MAX characters, cut after a whole word.
function clean(text) {
    var line = String(text === undefined || text === null ? '' : text)
        .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\ufeff]/g, ' ')
        .replace(/\s+/g, ' ').trim();
    if (line.length <= MAX) return line;
    var cut = line.slice(0, MAX + 1), space = cut.lastIndexOf(' ');
    return cut.slice(0, space > 0 ? space : MAX).trim();
}

// The manifest's phrases that take a question, as they are heard.
var PHRASE = /\b(?:look it up (?:online|on the internet)|look up online|search online for|search for)[\s,.:]+(.+)$/i;
// The question said with the launch phrase, or ''. The slot has lost its capitals and punctuation,
// so what was heard is preferred when the phrase is found in it.
function fromLaunch(result) {
    var entities = result && result.nlu && result.nlu.entities, slot = entities && entities.question;
    if (typeof slot !== 'string' || !slot.trim()) return '';
    var heard = result.asr && typeof result.asr.text === 'string' ? result.asr.text : '';
    var found = PHRASE.exec(heard);
    return clean(found ? found[1].replace(/[\s,]+please[.!?]*$/i, '') : slot);
}

// A word too wide for a line, in pieces that fit (a piece has at least one letter).
function pieces(word, fits) {
    var out = [], rest = word;
    while (rest.length > 1 && !fits(rest)) {
        var size = rest.length - 1;
        while (size > 1 && !fits(rest.slice(0, size))) size--;
        out.push(rest.slice(0, size));
        rest = rest.slice(size);
    }
    return out.concat(rest);
}
// Lines no wider than maxWidth, at most maxLines; what does not fit is cut with an ellipsis.
function wrap(text, measure, maxWidth, maxLines) {
    function fits(line) { return measure(line) <= maxWidth; }
    var lines = [], current = '';
    text.split(' ').forEach(function (word) {
        pieces(word, fits).forEach(function (piece) {
            var longer = current ? current + ' ' + piece : piece;
            if (fits(longer)) { current = longer; return; }
            if (current) lines.push(current);
            current = piece;
        });
    });
    if (current) lines.push(current);
    if (lines.length <= maxLines) return lines;
    var last = lines[maxLines - 1];
    while (last && !fits(last + '\u2026')) last = last.indexOf(' ') > 0 ? last.replace(/ \S*$/, '') : last.slice(0, -1);
    return lines.slice(0, maxLines - 1).concat(last.replace(/[\s,.;:]+$/, '') + '\u2026');
}

module.exports = {MAX: MAX, clean: clean, fromLaunch: fromLaunch, wrap: wrap};
