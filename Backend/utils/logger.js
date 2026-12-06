'use strict';

function info(message) {
  console.info(`[Offline Ai] ${message}`);
}

function warn(message) {
  console.warn(`[Offline Ai] ${message}`);
}

function error(message) {
  console.error(`[Offline Ai] ${message}`);
}

module.exports = { info, warn, error };
