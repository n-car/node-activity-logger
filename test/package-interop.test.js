'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

test('package entrypoint supports CommonJS and ESM named imports', async () => {
  const ActivityLogger = require('node-activity-logger');
  const esm = await import('node-activity-logger');

  assert.equal(esm.default, ActivityLogger);
  assert.equal(esm.ActivityLogger, ActivityLogger);
  assert.equal(esm.viewsPath, ActivityLogger.viewsPath);
  assert.equal(esm.viewIndex, ActivityLogger.viewIndex);
  assert.equal(esm.docPath, ActivityLogger.docPath);
});
