'use strict';
// Today as 'YYYY-MM-DD' where Jibo lives. Jibo's own clock knows his home's time zone; the system
// clock may run in another one, so it is only the fallback.

function two(number) { return (number < 10 ? '0' : '') + number; }

// jibo: the SDK; ms: tests only.
module.exports = function localDay(jibo, ms) {
    ms = ms === undefined ? Date.now() : ms;
    try {
        var utils = jibo.utils, t = new utils.DateTime(ms, utils.Location.jiboHome.timezone).getLocalTime();
        if (t.year > 0 && t.monthNum >= 0 && t.date > 0) return t.year + '-' + two(t.monthNum + 1) + '-' + two(t.date);
    } catch (_) { /* no location known yet */ }
    var now = new Date(ms);
    return now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate());
};
