'use strict';
// Runs inside Be from start-up (package.json jibo.background): publishes the service that this
// skill's screen and other skills call. All skills share Be's one process, so it is one object on
// `global`. Its name must not be "be" + the skill's name: Be's loader removes globals named so.
var createService = require('./lib/service'), createBudget = require('./lib/budget'), createLog = require('./lib/log');
var settings = require('./lib/settings'), brave = require('./lib/brave'), localDay = require('./lib/day');

var NAME = 'lookItUpService';
var service = null;

// Jibo's SDK, for his local date. Looked up when needed: at start-up it may not be ready.
function sdk() { try { return require('jibo'); } catch (_) { return null; } }

exports.start = function (api) {
    var log = createLog(api && api.log);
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
