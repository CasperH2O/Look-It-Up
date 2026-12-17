'use strict';
// Runs inside Be from start-up (package.json jibo.background). With the setting "Run all the time" on it
// publishes the service for other skills; with it off it does nothing, and only the screen looks things
// up. All skills share Be's one process, so the service is one object on `global`. Its name must not be
// "be" + the skill's name: Be's loader removes globals named so.
var createInstance = require('./lib/instance'), createLog = require('./lib/log'), settings = require('./lib/settings');

var NAME = 'lookItUpService';
var service = null;

// Jibo's SDK, or null outside Be (the tests).
function sdk() { try { return require('jibo'); } catch (_) { return null; } }

// Jibo's own logger reaches /var/log/messages; the api.log a background script is given only
// reaches the console.
function logger(api) {
    try {
        var jibo = sdk(), jiboLog = jibo && jibo.log;
        if (jiboLog && typeof jiboLog.createChild === 'function') return createLog(jiboLog.createChild('LookItUp.Service'));
    } catch (_) {}
    return createLog(api && api.log);
}

// readSettings: for tests.
exports.start = function (api, readSettings) {
    var log = logger(api);
    if (service) exports.stop();
    if (!(readSettings || settings.read)().runAlways) {
        log.info('"Run all the time" is off: no service for other skills');
        return;
    }
    service = createInstance(sdk(), log);
    global[NAME] = service.api;
    log.info('service ready, version', service.api.version);
};

exports.stop = function () {
    var old = service;
    service = null;
    if (!old) return;
    if (global[NAME] === old.api) delete global[NAME];
    old.stop();
};
