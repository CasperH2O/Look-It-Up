#!/usr/bin/env node
// Development tool, not run on the robot: writes look-it-up/lib/world.js, the land on the turning earth
// as rows of dots, from Natural Earth's coastlines (public domain, naturalearthdata.com).
//   curl -o land-110m.json https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json
//   node tools/make-world.mjs land-110m.json
// A row is a latitude as it lies on a globe seen from the side (its height is the sine), a column a
// longitude from 180 west to 180 east. A dot is land when at least half of its cell is.
import { readFileSync, writeFileSync } from 'node:fs';

const COLUMNS = 68, ROWS = 34, SHARE = 0.5, SAMPLES = 5;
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
function cell(column, row) {
  let land = 0;
  for (let i = 0; i < SAMPLES; i++) for (let j = 0; j < SAMPLES; j++) {
    const height = 1 - 2 * (row + (j + 0.5) / SAMPLES) / ROWS;
    if (isLand(-180 + 360 * (column + (i + 0.5) / SAMPLES) / COLUMNS, Math.asin(height) * 180 / Math.PI)) land++;
  }
  return land / SAMPLES ** 2 >= SHARE ? '#' : '.';
}
const rows = Array.from({ length: ROWS }, (_, row) => Array.from({ length: COLUMNS }, (_, column) => cell(column, row)).join(''));
writeFileSync(new URL('../look-it-up/lib/world.js', import.meta.url), `'use strict';
// The land of the earth as dots: rows from north to south, columns from 180 west to 180 east.
// Written by tools/make-world.mjs from Natural Earth's coastlines (public domain).
module.exports = [
${rows.map((row) => `    '${row}'`).join(',\n')}
];
`);
