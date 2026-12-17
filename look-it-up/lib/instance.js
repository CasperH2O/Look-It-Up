'use strict';
// The service with its real parts. background.js makes one for every skill when the owner chose "Run all
// the time"; otherwise the screen makes its own the first time it opens.
var createService = require('./service'), createBudget = require('./budget'), settings = require('./settings');
var brave = require('./brave'), localDay = require('./day');
var version = require('../package.json').version;

// jibo: Jibo's SDK, or null outside Be (the tests). Returns {api, stop}, see service.js.
module.exports = function createInstance(jibo, log) {
    return createService({version: version, log: log, brave: brave, readSettings: function () { return settings.read(); },
        budget: createBudget({today: function () { return localDay(jibo); }, log: log})});
};
