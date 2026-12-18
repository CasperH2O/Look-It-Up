'use strict';
// The classic Jibo look for 1280x720: colours, fonts, positions and timings, and how a text block is
// cut to its lines. Colours and sizes come from the 5x1 style tokens and are named after them;
// PROPOSED marks a value that is not stock. No PIXI or DOM here, so it is unit tested directly.

var color = {
    text: '#FFFFFF',            // color.text
    muted: '#BBC6CA',           // color.mutedText
    accent: '#25F2FB'           // color.accent
};
// Top-to-bottom gradients [highlight, shadow] (color.tileGradients.*).
var gradient = {
    cyan: ['#25F2FB', '#107799'],
    blue: ['#3765AB', '#1A2563'],
    orange: ['#FF892F', '#AF4123'],
    amber: ['#FBC230', '#AC661E'],
    pink: ['#E81853', '#850F40']
};
// The earth's parallels and meridians, in color.accent.
var grid = {width: 3, alpha: 0.3};
var font = {title: 'Proxima Nova Soft', body: 'Proxima Nova Light'};   // typography.families

var screen = {width: 1280, height: 720, edge: 52};      // the outer 52 px are darkened
// PROPOSED: the earth and what moves around it, in pixels. `turnMs` is one turn of the earth, `sweepMs`
// one round of the glass. `rest` and `rot` say what faces us, in turns: 0 is Greenwich, 0.2 is 72 west.
var earth = {x: 640, y: 270, r: 170, rest: 0.96};
var searching = {turnMs: 6000, sweepMs: 4000, lensR: 92, zoom: 1.45, sweepX: 140, sweepY: 42, lift: 6};
var speaking = {turnMs: 7500, ringMs: 2400, from: 182, grow: 120};
var listening = {ringMs: 3000, from: 285, shrink: 115};
var problem = {y: 215, r: 105, ringR: 128, rot: 0.22, dim: 0.6, pulseMs: 4000};

// Text blocks are centred on x, y; `line` is the line height.
var question = {x: 640, y: 580, size: 45, width: 1120, line: 54, lines: 3};     // typography body size
var title = {x: 640, y: 428, size: 64, width: 1120};                            // PROPOSED size
var body = {x: 640, y: 507, size: 45, width: 1060, line: 56, lines: 2};         // y is the first line's

// The first `max` of a block's lines. When there are more, the last one shown is cut after a word
// and ends with an ellipsis and `tail` (the question's closing quote), so that fits() still holds (D21).
function cutLines(lines, max, fits, tail) {
    if (lines.length <= max) return lines;
    var end = '\u2026' + (tail || ''), last = lines[max - 1];
    while (last && !fits(last + end)) {
        if (last.indexOf(' ') > 0) last = last.replace(/ \S*$/, '');
        else last = last.slice(0, -1);
    }
    return lines.slice(0, max - 1).concat(last.replace(/[\s,.;:]+$/, '') + end);
}

module.exports = {
    color: color, gradient: gradient, grid: grid, font: font, screen: screen,
    earth: earth, searching: searching, speaking: speaking, listening: listening, problem: problem,
    question: question, title: title, body: body,
    cutLines: cutLines
};
