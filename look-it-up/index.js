'use strict';
// Look It Up, a BE/5x1 custom skill for Jibo: the screen. The service that searches is made by
// lib/screen.js, or by background.js for all skills when "Run all the time" is on.
var jibo = require('jibo'), BeSkill = require('@be/be-framework').BeSkill;
var createScreen = require('./lib/screen');

module.exports = createScreen(jibo, BeSkill);
