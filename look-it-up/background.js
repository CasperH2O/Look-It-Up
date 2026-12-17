'use strict';
// Runs inside Be from start-up (package.json jibo.background): publishes the service that this
// skill's screen and other skills call. All skills share Be's one process, so it is one object on
// `global`. Its name must not be "be" + the skill's name: Be's loader removes globals named so.
var createService = require('./lib/service'), createBudget = require('./lib/budget'), createLog = require('./lib/log');
var settings = require('./lib/settings'), brave = require('./lib/brave'), localDay = require('./lib/day');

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

exports.start = function (api) {
    var log = logger(api);
    if (service) exports.stop();
    service = createService({version: require('./package.json').version, log: log, brave: brave,
        budget: createBudget({today: function () { return localDay(sdk()); }, log: log}), readSettings: function () { return settings.read(); }});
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
