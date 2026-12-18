'use strict';
// What is on the screen: the digital earth with, per state, the sweeping magnifying glass
// (searching), rings going out (speaking) or closing in (listening), or dimmed with a coloured ring
// (a problem), and the words below. One PIXI layer inside the skill's view; it moves until destroy(),
// or until fadeOut() has made it go before the skill closes.
var layout = require('./layout'), createArt = require('./art'), world = require('./world'), wrap = require('./question').wrap;

var TAU = Math.PI * 2;
var FRAME_MS = 30;              // the earth moves at most this often (about 30 times a second)
var RINGS = 3;
var MERIDIANS = 6;
var ERRORS_MAX = 30;            // bad frames in a row before the picture stands still
var FADE_MS = 600;              // rings fade in when they appear, and the listening rings out when the search begins
var GLASS_IN_MS = 600;          // the glass fades in and grows as the search begins (D61)
var GLASS_FADE_MS = 1000;       // from searching to speaking the glass fades out, over the wait for the voice
var WORDS_MS = 400;             // new words fade in
var GLASS_SMALL = 0.75;         // the glass's size when it is just appearing, of its full size
var VOICE_MS = 900;             // Jibo's voice starts about this long after the answer: the rings wait for it (D59)
var EASE_MS = 1000;             // a change of turning speed
// Before the skill closes the picture fades and shrinks to FADE_OUT_SIZE over FADE_OUT_MS: the face's own
// closing is short and its few frames on the robot can make the picture vanish at once (D65).
var FADE_OUT_MS = 600, FADE_OUT_SIZE = 0.7;
var LAND_MARGIN = 10;           // px of the earth: the faint land of a dot just outside the glass still shows

function frac(x) { return x - Math.floor(x); }
// 0 to 1 for p from 0 to 1, starting and ending slowly.
function smooth(p) { p = Math.min(1, Math.max(0, p)); return p * p * (3 - 2 * p); }
// The glass's size for how far it has appeared (0 to 1).
function glassSize(shown) { return GLASS_SMALL + (1 - GLASS_SMALL) * shown; }

// Where each dot of land lies on the globe: its longitude in radians, and the sine and cosine of its
// latitude (rows are evenly spaced in the sine, world.js).
var PLACES = [];
world.forEach(function (row, j) {
    var sin = 1 - 2 * (j + 0.5) / world.length, cos = Math.sqrt(1 - sin * sin);
    for (var i = 0; i < row.length; i++) {
        if (row[i] === '#') PLACES.push({lon: TAU * ((i + 0.5) / row.length - 0.5), y: -sin, cos: cos});
    }
});

// For every place, at turn `rot`: how much it faces us (the cosine of its longitude seen from the
// middle, 0 or less on the far side) and x, both earths' share, worked out once a turn.
var seen = {rot: null, facing: new Float32Array(PLACES.length), x: new Float32Array(PLACES.length)};
function project(rot) {
    if (seen.rot === rot) return seen;
    seen.rot = rot;
    PLACES.forEach(function (place, i) {
        var away = place.lon + TAU * rot;
        seen.facing[i] = Math.cos(away);
        seen.x[i] = place.cos * Math.sin(away);
    });
    return seen;
}

// deps: {PIXI, document, parent: the view's PIXI stage, log}; tests: {now(), frame(fn)}.
module.exports = function createScene(deps) {
    var PIXI = deps.PIXI, E = layout.earth, S = layout.searching;
    var now = deps.now || Date.now;
    var schedule = deps.frame || function (fn) { return requestAnimationFrame(fn); };
    var art = createArt(PIXI, deps.document), root = new PIXI.Container(), maps = [];
    var started = now(), state = 'idle', since = started, last = since, turn = E.rest, destroyed = false, errors = 0;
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
    var frames = {count: 0, gaps: 0, longest: 0, longestAt: 0, work: 0};    // this state's frames, for the log
    var texts = [], wordsKey = null;        // what the words on screen say, so the same words are not drawn again

    function sprite(picture, parent, x, y) {
        var s = new PIXI.Sprite(picture.texture);
        s.anchor.set(0.5, 0.5);
        s.scale.set(picture.scale, picture.scale);
        s.position.set(x || 0, y || 0);
        parent.addChild(s);
        return s;
    }
    function group(parent) { var c = new PIXI.Container(); parent.addChild(c); return c; }
    function disc(parent, r) {
        var g = new PIXI.Graphics();
        g.beginFill(0xffffff); g.drawCircle(0, 0, r); g.endFill();
        parent.addChild(g);
        return g;
    }

    var pictures = {sphere: art.sphere(), parallels: art.parallels(), land: art.land(), dot: art.dot(), rim: art.rim()};
    // An earth with (0, 0) in its middle. turnTo() turns the land and the meridians: each dot is placed
    // where it lies on the sphere and narrowed as it turns away (D53), so the land curves round.
    function createEarth(parent) {
        var all = group(parent);
        sprite(pictures.sphere, all);
        // Inside the mask, bottom to top: the faint land, the grid (parallels and meridians), the dots.
        var map = group(all), lands = group(map);
        sprite(pictures.parallels, map);
        var lines = new PIXI.Graphics();
        map.addChild(lines);
        var dots = group(map), turned = null, tints = {};
        var marks = PLACES.map(function (place) {
            var y = E.r * place.y, land = sprite(pictures.land, lands, 0, y);
            if (!(y in tints)) tints[y] = art.landTint(y);      // one colour a row
            land.tint = tints[y];
            return {y: y, land: land, dot: sprite(pictures.dot, dots, 0, y)};
        });
        map.mask = disc(all, E.r - 1);
        maps.push(map);
        sprite(pictures.rim, all);
        return {
            all: all,
            // rot: what faces us, in turns (layout.js); 0 is Greenwich. window, when given: only the land
            // within {x, y, r} of this earth is shown (what the glass shows of it).
            turnTo: function (rot, window) {
                if (rot === turned && !window) return;
                var at = project(rot);
                marks.forEach(function (mark, i) {
                    var facing = at.facing[i], x = E.r * at.x[i], show = facing > 0;
                    if (show && window) show = Math.pow(x - window.x, 2) + Math.pow(mark.y - window.y, 2) < window.r * window.r;
                    mark.land.visible = mark.dot.visible = show;
                    if (!show) return;
                    mark.land.x = mark.dot.x = x;
                    mark.land.scale.x = pictures.land.scale * facing;
                    mark.dot.scale.x = pictures.dot.scale * facing;
                });
                if (rot === turned) return;
                turned = rot;
                lines.clear();
                lines.lineStyle(3, 0x25F2FB, 0.3);
                for (var k = 0; k < MERIDIANS; k++) {
                    var width = Math.max(1, E.r * Math.abs(Math.cos(Math.PI * k / MERIDIANS + TAU * rot)));
                    lines.drawEllipse(0, 0, width, E.r);
                }
            }
        };
    }

    var rings = group(root), ringPicture = art.ring('cyan', 242, 7), ringList = [];
    for (var i = 0; i < RINGS; i++) ringList.push(sprite(ringPicture, rings, E.x, E.y));
    var earth = createEarth(root);
    var shade = sprite(art.shade(), root), alarm = {};
    ['orange', 'amber', 'pink'].forEach(function (name) {
        alarm[name] = sprite(art.ring(name, layout.problem.ringR, 8), root, E.x, layout.problem.y);
    });
    // The glass shows the same earth again, larger around the glass's middle. It is made here, before
    // anything moves: made at the first search it stalled the picture for about 100 ms on the robot.
    var lens = group(root);
    sprite(art.handle(), lens);
    var inside = group(lens), enlarged = createEarth(inside);
    enlarged.all.scale.set(S.zoom, S.zoom);
    inside.mask = disc(lens, S.lensR);
    maps.push(inside);
    sprite(art.glass(), lens);
    var sparkle = sprite(art.sparkle(), lens, -44, -46);
    sparkle.alpha = 0.9;
    var words = group(root);

    function measure(size, family) {
        var ctx = deps.document.createElement('canvas').getContext('2d');
        ctx.font = size + 'px "' + family + '"';
        return function (text) { return ctx.measureText(text).width; };
    }
    function clearWords() {
        texts.forEach(function (text) { text.destroy(true); });
        texts = [];
    }
    function write(value, spec, family, fill, y) {
        var text = new PIXI.Text(value, {fontFamily: family, fontSize: spec.size, fill: fill, align: 'center',
            lineHeight: spec.line || spec.size * 1.2, fontWeight: family === layout.font.title ? 'bold' : 'normal'});
        text.anchor.set(0.5, 0.5);
        text.position.set(spec.x, y);
        words.addChild(text);
        texts.push(text);
    }
    function showQuestion(question) {
        var Q = layout.question, font = layout.font.body;
        var lines = wrap('\u201C' + question + '\u201D', measure(Q.size, font), Q.width, Q.lines), end = lines.length - 1;
        if (!/\u201D$/.test(lines[end])) lines[end] += '\u201D';        // the cut took the closing quote
        write(lines.join('\n'), Q, font, layout.color.muted, Q.y);
    }
    function showProblem(problem) {
        var T = layout.title, B = layout.body;
        write(problem.title, T, layout.font.title, layout.color.text, T.y);
        var lines = wrap(problem.body, measure(B.size, layout.font.body), B.width, B.lines);
        write(lines.join('\n'), B, layout.font.body, layout.color.muted, B.y + (lines.length - 1) * B.line / 2);
    }

    // One log line a state: how often the picture moved, so the robot's syslog shows whether it keeps up.
    function report() {
        if (frames.count > 1 && state !== 'idle') {
            deps.log.info('picture', state + ':', frames.count, 'frames, every', Math.round(frames.gaps / (frames.count - 1)), 'ms, longest',
                Math.round(frames.longest), 'ms at', (frames.longestAt / 1000).toFixed(1), 's, drawing', (frames.work / frames.count).toFixed(1), 'ms');
        }
        frames = {count: 0, gaps: 0, longest: 0, longestAt: 0, work: 0};
    }
    function turnSpeed(name) {
        if (name === 'searching') return 1 / S.turnMs;
        return name === 'speaking' ? 1 / layout.speaking.turnMs : 0;
    }
    // Shows one state: what belongs to it is visible, the rest is not.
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
        var size = problem ? P.r / E.r : 1, y = problem ? P.y : E.y;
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
            if (left > 0) return ringFrame('listening', time - listenSince, smooth((time - listenSince) / FADE_MS) * left);
            ringsOut = false;
            if (state !== 'listening' && state !== 'speaking') { rings.visible = false; return; }
        }
        ringFrame(ringKind, time - ringsPhase, smooth((time - ringsSince) / FADE_MS));
    }
    // One frame of rings of a kind, t ms into their beat, at `shown` of their strength.
    function ringFrame(kind, t, shown) {
        var out = kind === 'speaking', spec = out ? layout.speaking : layout.listening;
        ringList.forEach(function (ring, i) {
            var p = frac(t / spec.ringMs + i / RINGS);
            var r = out ? spec.from + spec.grow * p : spec.from - spec.shrink * p;
            ring.scale.set(r / 242, r / 242);
            ring.alpha = (out ? 0.75 * (1 - p) * (1 - p) : 1.5 * p * (1 - p)) * shown;
        });
    }
    // The glass sweeps round the earth. As the search begins it fades in and grows from the middle,
    // the reverse of how it leaves.
    function drawLens(time) {
        var p = (time - sweepSince) / S.sweepMs, grown = smooth((time - sweepSince) / GLASS_IN_MS);
        if (!fading) {
            lens.alpha = grown;
            lens.scale.set(glassSize(grown), glassSize(grown));
        }
        var x = grown * S.sweepX * Math.sin(TAU * p), y = grown * S.sweepY * Math.sin(TAU * 2 * p + 0.6) - S.lift;
        lens.position.set(E.x + x, E.y + y);
        enlarged.all.position.set(-x * S.zoom, -y * S.zoom);
        enlarged.turnTo(turn, {x: x, y: y, r: S.lensR / S.zoom + LAND_MARGIN});
        var size = (22 + 9 * Math.sin(TAU * 3 * p)) / 32;
        sparkle.scale.set(size, size);
    }
    // The glass leaves as the answer comes: it fades and shrinks a little where it is.
    function fadeLens(t) {
        var p = smooth(t / GLASS_FADE_MS);
        if (p >= 1) { fading = false; lens.visible = false; return; }
        var size = glassSize(fadeFrom) * (1 - 0.25 * p);
        lens.alpha = fadeFrom * (1 - p);
        lens.scale.set(size, size);
    }
    function draw(time) {
        var t = time - since, step = time - last;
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
            Object.keys(alarm).forEach(function (name) { alarm[name].alpha = 0.65 + 0.35 * Math.sin(TAU * t / layout.problem.pulseMs); });
        }
    }
    // Fades and shrinks the whole picture around the screen's middle; false once it is gone, so the
    // rest is not drawn while the face closes the view.
    function drawFade(time) {
        var p = smooth((time - fadeSince) / FADE_OUT_MS), size = 1 - (1 - FADE_OUT_SIZE) * p;
        root.alpha = 1 - p;
        root.scale.set(size, size);
        root.visible = p < 1;
        return root.visible;
    }
    function tick() {
        if (destroyed) return;
        var time = now();
        if (time - last >= FRAME_MS) {
            if (frames.count) {
                frames.gaps += time - last;
                if (time - last > frames.longest) { frames.longest = time - last; frames.longestAt = time - since; }
            }
            frames.count++;
            try { draw(time); errors = 0; frames.work += now() - time; } catch (error) {
                if (++errors >= ERRORS_MAX) { deps.log.warn('the picture stopped:', error && error.message || error); return; }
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
            show('listening', 'ask ' + prompt, function () { write(prompt, layout.question, layout.font.body, layout.color.muted, layout.question.y); });
        },
        searching: function (question) { show('searching', 'question ' + question, function () { showQuestion(question); }); },
        speaking: function (question) { show('speaking', 'question ' + question, function () { showQuestion(question); }); },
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
