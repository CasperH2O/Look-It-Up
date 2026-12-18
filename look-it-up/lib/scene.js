'use strict';
// What is on the screen: the digital earth with, per state, the sweeping magnifying glass
// (searching), rings going out (speaking) or closing in (listening), or dimmed with a coloured ring
// (a problem), and the words below. One PIXI layer inside the skill's view; it moves until destroy().
var layout = require('./layout'), createArt = require('./art'), world = require('./world'), wrap = require('./question').wrap;

var TAU = Math.PI * 2;
var FRAME_MS = 30;              // the earth moves at most this often (about 30 times a second)
var RINGS = 3;
var MERIDIANS = 6;
var ERRORS_MAX = 30;            // bad frames in a row before the picture stands still
var LAND_MARGIN = 10;           // px of the earth: the faint land of a dot just outside the glass still shows

function frac(x) { return x - Math.floor(x); }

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
    var state = 'idle', since = now(), last = since, turn = E.rest, destroyed = false, errors = 0;
    var texts = [];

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
    // The glass shows the same earth again, larger around the glass's middle.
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

    // Shows one state: what belongs to it is visible, the rest is not.
    function enter(next) {
        state = next;
        since = now();
        clearWords();
        var problem = state === 'problem', P = layout.problem;
        rings.visible = state === 'listening' || state === 'speaking';
        lens.visible = state === 'searching';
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

    function drawRings(t) {
        var out = state === 'speaking', spec = out ? layout.speaking : layout.listening;
        ringList.forEach(function (ring, i) {
            var p = frac(t / spec.ringMs + i / RINGS);
            var r = out ? spec.from + spec.grow * p : spec.from - spec.shrink * p;
            ring.scale.set(r / 242, r / 242);
            ring.alpha = out ? 0.75 * (1 - p) * (1 - p) : 1.5 * p * (1 - p);
        });
    }
    function drawLens(t) {
        var p = t / S.sweepMs;
        var x = S.sweepX * Math.sin(TAU * p), y = S.sweepY * Math.sin(TAU * 2 * p + 0.6) - S.lift;
        lens.position.set(E.x + x, E.y + y);
        enlarged.all.position.set(-x * S.zoom, -y * S.zoom);
        enlarged.turnTo(turn, {x: x, y: y, r: S.lensR / S.zoom + LAND_MARGIN});
        var size = (22 + 9 * Math.sin(TAU * 3 * p)) / 32;
        sparkle.scale.set(size, size);
    }
    function draw(time) {
        var t = time - since, step = time - last;
        last = time;
        if (state === 'searching') turn = frac(turn + step / S.turnMs);
        if (state === 'speaking') turn = frac(turn + step / layout.speaking.turnMs);
        earth.turnTo(turn);
        if (rings.visible) drawRings(t);
        if (lens.visible) drawLens(t);
        if (state === 'problem') {
            Object.keys(alarm).forEach(function (name) { alarm[name].alpha = 0.65 + 0.35 * Math.sin(TAU * t / layout.problem.pulseMs); });
        }
    }
    function tick() {
        if (destroyed) return;
        var time = now();
        if (time - last >= FRAME_MS) {
            try { draw(time); errors = 0; } catch (error) {
                if (++errors >= ERRORS_MAX) { deps.log.warn('the picture stopped:', error && error.message || error); return; }
            }
        }
        schedule(tick);
    }

    function show(next, fill) {
        if (destroyed) return;
        enter(next);
        fill();
        draw(now());
    }
    enter('idle');
    draw(since);
    deps.parent.addChild(root);
    schedule(tick);
    return {
        listening: function (prompt) {
            show('listening', function () { write(prompt, layout.question, layout.font.body, layout.color.muted, layout.question.y); });
        },
        searching: function (question) { show('searching', function () { showQuestion(question); }); },
        speaking: function (question) { show('speaking', function () { showQuestion(question); }); },
        // problem: an entry of lines.PROBLEMS.
        problem: function (problem) {
            show('problem', function () { showProblem(problem); alarm[problem.color].visible = true; });
        },
        destroy: function () {
            if (destroyed) return;
            destroyed = true;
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
