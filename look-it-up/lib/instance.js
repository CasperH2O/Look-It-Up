'use strict';
// The service with its real parts. The screen makes it the first time it opens.
var createService = require('./service'), createBudget = require('./budget'), settings = require('./settings');
var brave = require('./brave'), localDay = require('./day');

// jibo: Jibo's SDK, or null outside Be (the tests). Returns the service, see service.js.
module.exports = function createInstance(jibo, log) {
    return createService({log: log, brave: brave, readSettings: function () { return settings.read(); },
        budget: createBudget({today: function () { return localDay(jibo); }, log: log})});
};
