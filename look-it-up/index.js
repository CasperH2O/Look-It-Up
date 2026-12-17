'use strict';
// Look It Up, a BE/5x1 custom skill for Jibo: the screen. The service that searches, for this screen
// and for other skills, is started by background.js.
var jibo = require('jibo'), BeSkill = require('@be/be-framework').BeSkill;
var createScreen = require('./lib/screen');

module.exports = createScreen(jibo, BeSkill);
