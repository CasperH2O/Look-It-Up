'use strict';
// The owner's choices from BEacon's Settings popup (manifest "settings"), read at every question so
// a change counts at once (runAlways only when Jibo starts). The ids and defaults here equal the manifest's.
var fs = require('fs');

var FILE = '/opt/jibo/Knowledge/look-it-up/settings.json';
var SIZE_MAX = 16384;           // BEacon writes well under this
var LIMIT = {min: 1, max: 100, fallback: 5};

function parse(values) {
    values = values && typeof values === 'object' ? values : {};
    var limit = Math.round(values.dailyLimit);
    var inRange = typeof values.dailyLimit === 'number' && limit >= LIMIT.min && limit <= LIMIT.max;
    return {
        apiKey: typeof values.apiKey === 'string' ? values.apiKey.trim() : '',
        safeSearch: values.safeSearch !== false,
        runAlways: values.runAlways === true,
        dailyLimit: inRange ? limit : LIMIT.fallback
    };
}
// A missing or broken file gives the defaults.
function read(file) {
    try {
        var text = fs.readFileSync(file || FILE, 'utf8');
        return parse(text.length > SIZE_MAX ? null : JSON.parse(text));
    } catch (_) { return parse(null); }
}

module.exports = {read: read};
