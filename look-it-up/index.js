'use strict';
// Look It Up, a BE/5x1 custom skill for Jibo: the screen. The service that searches is made by
// lib/instance.js when the screen first opens. Other skills open the skill with a question (DEVELOPMENT.md).
var jibo = require('jibo'), BeSkill = require('@be/be-framework').BeSkill;
var createScreen = require('./lib/screen');

module.exports = createScreen(jibo, BeSkill);
