'use strict';
// What is on the screen: the digital earth with, per state, the sweeping magnifying glass
// (searching), rings going out (speaking) or closing in (listening), or dimmed with a coloured ring
// (a problem), and the words below. One PIXI layer inside the skill's view; it moves until destroy(),
// or until fadeOut() has made it go before the skill closes.
var layout = require('./layout'), createArt = require('./art'), createEarth = require('./earth');
var PROBLEMS = require('./lines').PROBLEMS;

var TAU = Math.PI * 2;
var FRAME_MS = 30;              // the earth moves at most this often (about 30 times a second)
var RINGS = 3;
var RING_R = 242;               // the radius the rings' picture is painted at; each frame scales it
var ERRORS_MAX = 30;            // bad frames in a row before the picture stands still
var FADE_MS = 600;              // rings fade in when they appear, and the listening rings out when the search begins
var GLASS_IN_MS = 600;          // the glass fades in and grows as the search begins (D61)
var GLASS_FADE_MS = 1000;       // from searching to speaking the glass fades out, over the wait for the voice
var WORDS_MS = 400;             // new words fade in
var GLASS_SMALL = 0.75;         // the glass's size when it is just appearing, of its full size
var GLASS_SHRINK = 0.25;        // as it leaves the glass shrinks by this share of its size
var VOICE_MS = 900;             // Jibo's voice starts about this long after the answer: the rings wait for it (D59)
var EASE_MS = 1000;             // a change of turning speed
// Before the skill closes the picture fades and shrinks to FADE_OUT_SIZE over FADE_OUT_MS: the face's own
// closing is short and its few frames on the robot can make the picture vanish at once (D65).
var FADE_OUT_MS = 600, FADE_OUT_SIZE = 0.7;
var LAND_MARGIN = 10;           // px of the earth: the faint land of a dot just outside the glass still shows
// The glass's sparkle sits on its shine, upper left, and twinkles three times a round, its points 13
// to 31 px out (the picture's are 32).
var SPARKLE_X = -44, SPARKLE_Y = -46;
var SPARKLE_SIZE = 22 / 32, SPARKLE_TWINKLE = 9 / 32, SPARKLE_TWINKLES = 3;
var ALARM_ALPHA = 0.65, ALARM_PULSE = 0.35;     // the problem ring pulses between alpha 0.3 and 1

function frac(x) { return x - Math.floor(x); }
// 0 to 1 for p from 0 to 1, starting and ending slowly.
function smooth(p) { p = Math.min(1, Math.max(0, p)); return p * p * (3 - 2 * p); }
// The glass's size for how far it has appeared (0 to 1).
function glassSize(shown) { return GLASS_SMALL + (1 - GLASS_SMALL) * shown; }
// A ring's alpha at p of its beat: speaking rings start strong and fade as they spread, listening
// rings come and go as they close in, strongest (3/8) half way.
function ringAlpha(out, p) { return out ? 0.75 * (1 - p) * (1 - p) : 1.5 * p * (1 - p); }

// The colours of the problem rings: every colour lines.js gives a problem, once.
var ALARM_COLORS = [];
Object.keys(PROBLEMS).forEach(function (key) {
    var color = PROBLEMS[key].color;
    if (ALARM_COLORS.indexOf(color) < 0) ALARM_COLORS.push(color);
});

// How often the picture moved in one state, for one log line a state: the robot's syslog then shows
// whether it keeps up.
function frameStats() {
    var count, gaps, longest, longestAt, work;
    function reset() { count = gaps = longest = longestAt = work = 0; }
    reset();
    return {
        reset: reset,
        // A frame `gap` ms after the one before, `at` ms into the state.
        frame: function (gap, at) {
            if (count) {
                gaps += gap;
                if (gap > longest) {
                    longest = gap;
                    longestAt = at;
                }
            }
            count++;
        },
        worked: function (ms) { work += ms; },
        log: function (log, state) {
            if (count < 2) return;
            log.info('picture', state + ':', count, 'frames, every', Math.round(gaps / (count - 1)), 'ms,',
                'longest', Math.round(longest), 'ms at', (longestAt / 1000).toFixed(1), 's,',
                'drawing', (work / count).toFixed(1), 'ms');
        }
    };
}

// deps: {PIXI, document, parent: the view's PIXI stage, log}; tests: {now(), frame(fn)}.
module.exports = function createScene(deps) {
    var PIXI = deps.PIXI, E = layout.earth, S = layout.searching;
    var now = deps.now || Date.now;
    var schedule = deps.frame || function (fn) { return requestAnimationFrame(fn); };
    var art = createArt(PIXI, deps.document);
    var root = new PIXI.Container();
    var maps = [];                      // the masked containers: their masks go before a destroy
    var started = now();
    var state = 'idle', since = started, last = since;
    var turn = E.rest;
    var destroyed = false;
    var errors = 0;                     // bad frames in a row
    var speed = 0, speedFrom = 0;       // turns a millisecond, now and when the state began
    var sweepSince = since, fading = false;
    var fadeFrom = 1;                   // how far the glass had appeared when it began to leave
    // The rings of the current state: which, the start of their beat, and when they start to fade in
    // (after a search VOICE_MS later).
    var ringKind = 'listening', ringsPhase = since, ringsSince = since;
    // The listening rings fading out as a search begins, also while the answer's rings wait for the voice.
    var ringsOut = false, ringsOutSince = since, listenSince = since;
    var wordsSince = since;
    var fadeSince = null;               // when the picture began to fade out (fadeOut())
    var frames = frameStats();
    var texts = [], wordsKey = null;        // what the words on screen say, so the same words are not drawn again

    function sprite(picture, parent, x, y) {
        var s = new PIXI.Sprite(picture.texture);
        s.anchor.set(0.5, 0.5);
        s.scale.set(picture.scale, picture.scale);
        s.position.set(x || 0, y || 0);
        parent.addChild(s);
        return s;
    }
    function group(parent) {
        var c = new PIXI.Container();
        parent.addChild(c);
        return c;
    }
    function disc(parent, r) {
        var g = new PIXI.Graphics();
        g.beginFill(0xffffff);
        g.drawCircle(0, 0, r);
        g.endFill();
        parent.addChild(g);
        return g;
    }

    var kit = {
        PIXI: PIXI, sprite: sprite, group: group, disc: disc, landTint: art.landTint,
        pictures: {
            sphere: art.sphere(), parallels: art.parallels(), land: art.land(), dot: art.dot(), rim: art.rim()
        }
    };
    function addEarth(parent) {
        var made = createEarth(kit, parent);
        maps.push(made.map);
        return made;
    }

    var rings = group(root);
    var ringPicture = art.ring('cyan', RING_R, 7), ringList = [];
    for (var i = 0; i < RINGS; i++) ringList.push(sprite(ringPicture, rings, E.x, E.y));
    var earth = addEarth(root);
    var shade = sprite(art.shade(), root);
    var alarm = {};
    ALARM_COLORS.forEach(function (name) {
        alarm[name] = sprite(art.ring(name, layout.problem.ringR, 8), root, E.x, layout.problem.y);
    });
    // The glass shows the same earth again, larger around the glass's middle. Made before anything
    // moves, so the first search does not stall (D59).
    var lens = group(root);
    sprite(art.handle(), lens);
    var inside = group(lens);
    var enlarged = addEarth(inside);
    enlarged.all.scale.set(S.zoom, S.zoom);
    inside.mask = disc(lens, S.lensR);
    maps.push(inside);
    sprite(art.glass(), lens);
    var sparkle = sprite(art.sparkle(), lens, SPARKLE_X, SPARKLE_Y);
    sparkle.alpha = 0.9;
    var words = group(root);

    function clearWords() {
        texts.forEach(function (text) { text.destroy(true); });
        texts = [];
    }
    // One style per text block, to measure and to draw with. PIXI does not wrap when drawing: the
    // lines are wrapped and cut here (D21).
    function textStyle(spec, family, fill) {
        return new PIXI.TextStyle({
            fontFamily: family, fontSize: spec.size, fill: fill, align: 'center',
            lineHeight: spec.line || spec.size * 1.2,
            fontWeight: family === layout.font.title ? 'bold' : 'normal',
            wordWrapWidth: spec.width, breakWords: true
        });
    }
    // The text in lines of the block's width, at most spec.lines; `tail` ends a cut last line.
    function wrap(text, spec, style, tail) {
        function fits(line) { return PIXI.TextMetrics.measureText(line, style).width <= spec.width; }
        var lines = PIXI.TextMetrics.measureText(text, style, true).lines;
        return layout.cutLines(lines, spec.lines, fits, tail);
    }
    function write(value, spec, style, y) {
        var text = new PIXI.Text(value, style);
        text.anchor.set(0.5, 0.5);
        text.position.set(spec.x, y);
        words.addChild(text);
        texts.push(text);
    }
    function showPrompt(prompt) {
        var Q = layout.question;
        write(prompt, Q, textStyle(Q, layout.font.body, layout.color.muted), Q.y);
    }
    function showQuestion(question) {
        var Q = layout.question, style = textStyle(Q, layout.font.body, layout.color.muted);
        var lines = wrap('\u201C' + question + '\u201D', Q, style, '\u201D');
        write(lines.join('\n'), Q, style, Q.y);
    }
    function showProblem(problem) {
        var T = layout.title, B = layout.body;
        write(problem.title, T, textStyle(T, layout.font.title, layout.color.text), T.y);
        var style = textStyle(B, layout.font.body, layout.color.muted);
        var lines = wrap(problem.body, B, style);
        write(lines.join('\n'), B, style, B.y + (lines.length - 1) * B.line / 2);
    }

    function report() {
        if (state !== 'idle') frames.log(deps.log, state);
        frames.reset();
    }
    function turnSpeed(name) {
        if (name === 'searching') return 1 / S.turnMs;
        return name === 'speaking' ? 1 / layout.speaking.turnMs : 0;
    }
    function enter(next) {
        report();
        fading = state === 'searching' && next === 'speaking';
        if (fading) fadeFrom = lens.alpha;      // the glass's alpha is how far it has appeared
        if (state === 'listening' && next === 'searching') {
            ringsOut = true;
            ringsOutSince = now();
        } else if (next !== 'speaking') ringsOut = false;
        state = next;
        since = now();
        // Still states set their own turn, so they stop at once; moving states ease from the current speed.
        speedFrom = turnSpeed(state) ? speed : 0;
        var problem = state === 'problem', P = layout.problem;
        if (state === 'listening' || state === 'speaking') {
            ringKind = state;
            ringsPhase = since;
            ringsSince = fading ? since + VOICE_MS : since;
            if (state === 'listening') listenSince = since;
        }
        rings.visible = state === 'listening' || state === 'speaking' || ringsOut;
        if (state === 'searching' && !lens.visible) sweepSince = since;
        lens.visible = state === 'searching' || fading;
        shade.visible = problem;
        shade.alpha = P.dim;
        Object.keys(alarm).forEach(function (name) { alarm[name].visible = false; });
        var size = problem ? P.r / E.r : 1;
        var y = problem ? P.y : E.y;
        earth.all.position.set(E.x, y);
        earth.all.scale.set(size, size);
        shade.position.set(E.x, y);
        shade.scale.set(size, size);
        if (state === 'listening') turn = E.rest;
        if (problem) turn = P.rot;
    }

    function drawRings(time) {
        if (ringsOut) {
            var left = 1 - smooth((time - ringsOutSince) / FADE_MS);
            if (left > 0) {
                var shown = smooth((time - listenSince) / FADE_MS) * left;
                return ringFrame('listening', time - listenSince, shown);
            }
            ringsOut = false;
            if (state !== 'listening' && state !== 'speaking') {
                rings.visible = false;
                return;
            }
        }
        ringFrame(ringKind, time - ringsPhase, smooth((time - ringsSince) / FADE_MS));
    }
    function ringFrame(kind, t, shown) {
        var out = kind === 'speaking';
        var spec = out ? layout.speaking : layout.listening;
        ringList.forEach(function (ring, i) {
            var p = frac(t / spec.ringMs + i / RINGS);
            var r = out ? spec.from + spec.grow * p : spec.from - spec.shrink * p;
            ring.scale.set(r / RING_R, r / RING_R);
            ring.alpha = ringAlpha(out, p) * shown;
        });
    }
    // The glass sweeps round the earth. As the search begins it fades in and grows from the middle,
    // the reverse of how it leaves.
    function drawLens(time) {
        var p = (time - sweepSince) / S.sweepMs;
        var grown = smooth((time - sweepSince) / GLASS_IN_MS);
        if (!fading) {
            lens.alpha = grown;
            lens.scale.set(glassSize(grown), glassSize(grown));
        }
        var x = grown * S.sweepX * Math.sin(TAU * p);
        var y = grown * S.sweepY * Math.sin(TAU * 2 * p + 0.6) - S.lift;
        lens.position.set(E.x + x, E.y + y);
        enlarged.all.position.set(-x * S.zoom, -y * S.zoom);
        enlarged.turnTo(turn, {x: x, y: y, r: S.lensR / S.zoom + LAND_MARGIN});
        var size = SPARKLE_SIZE + SPARKLE_TWINKLE * Math.sin(TAU * SPARKLE_TWINKLES * p);
        sparkle.scale.set(size, size);
    }
    function fadeLens(t) {
        var p = smooth(t / GLASS_FADE_MS);
        if (p >= 1) {
            fading = false;
            lens.visible = false;
            return;
        }
        var size = glassSize(fadeFrom) * (1 - GLASS_SHRINK * p);
        lens.alpha = fadeFrom * (1 - p);
        lens.scale.set(size, size);
    }
    function draw(time) {
        var t = time - since;
        var step = time - last;
        last = time;
        if (fadeSince !== null && !drawFade(time)) return;
        words.alpha = smooth((time - wordsSince) / WORDS_MS);      // first, so the words show even if the rest fails
        speed = speedFrom + (turnSpeed(state) - speedFrom) * smooth(t / EASE_MS);
        if (speed) turn = frac(turn + step * speed);
        earth.turnTo(turn);
        if (rings.visible) drawRings(time);
        if (fading) fadeLens(t);
        if (lens.visible) drawLens(time);
        if (state === 'problem') {
            var pulse = ALARM_ALPHA + ALARM_PULSE * Math.sin(TAU * t / layout.problem.pulseMs);
            Object.keys(alarm).forEach(function (name) { alarm[name].alpha = pulse; });
        }
    }
    // Fades and shrinks the whole picture around the screen's middle; false once it is gone, so the
    // rest is not drawn while the face closes the view.
    function drawFade(time) {
        var p = smooth((time - fadeSince) / FADE_OUT_MS);
        var size = 1 - (1 - FADE_OUT_SIZE) * p;
        root.alpha = 1 - p;
        root.scale.set(size, size);
        root.visible = p < 1;
        return root.visible;
    }
    function tick() {
        if (destroyed) return;
        var time = now();
        if (time - last >= FRAME_MS) {
            frames.frame(time - last, time - since);
            try {
                draw(time);
                errors = 0;
                frames.worked(now() - time);
            } catch (error) {
                if (++errors >= ERRORS_MAX) {
                    deps.log.warn('the picture stopped:', error && error.message || error);
                    return;
                }
            }
        }
        schedule(tick);
    }

    // key: what the words say; the same key keeps the words on screen (searching, then speaking), null
    // always draws them again (problems). The prefixes keep the prompt apart from a question with its text.
    function show(next, key, fill) {
        if (destroyed) return;
        enter(next);
        if (key === null || key !== wordsKey) {
            clearWords();
            fill();
            wordsSince = since;
        }
        wordsKey = key;
        draw(now());
    }
    var made = now() - started;
    enter('idle');
    draw(since);
    deps.parent.addChild(root);
    deps.log.info('picture made in', Math.round(made), 'ms');
    schedule(tick);
    return {
        listening: function (prompt) {
            show('listening', 'ask ' + prompt, function () { showPrompt(prompt); });
        },
        searching: function (question) {
            show('searching', 'question ' + question, function () { showQuestion(question); });
        },
        speaking: function (question) {
            show('speaking', 'question ' + question, function () { showQuestion(question); });
        },
        // problem: an entry of lines.PROBLEMS.
        problem: function (problem) {
            show('problem', null, function () { showProblem(problem); });
            alarm[problem.color].visible = true;
        },
        // The skill is about to close: the picture fades out. Returns how long that takes (ms).
        fadeOut: function () {
            if (destroyed) return 0;
            if (fadeSince !== null) return Math.max(0, fadeSince + FADE_OUT_MS - now());
            fadeSince = now();
            var W = layout.screen.width / 2, H = layout.screen.height / 2;
            root.pivot.set(W, H);
            root.position.set(W, H);
            return FADE_OUT_MS;
        },
        destroy: function () {
            if (destroyed) return;
            destroyed = true;
            report();
            if (root.transform) {                                   // else the SDK has freed the layer with its view
                clearWords();
                maps.forEach(function (map) { map.mask = null; });  // a destroyed mask breaks PIXI's render
                if (root.parent) root.parent.removeChild(root);
                root.destroy({children: true});
            }
            art.destroy();
        }
    };
};
