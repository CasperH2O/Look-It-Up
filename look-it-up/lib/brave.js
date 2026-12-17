'use strict';
// One question to Brave's Answers API. The answer is streamed, because only a stream carries the
// sources and the price: both come as tags inside the text. It is read whole before it is used, so
// a tag split over two pieces of the stream needs no care.
// Node's https and not the page's fetch: Brave does not answer cross-origin page requests.
var https = require('https'), url = require('url');

var ENDPOINT = 'https://api.search.brave.com/res/v1/chat/completions';
var TIMEOUT_MS = 20000;
var STREAM_MAX = 1024 * 1024;   // characters of one response
var HOSTS_MAX = 5;
var COUNTRY = {en: 'us', nl: 'nl', fr: 'fr'};

// kind: 'bad-key', 'no-credit', 'unreachable' or 'cancelled'. charged: Brave may bill this question.
function failure(kind, charged, message) {
    var error = Error(message);
    error.kind = kind;
    error.charged = charged;
    return error;
}
// Brave's error answer as a failure. Only its status and code are used, never its text.
function refused(status, body) {
    var code = '';
    try { code = String(JSON.parse(body).error.code || ''); } catch (_) {}
    var kind = 'unreachable';
    if (status === 402 || code === 'QUOTA_LIMITED') kind = 'no-credit';
    else if (status === 401 || status === 403 || /^(SUBSCRIPTION_|OPTION_NOT_IN_PLAN)/.test(code)) kind = 'bad-key';
    return failure(kind, false, 'Brave answered ' + status + ' ' + code.slice(0, 40));
}

function hostOf(address) {
    var host = typeof address === 'string' ? url.parse(address).hostname : null;
    return host ? host.replace(/^www\./, '').slice(0, 100) : null;
}
// The streamed body -> {text, hosts: source host names, cost: dollars or null}.
function parse(body) {
    var content = '', hosts = [], cost = null;
    body.split(/\r?\n/).forEach(function (line) {
        if (line.slice(0, 5) !== 'data:') return;
        var chunk;
        try { chunk = JSON.parse(line.slice(5)); } catch (_) { return; }   // '[DONE]'
        var choice = chunk && chunk.choices && chunk.choices[0], delta = choice && choice.delta;
        if (delta && typeof delta.content === 'string') content += delta.content;
    });
    var text = content.replace(/<(citation|usage|progress|enum_item)>([\s\S]*?)<\/\1>/g, function (whole, tag, inner) {
        var value = null;
        try { value = JSON.parse(inner); } catch (_) { return ''; }
        if (tag === 'usage' && value && typeof value['X-Request-Total-Cost'] === 'number') cost = value['X-Request-Total-Cost'];
        var host = tag === 'citation' && value ? hostOf(value.url) : null;
        if (host && hosts.length < HOSTS_MAX && hosts.indexOf(host) < 0) hosts.push(host);
        return '';
    });
    return {text: text.trim(), hosts: hosts, cost: cost};
}

// options: {key, message, language ('en', 'nl', 'fr'), safeSearch}; tests: {transport, timeoutMs}.
// Returns {promise, cancel}. The promise always settles: with parse()'s result or a failure().
module.exports = function ask(options) {
    var cancel = null;
    var promise = new Promise(function (resolve, reject) {
        var request = null, timer = null, done = false, size = 0, parts = [];
        var sent = false;       // the question may have reached Brave, which may then charge for it
        function finish(error, value) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            if (!error) { resolve(value); return; }
            reject(error);
            try { if (request && request.abort) request.abort(); } catch (_) {}
        }
        cancel = function () { finish(failure('cancelled', sent, 'cancelled')); };
        timer = setTimeout(function () { finish(failure('unreachable', sent, 'no answer in time')); }, options.timeoutMs || TIMEOUT_MS);

        var body = JSON.stringify({model: 'brave', stream: true, enable_citations: true,
            safesearch: options.safeSearch ? 'strict' : 'off', language: options.language, country: COUNTRY[options.language],
            messages: [{role: 'user', content: options.message}]});
        var target = url.parse(ENDPOINT);
        try {
            request = (options.transport || https).request({protocol: target.protocol, hostname: target.hostname, port: target.port,
                path: target.path, method: 'POST', headers: {'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
                    Accept: 'text/event-stream', 'x-subscription-token': options.key}}, answered);
        } catch (_) {
            finish(failure('bad-key', false, 'the key cannot be sent'));   // a character no header may hold
            return;
        }
        request.on('error', function (error) {
            finish(failure('unreachable', sent, String(error && (error.code || error.message) || 'request failed')));
        });
        request.on('socket', function (socket) {
            if (!socket.connecting) { sent = true; return; }        // a connection that was open already
            socket.once(socket.encrypted ? 'secureConnect' : 'connect', function () { sent = true; });
        });
        request.end(body);

        function answered(response) {
            response.setEncoding('utf8');
            response.on('data', function (part) {
                if (done) return;
                size += part.length;
                if (size > STREAM_MAX) finish(failure('unreachable', true, 'answer too large'));
                else parts.push(part);
            });
            function broken() { finish(failure('unreachable', response.statusCode === 200, 'the answer broke off')); }
            response.on('aborted', broken);
            response.on('error', broken);
            response.on('end', function () {
                var text = parts.join('');
                if (response.statusCode === 200) finish(null, parse(text));
                else finish(refused(response.statusCode, text));
            });
        }
    });
    return {promise: promise, cancel: cancel};
};
module.exports.parse = parse;
module.exports.STREAM_MAX = STREAM_MAX;
