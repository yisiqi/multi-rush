/* Web 版入口。出题规则与原生版共用 config/gameplay.js。 */
(function (global) {
  'use strict';

  const { config, rules } = global.Gameplay;
  global.Difficulty = {
    LEVELS: config.levels,
    generate: rules.generateQuestions,
  };
})(window);
