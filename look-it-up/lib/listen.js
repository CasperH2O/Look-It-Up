'use strict';
// Hears one question with Jibo's own speech turn. It always ends: with what was heard, on silence,
// on an error, when cancelled, or at our own limit should the speech service never answer.

var SILENCE_S = 8;              // whole seconds; no speech within this: give up
var LIMIT_MS = 38000;           // silence, the longest speech (20 s) and the cloud's answer together

// What a turn's result says: {text} with the words heard, or '' on silence. `failed`: the speech
// service could not do it. The words count whatever their annotation: the cloud marks a long
// sentence as GARBAGE, and one that was cut off as MAX_SPEECH_TIMEOUT.
function heard(result) {
    var asr = result && result.result && result.result.asr;
    var text = asr && typeof asr.text === 'string' ? asr.text.trim() : '';
    return {text: text, failed: !text && (!result || result.status === 'FAILED')};
}

// Returns {promise, cancel}; the promise never rejects.
module.exports = function listen(jibo, log, limitMs) {
    var turn = null, finish = null, over = false;
    function cancelTurn() {
        var open = turn;
        turn = null;
        if (open) Promise.resolve().then(function () { return open.cancel(); }).catch(function () {});
    }
    var promise = new Promise(function (resolve) {
        var timer = setTimeout(function () { finish({text: '', failed: true}); }, limitMs || LIMIT_MS);
        finish = function (value) {
            if (over) return;
            over = true;
            clearTimeout(timer);
            cancelTurn();
            resolve(value);
        };
    });
    Promise.resolve().then(function () {
        // This rule returns the words as they were heard, with no command matching.
        return jibo.jetstream.startLocalTurn({nluRules: ['agent/conversation'], sosTimeout: SILENCE_S, ignoreGlobalRules: true});
    }).then(function (opened) {
        turn = opened;
        if (over) { opened.promise.catch(function () {}); cancelTurn(); return null; }
        return opened.promise.then(function (result) { turn = null; finish(heard(result)); });
    }).catch(function (error) {
        turn = null;
        if (!over) log.warn('listening failed:', error && error.message || error);
        finish({text: '', failed: true});
    });
    return {promise: promise, cancel: function () { finish({text: '', failed: false}); }};
};
module.exports.heard = heard;
