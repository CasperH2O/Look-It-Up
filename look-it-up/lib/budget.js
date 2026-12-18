'use strict';
// How much has been asked: questions per local day, money per calendar month, and which warnings
// about the free credit were given. One small file, rewritten whole after each question.
var fs = require('fs'), path = require('path');

var FILE = '/opt/jibo/Knowledge/look-it-up/usage.json';
var FILE_MAX = 1024;            // bytes; a bigger file is not ours and is ignored
var CREDIT = 5;                 // dollars a month that Brave gives free
var ALMOST = 0.8;               // part of the credit at which the first warning comes
var UNKNOWN_COST = 0.055;       // dollars counted for a question whose price never arrived (a usual one)

function amount(value) { return typeof value === 'number' && isFinite(value) && value >= 0 ? value : 0; }

// options: {today() -> 'YYYY-MM-DD' where Jibo lives, log, file (tests)}
module.exports = function createBudget(options) {
    var file = options.file || FILE, log = options.log;
    var state = load();

    function load() {
        var saved = {};
        try {
            var text = fs.readFileSync(file, 'utf8');
            if (text.length <= FILE_MAX) saved = JSON.parse(text) || {};
        } catch (_) { /* no file yet, or a broken one: start at zero */ }
        return {
            day: String(saved.day || ''),
            count: Math.floor(amount(saved.count)),
            month: String(saved.month || ''),
            spent: amount(saved.spent),
            warned: saved.warned === 'almost' || saved.warned === 'used' ? saved.warned : null
        };
    }
    // Written beside and renamed, so a power cut never leaves half a file.
    function save() {
        try {
            try { fs.mkdirSync(path.dirname(file)); } catch (error) { if (error.code !== 'EEXIST') throw error; }
            fs.writeFileSync(file + '.new', JSON.stringify(state));
            fs.renameSync(file + '.new', file);
        } catch (error) {
            try { fs.unlinkSync(file + '.new'); } catch (_) {}
            log.warn('usage not saved:', error && error.message || error);
        }
    }
    function roll() {
        var day = options.today(), month = day.slice(0, 7);
        if (state.day !== day) { state.day = day; state.count = 0; }
        if (state.month !== month) { state.month = month; state.spent = 0; state.warned = null; }
    }
    function warningLevel() {
        if (state.spent >= CREDIT) return 'used';
        if (state.spent >= CREDIT * ALMOST) return 'almost';
        return null;
    }
    return {
        askedToday: function () { roll(); return state.count; },
        // One question that Brave answered or may charge for; cost in dollars, or null when unknown.
        record: function (cost) {
            roll();
            state.count++;
            state.spent = Math.round((state.spent + (cost === null ? UNKNOWN_COST : amount(cost))) * 1e6) / 1e6;
            save();
        },
        // 'almost' or 'used' when that warning is due this month and not said yet, else null.
        dueNotice: function () {
            roll();
            var level = warningLevel();
            return level === state.warned ? null : level;
        },
        noticeSaid: function () {
            roll();
            if (warningLevel() === state.warned) return;
            state.warned = warningLevel();
            save();
        }
    };
};
module.exports.FILE_MAX = FILE_MAX;
module.exports.UNKNOWN_COST = UNKNOWN_COST;
