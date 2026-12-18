'use strict';
// The digital earth that turns: its land and meridians. Each dot of land is placed where it lies on
// the sphere and narrowed as it turns away (D53), so the land curves round.
var layout = require('./layout'), world = require('./world');

var TAU = Math.PI * 2;
var MERIDIANS = 6;
var GRID_COLOR = parseInt(layout.color.accent.slice(1), 16);

// Where each dot of land lies on the globe: its longitude in radians, and the sine and cosine of its
// latitude (rows are evenly spaced in the sine, world.js).
var PLACES = [];
world.forEach(function (row, j) {
    var sin = 1 - 2 * (j + 0.5) / world.length;
    var cos = Math.sqrt(1 - sin * sin);
    for (var i = 0; i < row.length; i++) {
        if (row[i] === '#') PLACES.push({lon: TAU * ((i + 0.5) / row.length - 0.5), y: -sin, cos: cos});
    }
});

// For every place at turn `rot`: how much it faces us (the cosine of its longitude seen from the
// middle, 0 or less on the far side) and its x on a sphere of radius 1. Cached per rot, so the main
// earth and the glass's earth share one projection per frame.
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

// An earth with (0, 0) in its middle, added to `parent`.
// kit: {PIXI, sprite(picture, parent, x, y), group(parent), disc(parent, r), pictures: art's sphere,
// parallels, land, dot and rim, landTint: art.landTint}.
// Returns {all: the earth's container, map: the masked part (its mask goes before a destroy), turnTo}.
module.exports = function createEarth(kit, parent) {
    var E = layout.earth, pictures = kit.pictures;
    var all = kit.group(parent);
    kit.sprite(pictures.sphere, all);
    // Inside the mask, bottom to top: the faint land, the grid (parallels and meridians), the dots.
    var map = kit.group(all);
    var lands = kit.group(map);
    kit.sprite(pictures.parallels, map);
    var meridians = new kit.PIXI.Graphics();
    map.addChild(meridians);
    var dots = kit.group(map);
    var turned = null, tints = {};
    var marks = PLACES.map(function (place) {
        var y = E.r * place.y;
        var land = kit.sprite(pictures.land, lands, 0, y);
        if (!(y in tints)) tints[y] = kit.landTint(y);      // one colour a row
        land.tint = tints[y];
        return {y: y, land: land, dot: kit.sprite(pictures.dot, dots, 0, y)};
    });
    map.mask = kit.disc(all, E.r - 1);
    kit.sprite(pictures.rim, all);

    function drawMeridians(rot) {
        meridians.clear();
        meridians.lineStyle(layout.grid.width, GRID_COLOR, layout.grid.alpha);
        for (var k = 0; k < MERIDIANS; k++) {
            var width = Math.max(1, E.r * Math.abs(Math.cos(Math.PI * k / MERIDIANS + TAU * rot)));
            meridians.drawEllipse(0, 0, width, E.r);
        }
    }
    return {
        all: all,
        map: map,
        // rot: what faces us, in turns (layout.js); 0 is Greenwich. lensArea, when given: only the land
        // within {x, y, r} of this earth is shown (what the glass shows of it).
        turnTo: function (rot, lensArea) {
            if (rot === turned && !lensArea) return;
            var at = project(rot);
            marks.forEach(function (mark, i) {
                var facing = at.facing[i], x = E.r * at.x[i], show = facing > 0;
                if (show && lensArea) {
                    var dx = x - lensArea.x, dy = mark.y - lensArea.y;
                    show = dx * dx + dy * dy < lensArea.r * lensArea.r;
                }
                mark.land.visible = mark.dot.visible = show;
                if (!show) return;
                mark.land.x = mark.dot.x = x;
                mark.land.scale.x = pictures.land.scale * facing;
                mark.dot.scale.x = pictures.dot.scale * facing;
            });
            if (rot === turned) return;
            turned = rot;
            drawMeridians(rot);
        }
    };
};
