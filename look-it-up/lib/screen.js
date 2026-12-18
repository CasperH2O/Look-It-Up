'use strict';
// Look It Up's screen: gets a question (from the launch phrase, or by asking and listening once),
// has the service look it up, says the answer and closes. The picture is scene.js; swipe down closes.
//
// close() always clears this.view, even when the SDK cannot remove it: a view left set makes the next
// opening a dead one. An error it hands to Be makes Be reset the whole face, so nothing stays on screen.
// open() waits for a close that is still running, unless Be closes the skill in the meantime.
var createLog = require('./log');
var createScene = require('./scene');
var listen = require('./listen');
var createInstance = require('./instance');
var lines = require('./lines');
var parse = require('./question');

var CLOSE_MS = 3000;            // our own limit for removing the view, shorter than Be's 5 s force-close
// The screen appears in about a second; five without a word from the SDK means the opening was lost.
var OPEN_MS = 5000;
// A speech that never reports its end: the longest it can take, then we go on.
var SPEAK_MS = 10000, SPEAK_LETTER_MS = 120;

// deps: {scene, listen, createInstance, openMs, closeMs, speakMs, fadeMs (instead of the picture's own
// fade time)} for tests.
module.exports = function createScreen(jibo, BeSkill, deps) {
    deps = deps || {};
    var makeScene = deps.scene || createScene, listenOnce = deps.listen || listen;
    var openMs = deps.openMs || OPEN_MS;
    var closeMs = deps.closeMs || CLOSE_MS, speakMs = deps.speakMs || SPEAK_MS;
    var fadeMs = deps.fadeMs;
    var makeInstance = deps.createInstance || createInstance, own = null;

    // One service, kept between openings for its answers of the last minutes.
    function findService(log) {
        if (!own) own = makeInstance(jibo, log);
        return own;
    }

    return class LookItUpSkill extends BeSkill {
        constructor() {
            super(...arguments);
            this.diagnostics = createLog(this.log);
            this.view = null;        // the SDK view of this opening
            this.closing = null;     // the close in flight (a promise)
            this.waiting = null;     // an opening that waits for that close: {result}
            this.leaving = false;    // exit() has been asked for
            // What this opening has under way: {scene, cancel(), endSpeech(), unwatch(), opening (timer)}.
            this.session = null;
        }
        // result: how the skill was opened, with the question when it was part of the launch phrase.
        open(result) {
            var self = this, views = jibo.face.views;
            if (this.closing) {
                this.diagnostics.warn('open while the last close is still running: waiting for it');
                this.waiting = {result: result};
                return;
            }
            if (this.view) {
                // Opened again while on screen, without a close first.
                this.close(function () {});
                this.open(result);
                return;
            }
            this.leaving = false;
            if (!views || !views.createView || !views.changeView) {
                this.leave();
                return;
            }
            var session = this.session = {scene: null, cancel: null, endSpeech: null, unwatch: null, opening: null};
            var question = parse.fromLaunch(result);
            var early = question ? this.searchEarly(session, question) : null;
            var view = this.view = views.createView('View', {
                componentConfigs: [],
                viewConfig: {
                    type: 'View', id: 'look-it-up', category: 'gui', ignoreSwipeDown: true, transitionStageOnly: true
                }
            });
            view.viewStateStacked = true;
            view.addAction(views.ActionData.CALLBACK, {callback: function () { self.leave(); }}, true, false,
                views.GESTURE.SWIPE_DOWN);
            // Set before changeView, which may call back at once.
            session.opening = setTimeout(function () {
                self.openFailed(session, 'the view did not open in time');
            }, openMs);
            var change = {addView: view, transitionOpen: views.TRANSITION.IN, transitionClose: views.TRANSITION.OUT};
            views.changeView(change,
                function () {
                    clearTimeout(session.opening);
                    if (self.session !== session) return;
                    self.diagnostics.info('opened');
                    self.mount(session, view);
                    self.run(session, question, early);
                },
                function () {
                    clearTimeout(session.opening);
                    self.openFailed(session, 'the view failed to open');
                });
        }
        // The early search (D63) and the "Hey Jibo" watch stop at once, without waiting for Be's close.
        openFailed(session, problem) {
            if (this.session !== session) return;
            this.diagnostics.warn(problem);
            this.halt();
            this.leave();
        }
        // The picture. Without it Jibo still asks and answers by voice.
        mount(session, view) {
            try {
                session.scene = makeScene({
                    PIXI: global.PIXI, document: global.document, parent: view.stage, log: this.diagnostics
                });
            } catch (error) { this.diagnostics.warn('no picture:', error && error.message || error); }
        }
        show(session, state, value) {
            if (!session.scene) return;
            try {
                session.scene[state](value);
            } catch (error) {
                this.diagnostics.warn('picture:', error && error.message || error);
            }
        }

        // A question that came with the opening is sent at once, while the screen appears (D63).
        // Null when run() has something to say first (no key, the limit) or the service fails.
        searchEarly(session, question) {
            try {
                var service = findService(this.diagnostics);
                if (service.problem()) return null;
                return {service: service, asked: this.search(session, service, question)};
            } catch (error) {
                return null;
            }
        }
        // One question from start to end. Each step stops quietly once the skill is closing.
        // early: the search searchEarly() started, if any.
        run(session, question, early) {
            var self = this;
            function active() { return self.session === session; }
            Promise.resolve().then(function () {
                if (early) return self.answer(session, early.service, question, early.asked);
                var service = findService(self.diagnostics);
                var problem = service.problem();
                if (problem) return self.explain(session, problem);
                return Promise.resolve(question || self.hear(session)).then(function (asked) {
                    return asked && active() ? self.answer(session, service, asked) : null;
                });
            }).catch(function (error) {
                self.diagnostics.error('failed:', error && error.message || error);
                return active() ? self.explain(session, 'unreachable') : null;
            }).then(function () {
                if (active()) self.fadeAndLeave(session);
            });
        }
        // Asks for a question and listens once: the question, or '' on silence.
        hear(session) {
            var self = this;
            this.show(session, 'listening', lines.ASK);
            return this.speak(session, lines.ASK).then(function (said) {
                if (!said || self.session !== session) return '';
                var turn = listenOnce(jibo, self.diagnostics);
                session.cancel = turn.cancel;
                return turn.promise.then(function (heard) {
                    session.cancel = null;
                    var question = parse.clean(heard.text);
                    if (question && parse.dismissed(question)) {
                        self.diagnostics.info('no question: the reply was a dismissal');
                        return '';
                    }
                    if (question || !heard.failed) return question;
                    return self.speak(session, lines.NOT_HEARD).then(function () { return ''; });
                });
            });
        }
        search(session, service, question) {
            var asked = service.ask({
                question: question,
                language: 'en',
                track: function (cancel) { session.cancel = cancel; }
            });
            this.watchHeyJibo(session);
            return asked;
        }
        // asked: the search, when it is already under way.
        answer(session, service, question, asked) {
            var self = this;
            this.show(session, 'searching', question);
            return (asked || this.search(session, service, question)).then(function (result) {
                session.cancel = null;
                if (self.session !== session || self.leaving) return null;
                session.unwatch();
                if (!result.ok) return self.explain(session, result.problem);
                self.show(session, 'speaking', question);
                var answer = result.hosts.length ? result.answer : lines.NO_SOURCE + ' ' + result.answer;
                return self.speak(session, answer).then(function (said) {
                    return said && result.notice ? self.speak(session, result.notice) : false;
                }).then(function (said) {
                    if (said) service.noticeSaid();
                });
            });
        }
        // "Hey Jibo" during the search: the person wants something else, so the answer is not said. (While
        // Jibo speaks or listens, the SDK itself ends that.)
        watchHeyJibo(session) {
            var self = this;
            var events = jibo.jetstream && jibo.jetstream.events, heard = events && events.hjHeard;
            function leave() {
                self.diagnostics.info('"Hey Jibo" during the search');
                session.unwatch();
                self.leave();
                if (session.cancel) session.cancel();
                session.cancel = null;
            }
            session.unwatch = function () {
                session.unwatch = function () {};
                if (heard) (heard.off || heard.removeListener).call(heard, leave);
            };
            if (heard) heard.on(leave);
        }
        explain(session, name) {
            var problem = lines.PROBLEMS[name] || lines.PROBLEMS.unreachable;
            this.diagnostics.info('no answer:', name);
            this.show(session, 'problem', problem);
            return this.speak(session, problem.spoken);
        }
        // Resolves with whether Jibo said it to the end: not when something stopped him ("Hey Jibo"), it
        // failed, or it took too long.
        speak(session, text) {
            if (this.session !== session) return Promise.resolve(false);
            var self = this;
            return new Promise(function (resolve) {
                var finished = false;
                var timer = setTimeout(function () {
                    self.hush();
                    done(false, 'it never ended');
                }, speakMs + text.length * SPEAK_LETTER_MS);
                // Runs once: after a timeout or halt() the SDK may still settle, by then for a later speech.
                function done(said, problem) {
                    if (finished) return;
                    finished = true;
                    clearTimeout(timer);
                    if (session.endSpeech === done) session.endSpeech = null;
                    if (problem && self.session === session) self.diagnostics.warn('speech:', problem);
                    resolve(said);
                }
                session.endSpeech = done;
                Promise.resolve().then(function () {
                    return jibo.embodied.speech.speak(text, {});
                }).then(function (status) {
                    done(status !== 'STOPPED');
                }, function (error) {
                    done(false, error && error.message || String(error));
                });
            });
        }
        hush() {
            Promise.resolve().then(function () { return jibo.embodied.speech.stop(); }).catch(function () {});
        }
        // At the end of a question the picture fades out first, as long as the picture says, then the
        // skill closes (D65). Without a picture it closes at once. A close meanwhile (Be, "Hey Jibo")
        // ends the session, and the timer then does nothing.
        fadeAndLeave(session) {
            var self = this, ms = 0;
            try {
                ms = session.scene ? session.scene.fadeOut() || 0 : 0;
            } catch (error) {
                this.diagnostics.warn('picture:', error && error.message || error);
            }
            if (ms && fadeMs !== undefined) ms = fadeMs;
            if (!ms) {
                this.leave();
                return;
            }
            setTimeout(function () {
                if (self.session === session) self.leave();
            }, ms);
        }
        leave() {
            if (this.leaving) return;
            this.leaving = true;
            this.exit({noElementsOfSurprise: true});
        }
        // Stops everything this opening has under way; the picture stays until the view is gone.
        halt() {
            var session = this.session;
            this.session = null;
            if (!session) return;
            clearTimeout(session.opening);
            if (session.unwatch) session.unwatch();
            if (session.cancel) session.cancel();
            if (session.endSpeech) {
                this.hush();
                session.endSpeech(false);
            }
        }
        dropPicture(session) {
            if (!session || !session.scene) return;
            try {
                session.scene.destroy();
            } catch (error) {
                this.diagnostics.warn('picture:', error && error.message || error);
            }
            session.scene = null;
        }
        close(done) {
            done = done || function () {};
            this.waiting = null;
            if (this.closing) {
                this.closing.then(function () { done(); }, done);
                return;
            }
            var self = this, session = this.session;
            this.halt();
            this.closing = Promise.resolve().then(function () {
                var views = jibo.face.views, view = self.view;
                if (!view) return null;
                if (views.currentView !== view) {
                    if (view.state !== 'destroyed') self.disposeHidden(views, view);
                    return null;
                }
                return new Promise(function (resolve, reject) {
                    var timer = setTimeout(function () { reject(Error('look-it-up_view_close_timeout')); }, closeMs);
                    var change = {
                        remove: true, leaveEmpty: views.viewStackLength === 1, transitionClose: views.TRANSITION.OUT
                    };
                    views.changeView(change,
                        function () { clearTimeout(timer); resolve(); },
                        function () { clearTimeout(timer); reject(Error('look-it-up_view_close_failed')); });
                });
            }).then(function () { self.view = null; self.dropPicture(session); }, function (error) {
                self.diagnostics.warn('close:', error && error.message || error);
                self.view = null;
                self.dropPicture(session);
                throw error;
            });
            function finish(error) {
                var waiting = self.waiting;
                self.closing = null;
                self.waiting = null;
                self.leaving = false;
                done(error);
                if (waiting) self.open(waiting.result);
            }
            this.closing.then(function () { finish(); }, finish);
        }
        // Another view covers ours (for example "Hey Jibo"): tear down only our own hidden view.
        // This uses the SDK's private view internals; it throws when they are not as expected.
        disposeHidden(views, view) {
            var process = views._viewProcess, tween = jibo.face.tween;
            var busy = !process || process.active || process.processQueue && process.processQueue.length;
            var missing = !views.ComponentGroup || !views.STATE || !tween || typeof tween.stop !== 'function';
            if (busy || missing || !view.viewStateStacked) throw Error('look-it-up_hidden_view_cleanup_unavailable');
            var visited = [], parents = [], cursor = views.currentView;
            while (cursor) {
                if (visited.indexOf(cursor) >= 0) throw Error('look-it-up_view_parent_cycle');
                visited.push(cursor);
                if (cursor.pausedParent === view) parents.push(cursor);
                cursor = cursor.pausedParent;
            }
            parents.forEach(function (parent) { parent.pausedParent = view.pausedParent; });
            view.pausedParent = null;
            view.status = views.STATE.DESTROYED;
            views.ComponentGroup.prototype.destroy.call(view);
            if (view.stage) {
                tween.stop(view.stage);
                if (view.stage.parent) view.stage.parent.removeChild(view.stage);
                view.stage.destroy({children: true});
            }
            if (view.pauseOverlay) view.pauseOverlay.destroy();
            view.pauseOverlay = null;
            view._stage = null;
            view._viewManager = null;
            view._viewState = null;
        }
        destroy(done) { this.close(error => super.destroy(baseError => done(error || baseError))); }
    };
};
