'use strict';
// The pictures of the earth, the magnifying glass and the rings, each painted once on a 2D canvas
// and used as a PIXI texture (PIXI 4 draws smooth shapes poorly on the robot). Nothing here moves.
var layout = require('./layout'), world = require('./world');

var SCALE = 1.5;                // the glass enlarges the earth, so it is painted larger than shown
var PERIOD = 4;                 // the map goes round in this many earth radii: half of it faces us
var DOT = 0.29, LAND = 0.8;     // radius of a dot and of the faint land around it, in dot distances
var TAU = Math.PI * 2;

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
        // The whole world once: its land filled faintly and covered in dots.
        map: function () {
            var step = PERIOD * R / world[0].length;
            return paint(PERIOD * R, 2 * R, SCALE, function (ctx) {
                function dots(r, fill, alpha) {
                    ctx.globalAlpha = alpha; ctx.fillStyle = fill;
                    ctx.beginPath();
                    world.forEach(function (row, j) {
                        for (var i = 0; i < row.length; i++) {
                            if (row[i] !== '#') continue;
                            var x = (i + 0.5 - row.length / 2) * step, y = (j + 0.5 - world.length / 2) * step;
                            ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU);
                        }
                    });
                    ctx.fill();
                }
                dots(LAND * step, layout.gradient.blue[0], 0.5);
                dots(DOT * step, '#2BEFDC', 1);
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
