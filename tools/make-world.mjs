#!/usr/bin/env node
// Development tool, not run on the robot: writes look-it-up/lib/world.js, the land on the turning earth
// as rows of dots, from Natural Earth's coastlines (public domain, naturalearthdata.com).
//   curl -o land-110m.json https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json
//   node tools/make-world.mjs land-110m.json
// A row is a band of latitude as it lies on a globe seen from the side (its height is the sine), so the
// rows are evenly spaced on the screen. A row has fewer columns towards the poles (the cosine), so that
// the dots facing us are as far apart sideways as up and down. A column is a longitude, from 180 west
// to 180 east. A dot is land when at least half of its cell is.
import { readFileSync, writeFileSync } from 'node:fs';

const ROWS = 34, COLUMNS = Math.round(Math.PI * ROWS), SHARE = 0.5, SAMPLES = 5;   // COLUMNS: at the equator
const topology = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const { scale, translate } = topology.transform;
// TopoJSON: an arc is a start and steps from there; a negative index is that arc walked backwards.
const arcs = topology.arcs.map((arc) => {
  let x = 0, y = 0;
  return arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]);
});
const outline = (ids) => ids.flatMap((id) => (id < 0 ? [...arcs[~id]].reverse() : arcs[id]));
const shapes = topology.objects.land.geometries.flatMap((g) => (g.type === 'Polygon' ? [g.arcs] : g.arcs)).map((rings) => rings.map(outline));
function inside(ring, x, y) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) odd = !odd;
  }
  return odd;
}
const isLand = (x, y) => shapes.some((rings) => rings.filter((ring) => inside(ring, x, y)).length % 2 === 1);
const columns = (row) => Math.max(1, Math.round(COLUMNS * Math.cos(Math.asin(1 - 2 * (row + 0.5) / ROWS))));
function cell(column, row) {
  let land = 0, count = columns(row);
  for (let i = 0; i < SAMPLES; i++) for (let j = 0; j < SAMPLES; j++) {
    const height = 1 - 2 * (row + (j + 0.5) / SAMPLES) / ROWS;
    if (isLand(-180 + 360 * (column + (i + 0.5) / SAMPLES) / count, Math.asin(height) * 180 / Math.PI)) land++;
  }
  return land / SAMPLES ** 2 >= SHARE ? '#' : '.';
}
const rows = Array.from({ length: ROWS }, (_, row) => Array.from({ length: columns(row) }, (_, column) => cell(column, row)).join(''));
writeFileSync(new URL('../look-it-up/lib/world.js', import.meta.url), `'use strict';
// The land of the earth as dots: rows from north to south, evenly spaced in height (the sine of the
// latitude); in each row columns from 180 west to 180 east, fewer towards the poles.
// Written by tools/make-world.mjs from Natural Earth's coastlines (public domain).
module.exports = [
${rows.map((row) => `    '${row}'`).join(',\n')}
];
`);
