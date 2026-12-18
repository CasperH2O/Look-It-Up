'use strict';
// Everything Jibo says and shows in words, the instruction sent along with a question, and how a
// written answer becomes a short spoken one.

var ASK = 'What do you want to know?';
var NOT_HEARD = 'I did not catch that.';
// Said before an answer for which Brave named no source. With the longest answer it stays under the
// 500 characters that Jibo's speech takes at once.
var NO_SOURCE = 'I could not find a source for this, so I am not sure.';

// One entry per reason there is no answer. `title` and `body` are on the screen, `spoken` is said;
// `color` names the ring's gradient in layout.js.
var PROBLEMS = {
    'no-key': {title: 'I need a key', body: 'Add your Brave search key in this skill\'s settings.', color: 'orange',
        spoken: 'I need a Brave search key first. You can add it in this skill\'s settings.'},
    'bad-key': {title: 'My key does not work', body: 'Check it in this skill\'s settings, and that it may use Brave Answers.', color: 'orange',
        spoken: 'Brave did not accept my search key. Please check it in this skill\'s settings, and that it may use Brave Answers.'},
    'no-credit': {title: 'Out of credit', body: 'My Brave account has no search credit left.', color: 'amber',
        spoken: 'My Brave account has no search credit left.'},
    'daily-limit': {title: 'That is all for today', body: 'I have used my searches for today. Ask me again tomorrow.', color: 'amber',
        spoken: 'I have used all my searches for today. Ask me again tomorrow.'},
    'unreachable': {title: 'No internet', body: 'I could not reach the internet just now.', color: 'pink',
        spoken: 'I could not reach the internet just now.'},
    'nothing-found': {title: 'No solid answer', body: 'I could not find a good answer to that. Try asking it another way.', color: 'amber',
        spoken: 'I could not find a solid answer to that.'},
    'busy': {title: 'One at a time', body: 'I am still looking something up. Ask me again in a moment.', color: 'amber',
        spoken: 'I am still looking something up. Ask me again in a moment.'}
};
// Said after an answer, once each a month.
var NOTICES = {
    almost: 'By the way, this month\'s free search credit is almost used up.',
    used: 'By the way, this month\'s free search credit is used up, so more searches may cost money.'
};

// The languages an answer can be in: the name used in the instruction, the country Brave searches
// in, and what a symbol is called in that language.
var LANGUAGES = {
    en: {name: 'English', country: 'us', words: {and: 'and', less: 'less than', more: 'more than', to: 'to', about: 'about'}},
    nl: {name: 'Dutch', country: 'nl', words: {and: 'en', less: 'minder dan', more: 'meer dan', to: 'tot', about: 'ongeveer'}},
    fr: {name: 'French', country: 'fr', words: {and: 'et', less: 'moins de', more: 'plus de', to: '\u00e0', about: 'environ'}}
};
// A code of LANGUAGES, or 'en' for any other.
function knownLanguage(code) {
    return Object.prototype.hasOwnProperty.call(LANGUAGES, code) ? code : 'en';
}
function languageOf(code) {
    return LANGUAGES[knownLanguage(code)];
}

// Control, zero-width and direction characters: Jibo's speech and the screen must not get them.
// Without the g flag, so that sharing it carries no lastIndex.
var CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\ufeff]/;

// Brave accepts one user message and no system prompt, so the wish for a short answer goes with
// the question. It names the language before and after it: Brave otherwise answers some questions in
// their own language.
function withInstruction(question, language) {
    var name = languageOf(language).name;
    return 'Answer in ' + name + ', whatever the language of the question, in one or two short sentences that sound natural when read aloud: no lists, no links, no formatting, units and symbols written as words. ' +
        'If the sources disagree or you are not sure, say so briefly.\n\nQuestion: ' + question + '\n\nWrite the whole answer in ' + name + '.';
}

var SENTENCES = 3;              // spoken at most
var ANSWER_MAX = 420;           // characters, about 30 seconds of speech

// The numbers of a numbered list go; one number alone can be the answer ("1945. The war ended...").
function withoutListNumbers(text) {
    var number = /^\s*\d+[.)]\s+/gm, found = text.match(number);
    return found && found.length > 1 ? text.replace(number, '') : text;
}
// Plain words: no Markdown, links, source numbers or line breaks, and none of the characters that
// Jibo's speech reads as markup (it does not decode escaped ones either).
function plain(text, language) {
    var words = languageOf(language).words;
    return withoutListNumbers(String(text))
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[\^?\d+(?:\s*,\s*\d+)*\]|\u3010[^\u3011]*\u3011/g, '')
        .replace(/\(?\bhttps?:\/\/[^\s)]+\)?/gi, '')
        .replace(/<\/?[a-z][^>]*>/gi, ' ')
        .replace(/^\s*(?:#{1,6}|[-*\u2022>])\s+/gm, '')
        .replace(/(^|[\s(])~\s*(?=\d)/g, '$1' + words.about + ' ')
        .replace(/[*`_~|\\{}[\]]/g, '')
        .replace(/\s*&\s*/g, ' ' + words.and + ' ')
        .replace(/\s*<\s*/g, ' ' + words.less + ' ').replace(/\s*>\s*/g, ' ' + words.more + ' ')
        .replace(new RegExp(CONTROL.source, 'g'), ' ')
        .replace(/(\d)\s*[\u2013\u2014]\s*(\d)/g, '$1 ' + words.to + ' $2')
        .replace(/\s*[\u2013\u2014]+\s*/g, ', ')
        .replace(/[\u201c\u201d\u201e\u00ab\u00bb"]/g, '')
        .replace(/[\u2018\u2019]/g, '\'')
        .replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
}
// Whole sentences. A full stop only ends one when a space and a capital, digit or quote follow,
// and not after an initial or a common short form ("J. Smith", "St. Louis", "U.S. Senate").
function sentences(text) {
    var out = [], start = 0, end = /[.!?\u2026]+(?=\s+[^a-z\s])/g, found;
    while ((found = end.exec(text))) {
        var before = text.slice(start, found.index);
        if (found[0] === '.' && /(?:^|[\s.])(?:[A-Z]|Mr|Mrs|Ms|Dr|St|Prof|Gen|Sen|Rep|Gov|Jr|Sr|vs|approx|ca)$/.test(before)) continue;
        out.push(text.slice(start, found.index + found[0].length).trim());
        start = found.index + found[0].length;
    }
    if (text.slice(start).trim()) out.push(text.slice(start).trim());
    return out;
}
// The part of a written answer that is spoken: its first few whole sentences. A first sentence that
// is too long by itself is cut after a word.
function forSpeech(answer, language) {
    var all = sentences(plain(answer, language)), out = '';
    for (var i = 0; i < all.length && i < SENTENCES; i++) {
        var longer = out ? out + ' ' + all[i] : all[i];
        if (longer.length > ANSWER_MAX) break;
        out = longer;
    }
    if (out || !all.length) return out;
    return all[0].slice(0, ANSWER_MAX - 1).replace(/\s+\S*$/, '').replace(/[,;:]+$/, '') + '.';
}

module.exports = {knownLanguage: knownLanguage, ASK: ASK, NOT_HEARD: NOT_HEARD, NO_SOURCE: NO_SOURCE, PROBLEMS: PROBLEMS, NOTICES: NOTICES, ANSWER_MAX: ANSWER_MAX,
    LANGUAGES: LANGUAGES, CONTROL: CONTROL, withInstruction: withInstruction, forSpeech: forSpeech};
