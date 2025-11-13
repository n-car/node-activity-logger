"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const ActivityLogger = require("..");

class MockCursor {
  constructor(data) {
    this.data = data;
    this._skip = 0;
    this._limit = data.length;
  }
  sort() {
    return this;
  }
  skip(value) {
    this._skip = value;
    return this;
  }
  limit(value) {
    this._limit = value;
    return this;
  }
  async toArray() {
    return this.data.slice(this._skip, this._skip + this._limit).map((doc) => ({ ...doc }));
  }
}

class MockCollection {
  constructor(seed = []) {
    this.docs = seed.map((doc) => ({ ...doc }));
  }
  async deleteMany(filter) {
    if (!filter?.status) {
      this.docs = [];
      return;
    }
    this.docs = this.docs.filter((doc) => doc.status !== filter.status);
  }
  async createIndex() {}
  find(filter = {}) {
    const entries = this.docs.filter((doc) => {
      if (filter.status && doc.status !== filter.status) return false;
      if (filter.dt && filter.dt.$lt && !(doc.dt < filter.dt.$lt)) return false;
      return true;
    });
    return new MockCursor(entries);
  }
  async countDocuments(filter = {}) {
    return (await this.find(filter).toArray()).length;
  }
  async insertOne(doc) {
    this.docs.push(JSON.parse(JSON.stringify(doc)));
    return { insertedId: doc.id };
  }
  async updateOne(filter, update) {
    const doc = this.docs.find((d) => d.id === filter.id && (!filter.status || d.status === filter.status));
    if (!doc) return { matchedCount: 0 };
    Object.assign(doc, JSON.parse(JSON.stringify(update.$set || {})));
    return { matchedCount: 1 };
  }
}

test("activity lifecycle and broadcasts", async () => {
  const collection = new MockCollection();
  const broadcasts = [];
  const logger = new ActivityLogger("test", {
    collection,
    onBroadcast: (_ns, event, payload) => broadcasts.push({ event, id: payload.id }),
    logger: { log() {}, error() {} },
  });
  await logger.initialize();

  const pending = await logger.addPending("svc", "op", { foo: 1 });
  assert.equal(logger.activities.length, 1);

  await logger.resolvePending(pending.id, { ok: true });
  assert.equal(logger.activities.length, 0);

  await logger.addRejected("svc", "op", {}, {}, new Error("fail"));

  const { data } = await logger.getActivities(1, 10);
  assert.equal(data.length, 2);
  assert.ok(broadcasts.some((b) => b.event === "resolved-pending"));

  logger.dispose();
});

test("exposes asset paths", () => {
  assert.ok(ActivityLogger.viewsPath.endsWith("views"));
  assert.ok(ActivityLogger.viewIndex.endsWith("views/index.ejs"));
});
