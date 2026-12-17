'use strict';
// The pictures of the earth, the magnifying glass and the rings, each painted once on a 2D canvas
// and used as a PIXI texture (PIXI 4 draws smooth shapes poorly on the robot). Nothing here moves.
var layout = require('./layout');

var SCALE = 1.5;                // the glass enlarges the earth, so it is painted larger than shown
var PERIOD = 3.2;               // the map repeats after this many earth radii
var DOT_STEP = 13, DOT_R = 3.7; // the map's dots, in pixels of the earth on the screen
var TAU = Math.PI * 2;

// Continents in units of the earth's radius, for canvas paths: [start, then quadratic curves].
var CONTINENTS = [
    [[-1.3, -0.4], [-1.0, -0.8, -0.5, -0.6], [-0.3, -0.2, -0.6, 0.1], [-0.9, 0.5, -1.1, 0.2], [-1.4, 0, -1.3, -0.4]],
    [[-0.1, -0.7], [0.3, -0.9, 0.6, -0.5], [0.5, -0.1, 0.7, 0.3], [0.4, 0.8, 0.1, 0.5], [-0.1, 0.1, -0.2, -0.2], [-0.3, -0.5, -0.1, -0.7]],
    [[0.9, -0.3], [1.2, -0.5, 1.4, -0.2], [1.3, 0.3, 1.0, 0.4], [0.8, 0.1, 0.9, -0.3]],
    [[-0.5, 0.55], [-0.2, 0.45, 0, 0.65], [-0.2, 0.85, -0.5, 0.75], [-0.5, 0.65, -0.5, 0.55]],
    [[0.3, -0.95], [0.6, -1, 0.8, -0.8], [0.5, -0.7, 0.3, -0.95]]
];

module.exports = function createArt(PIXI, document) {
    var textures = [];
    // A canvas of width x height pixels with (0, 0) in its middle, painted at `scale`.
    function paint(width, height, scale, draw) {
        var canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
        canvas.width = Math.ceil(width * scale);
        canvas.height = Math.ceil(height * scale);
        ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
        draw(ctx);
        var texture = PIXI.Texture.fromCanvas(canvas);
        textures.push(texture);
        return {texture: texture, scale: 1 / scale};
    }
    function disc(ctx, r, fill, alpha) {
        ctx.globalAlpha = alpha === undefined ? 1 : alpha;
        ctx.fillStyle = fill;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
    }
    function circle(ctx, r, width, stroke, alpha) {
        ctx.globalAlpha = alpha;
        ctx.lineWidth = width; ctx.strokeStyle = stroke;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
    }
    function vertical(ctx, r, pair) {
        var fill = ctx.createLinearGradient(0, -r, 0, r);
        fill.addColorStop(0, pair[0]); fill.addColorStop(1, pair[1]);
        return fill;
    }
    function radial(ctx, x, y, r, stops) {
        var fill = ctx.createRadialGradient(x, y, 0, x, y, r);
        stops.forEach(function (stop) { fill.addColorStop(stop[0], stop[1]); });
        return fill;
    }
    var R = layout.earth.r, L = layout.searching.lensR, cyan = layout.gradient.cyan;

    return {
        period: PERIOD * R,
        // The sphere with its parallels, under everything that turns.
        sphere: function () {
            return paint(2 * R + 8, 2 * R + 8, SCALE, function (ctx) {
                disc(ctx, R, '#05071A');
                disc(ctx, R, vertical(ctx, R, layout.gradient.blue), 0.55);
                ctx.save();
                ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.clip();
                ctx.strokeStyle = layout.color.accent; ctx.globalAlpha = 0.3; ctx.lineWidth = 3;
                [-0.62, -0.31, 0, 0.31, 0.62].forEach(function (v) {
                    ctx.beginPath(); ctx.ellipse(0, v * R, R * Math.sqrt(1 - v * v), R * 0.1, 0, 0, TAU); ctx.stroke();
                });
                ctx.restore();
            });
        },
        // One period of the map: continents filled faintly and covered in dots.
        map: function () {
            return paint(PERIOD * R, 2 * R, SCALE, function (ctx) {
                CONTINENTS.forEach(function (shape) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.moveTo(shape[0][0] * R, shape[0][1] * R);
                    shape.slice(1).forEach(function (c) { ctx.quadraticCurveTo(c[0] * R, c[1] * R, c[2] * R, c[3] * R); });
                    ctx.closePath();
                    ctx.globalAlpha = 0.5; ctx.fillStyle = layout.gradient.blue[0]; ctx.fill();
                    ctx.clip();
                    ctx.globalAlpha = 1; ctx.fillStyle = '#2BEFDC';
                    for (var x = -21 * DOT_STEP; x < PERIOD * R / 2; x += DOT_STEP) {
                        for (var y = -14 * DOT_STEP; y < R; y += DOT_STEP) {
                            ctx.beginPath(); ctx.arc(x + DOT_STEP / 2, y + DOT_STEP / 2, DOT_R, 0, TAU); ctx.fill();
                        }
                    }
                    ctx.restore();
                });
            });
        },
        // The shadow on the sphere and its bright rim, over everything that turns.
        rim: function () {
            return paint(2 * R + 40, 2 * R + 40, SCALE, function (ctx) {
                disc(ctx, R, radial(ctx, -0.2 * R, -0.3 * R, 1.5 * R, [[0, 'rgba(0,0,0,0)'], [0.55, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.55)']]));
                circle(ctx, R, 5, layout.color.accent, 0.9);
                circle(ctx, R + 12, 3, layout.color.accent, 0.25);
            });
        },
        ring: function (name, r, width) {
            return paint(2 * r + width + 4, 2 * r + width + 4, 1, function (ctx) {
                circle(ctx, r, width, vertical(ctx, r, layout.gradient[name]), 1);
            });
        },
        // Black over the earth: on the black screen this is the earth dimmed.
        shade: function () {
            return paint(2 * R + 40, 2 * R + 40, 1, function (ctx) { disc(ctx, R + 16, '#000000'); });
        },
        // The glass: its handle and dark back below the enlarged earth, its shine and frame above.
        handle: function () {
            return paint(5 * L, 5 * L, 1, function (ctx) {
                ctx.save();
                ctx.rotate(-Math.PI / 4);
                ctx.translate(0, 0.9 * L);
                ctx.fillStyle = (function () {
                    var fill = ctx.createLinearGradient(0, 0, 0, 1.05 * L);
                    fill.addColorStop(0, cyan[0]); fill.addColorStop(1, cyan[1]);
                    return fill;
                })();
                var half = 0.15 * L;
                ctx.beginPath();
                ctx.arc(0, half, half, Math.PI, TAU);
                ctx.arc(0, 1.05 * L - half, half, 0, Math.PI);
                ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#4A4B55';
                ctx.fillRect(-0.13 * L, -0.12 * L, 0.26 * L, 0.2 * L);
                ctx.restore();
                disc(ctx, L, '#15141C');
            });
        },
        glass: function () {
            return paint(2 * L + 8, 2 * L + 8, 1, function (ctx) {
                disc(ctx, L, radial(ctx, -0.3 * L, -0.4 * L, 1.6 * L,
                    [[0, 'rgba(255,255,255,0.75)'], [0.35, 'rgba(255,255,255,0.12)'], [1, 'rgba(187,198,202,0.3)']]));
                circle(ctx, L - 3, 7, layout.color.muted, 0.8);
            });
        },
        // A four-pointed star with points 32 px from its middle.
        sparkle: function () {
            return paint(68, 68, 1, function (ctx) {
                var r = 32, near = r * 0.12;
                ctx.fillStyle = '#FFFFFF';
                ctx.beginPath(); ctx.moveTo(0, -r);
                ctx.quadraticCurveTo(near, -near, r, 0); ctx.quadraticCurveTo(near, near, 0, r);
                ctx.quadraticCurveTo(-near, near, -r, 0); ctx.quadraticCurveTo(-near, -near, 0, -r);
                ctx.fill();
            });
        },
        destroy: function () {
            textures.forEach(function (texture) { texture.destroy(true); });
            textures = [];
        }
    };
};
