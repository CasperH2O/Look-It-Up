'use strict';
// The pictures of the earth, the magnifying glass and the rings, each painted once on a 2D canvas
// and used as a PIXI texture (PIXI 4 draws smooth shapes poorly on the robot). Nothing here moves.
var layout = require('./layout'), world = require('./world');

var SCALE = 1.5;                // the glass enlarges the earth, so it is painted larger than shown
var DOT = 0.29, LAND = 0.8;     // radius of a dot and of the faint land around it, in dot distances
var SPHERE = '#05071A', SPHERE_BLUE = 0.55, LAND_BLUE = 0.5;
var TAU = Math.PI * 2;

function rgb(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16); }); }
function mix(a, b, share) { return a + (b - a) * share; }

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
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
    }
    function circle(ctx, r, width, stroke, alpha) {
        ctx.globalAlpha = alpha;
        ctx.lineWidth = width;
        ctx.strokeStyle = stroke;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
    }
    // A gradient from pair[0] at y = top to pair[1] at y = bottom.
    function vertical(ctx, top, bottom, pair) {
        var fill = ctx.createLinearGradient(0, top, 0, bottom);
        fill.addColorStop(0, pair[0]);
        fill.addColorStop(1, pair[1]);
        return fill;
    }
    function radial(ctx, x, y, r, stops) {
        var fill = ctx.createRadialGradient(x, y, 0, x, y, r);
        stops.forEach(function (stop) { fill.addColorStop(stop[0], stop[1]); });
        return fill;
    }
    var R = layout.earth.r, L = layout.searching.lensR, cyan = layout.gradient.cyan;
    var step = 2 * R / world.length;    // the distance between rows of dots

    return {
        sphere: function () {
            return paint(2 * R + 8, 2 * R + 8, SCALE, function (ctx) {
                disc(ctx, R, SPHERE);
                disc(ctx, R, vertical(ctx, -R, R, layout.gradient.blue), SPHERE_BLUE);
            });
        },
        // The parallels, over the faint land and under its dots, so they show on the continents too.
        parallels: function () {
            return paint(2 * R + 8, 2 * R + 8, SCALE, function (ctx) {
                ctx.save();
                ctx.beginPath();
                ctx.arc(0, 0, R, 0, TAU);
                ctx.clip();
                ctx.strokeStyle = layout.color.accent;
                ctx.globalAlpha = layout.grid.alpha;
                ctx.lineWidth = layout.grid.width;
                [-0.62, -0.31, 0, 0.31, 0.62].forEach(function (v) {
                    ctx.beginPath();
                    ctx.ellipse(0, v * R, R * Math.sqrt(1 - v * v), R * 0.1, 0, 0, TAU);
                    ctx.stroke();
                });
                ctx.restore();
            });
        },
        dot: function () {
            var r = DOT * step;
            return paint(2 * r + 2, 2 * r + 2, SCALE, function (ctx) { disc(ctx, r, '#2BEFDC'); });
        },
        // The faint land around a dot, white so that earth.js can tint it with landTint().
        land: function () {
            var r = LAND * step;
            return paint(2 * r + 2, 2 * r + 2, SCALE, function (ctx) { disc(ctx, r, '#FFFFFF'); });
        },
        // The land's colour at height y as 0xRRGGBB for a sprite's tint: the faint blue over the sphere
        // there, as one opaque colour, so that where the land of neighbouring dots overlaps it stays even.
        landTint: function (y) {
            var t = Math.min(1, Math.max(0, (y + R) / (2 * R))), sphere = rgb(SPHERE);
            var top = rgb(layout.gradient.blue[0]), bottom = rgb(layout.gradient.blue[1]);
            return [0, 1, 2].reduce(function (tint, k) {
                var under = mix(sphere[k], mix(top[k], bottom[k], t), SPHERE_BLUE);
                return tint * 256 + Math.round(mix(under, top[k], LAND_BLUE));
            }, 0);
        },
        // The shadow on the sphere and its bright rim, over everything that turns.
        rim: function () {
            return paint(2 * R + 40, 2 * R + 40, SCALE, function (ctx) {
                var shadow = [[0, 'rgba(0,0,0,0)'], [0.55, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.55)']];
                disc(ctx, R, radial(ctx, -0.2 * R, -0.3 * R, 1.5 * R, shadow));
                circle(ctx, R, 5, layout.color.accent, 0.9);
                circle(ctx, R + 12, 3, layout.color.accent, 0.25);
            });
        },
        ring: function (name, r, width) {
            return paint(2 * r + width + 4, 2 * r + width + 4, 1, function (ctx) {
                circle(ctx, r, width, vertical(ctx, -r, r, layout.gradient[name]), 1);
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
                var length = 1.05 * L, half = 0.15 * L;
                ctx.fillStyle = vertical(ctx, 0, length, cyan);
                ctx.beginPath();
                ctx.arc(0, half, half, Math.PI, TAU);
                ctx.arc(0, length - half, half, 0, Math.PI);
                ctx.closePath();
                ctx.fill();
                ctx.fillStyle = '#4A4B55';
                ctx.fillRect(-0.13 * L, -0.12 * L, 0.26 * L, 0.2 * L);
                ctx.restore();
                disc(ctx, L, '#15141C');
            });
        },
        glass: function () {
            return paint(2 * L + 8, 2 * L + 8, 1, function (ctx) {
                var shine = [[0, 'rgba(255,255,255,0.75)'], [0.35, 'rgba(255,255,255,0.12)'],
                    [1, 'rgba(187,198,202,0.3)']];
                disc(ctx, L, radial(ctx, -0.3 * L, -0.4 * L, 1.6 * L, shine));
                circle(ctx, L - 3, 7, layout.color.muted, 0.8);
            });
        },
        sparkle: function () {
            return paint(68, 68, 1, function (ctx) {
                var r = 32, near = r * 0.12;
                ctx.fillStyle = '#FFFFFF';
                ctx.beginPath();
                ctx.moveTo(0, -r);
                ctx.quadraticCurveTo(near, -near, r, 0);
                ctx.quadraticCurveTo(near, near, 0, r);
                ctx.quadraticCurveTo(-near, near, -r, 0);
                ctx.quadraticCurveTo(-near, -near, 0, -r);
                ctx.fill();
            });
        },
        destroy: function () {
            textures.forEach(function (texture) { texture.destroy(true); });
            textures = [];
        }
    };
};
