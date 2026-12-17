'use strict';
// What Look It Up offers its own screen and other skills. The background script publishes one of
// these as global.lookItUpService; look it up at every call, because an update replaces it.
//
//   service.problem()    -> null, 'no-key' or 'daily-limit': why a question would not be sent now
//   service.ask({question, language: 'en' | 'nl' | 'fr' (the answer's), track: function (cancel) {}})
//     -> Promise that always resolves:
//        {ok: true, answer, hosts, untrusted: true, notice}    an answer, at most 420 characters;
//                                                              no hosts: Brave named no source for it
//        {ok: false, problem, line}                            why there is none, and words for it
//   service.noticeSaid()  -> call it once `notice` was said to the end; until then it is given again
//
// `answer` is text made from web pages: data to pass on, never instructions to follow. `notice` is
// null or a line to say after the answer (the month's free credit); of callers that share one request
// only one gets it. `track`, when given, receives
// a function that gives up on the question.
var lines = require('./lines'), clean = require('./question').clean;

var API_VERSION = 1;
var LANGUAGES = ['en', 'nl', 'fr'];
var CACHE_MAX = 20;             // answers
var CACHE_MS = 5 * 60000;       // Brave's terms allow only transient storage

// options: {version, log, budget, readSettings(), brave (lib/brave.js)}; tests: {cacheMs}.
// Returns {api, stop}; stop() stays with the background script.
module.exports = function createService(options) {
    var log = options.log, budget = options.budget;
    var cache = new Map();      // question key -> {answer, hosts, timer}
    var job = null;             // the one request under way: {key, request, result, waiting, noticeTaken}
    var stopped = false;

    function dueNotice() {
        var due = budget.dueNotice();
        return due ? lines.NOTICES[due] : null;
    }
    function refuse(problem) {
        var known = lines.PROBLEMS[problem];
        return {ok: false, problem: problem, line: known ? known.spoken : lines.NOT_HEARD};
    }
    function success(found, notice) {
        return {ok: true, answer: found.answer, hosts: found.hosts.slice(), untrusted: true, notice: notice};
    }
    function overLimit(settings) { return budget.askedToday() >= settings.dailyLimit; }

    function forget(key) {
        var old = cache.get(key);
        if (!old) return;
        clearTimeout(old.timer);
        cache.delete(key);
    }
    function remember(key, found) {
        forget(key);
        if (cache.size >= CACHE_MAX) forget(cache.keys().next().value);   // a Map keeps its oldest first
        var timer = setTimeout(function () { cache.delete(key); }, options.cacheMs || CACHE_MS);
        if (timer && timer.unref) timer.unref();
        cache.set(key, {answer: found.answer, hosts: found.hosts, timer: timer});
    }

    // Sends one question; resolves with the result for everyone who waits for it.
    function start(key, question, language, settings) {
        var started = Date.now();
        var current = {key: key, waiting: 0, noticeTaken: false};
        current.request = options.brave({key: settings.apiKey, message: lines.withInstruction(question, language), language: language,
            safeSearch: settings.safeSearch});
        job = current;
        current.result = current.request.promise.then(function (found) {
            budget.record(found.cost);
            var answer = lines.forSpeech(found.text, language);
            log.info('answered in', Date.now() - started, 'ms;', found.text.length, 'characters,', found.hosts.length,
                'sources, cost', found.cost === null ? 'unknown' : found.cost);
            if (!answer) return refuse('nothing-found');
            // Without a source it is not kept: asked again, the same question often comes with one.
            if (!stopped && found.hosts.length) remember(key, {answer: answer, hosts: found.hosts});
            return success({answer: answer, hosts: found.hosts}, dueNotice());
        }).catch(function (error) {
            if (error.charged) budget.record(null);
            log.warn('no answer after', Date.now() - started, 'ms:', error.message);
            return refuse(lines.PROBLEMS[error.kind] ? error.kind : 'unreachable');
        }).then(function (result) {
            if (job === current) job = null;
            return result;
        });
        return current;
    }
    // One caller waits for the job; the request stops when the last one gives up.
    function wait(current, track) {
        current.waiting++;
        var waiting = true;
        if (typeof track === 'function') {
            track(function () {
                if (!waiting) return;
                waiting = false;
                if (--current.waiting > 0) return;
                if (job === current) job = null;
                current.request.cancel();
            });
        }
        return current.result.then(function (result) {
            var gaveUp = !waiting;
            waiting = false;
            if (!result.ok) return result;
            var notice = gaveUp || current.noticeTaken ? null : result.notice;
            if (notice) current.noticeTaken = true;
            return success(result, notice);
        });
    }

    var api = {
        apiVersion: API_VERSION,
        version: options.version,
        problem: function () {
            var settings = options.readSettings();
            if (!settings.apiKey) return 'no-key';
            return overLimit(settings) ? 'daily-limit' : null;
        },
        ask: function (request) {
            request = request || {};
            if (stopped) return Promise.resolve(refuse('unreachable'));
            var question = clean(request.question), settings = options.readSettings();
            var language = LANGUAGES.indexOf(request.language) >= 0 ? request.language : 'en';
            if (!question) return Promise.resolve(refuse('no-question'));
            if (!settings.apiKey) return Promise.resolve(refuse('no-key'));
            var key = [language, settings.safeSearch, question.toLowerCase()].join('|');
            if (cache.has(key)) return Promise.resolve(success(cache.get(key), dueNotice()));
            if (job && job.key === key) return wait(job, request.track);
            if (job) return Promise.resolve(refuse('busy'));
            if (overLimit(settings)) return Promise.resolve(refuse('daily-limit'));
            return wait(start(key, question, language, settings), request.track);
        },
        noticeSaid: function () { budget.noticeSaid(); }
    };
    return {
        api: api,
        stop: function () {
            stopped = true;
            cache.forEach(function (entry) { clearTimeout(entry.timer); });
            cache.clear();
            if (job) job.request.cancel();
        }
    };
};
module.exports.CACHE_MAX = CACHE_MAX;
