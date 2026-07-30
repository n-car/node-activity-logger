"use strict";

const { EventEmitter } = require("node:events");
const { v4: uuidv4 } = require("uuid");
const NestedError = require("nested-error-stacks");
const path = require("node:path");

const JsonError = require("node-json-error");
const Activity = require("./lib/activity");

class ActivityLogger extends EventEmitter {
  #namespace;
  #collection;
  #activities = [];
  #options = {
    cleanPendingOnStart: false,
    retentionDays: 180,
    retentionIntervalMs: 24 * 60 * 60 * 1000,
  };
  #retentionHandle = null;
  #io;
  #logger;
  #onError;
  #onBroadcast;

  /**
   * @param {string} namespace
   * @param {{
   *  collection: import('mongodb').Collection,
   *  io?: import('socket.io').Server,
   *  logger?: Console,
   *  systemErrors?: Array<Error>,
   *  onError?: (err: Error) => void,
   *  onBroadcast?: (namespace: string, event: string, payload: any) => void,
   *  cleanPendingOnStart?: boolean,
   *  retentionDays?: number,
   *  retentionIntervalMs?: number
   * }} options
   */
  constructor(namespace, options = {}) {
    super();
    if (!namespace || typeof namespace !== "string") {
      throw new TypeError("ActivityLogger requires a non-empty namespace.");
    }
    if (!options || typeof options !== "object") {
      throw new TypeError("ActivityLogger options must be an object.");
    }
    if (!options.collection) {
      throw new TypeError("ActivityLogger requires a MongoDB collection.");
    }

    this.#namespace = namespace;
    this.#collection = options.collection;
    this.#io = options.io || null;
    this.#logger = options.logger || console;
    this.#onBroadcast = typeof options.onBroadcast === "function" ? options.onBroadcast : null;

    if (typeof options.cleanPendingOnStart === "boolean") {
      this.#options.cleanPendingOnStart = options.cleanPendingOnStart;
    }
    if (Number.isFinite(options.retentionDays)) {
      this.#options.retentionDays = Math.max(0, Number(options.retentionDays));
    }
    if (Number.isFinite(options.retentionIntervalMs)) {
      this.#options.retentionIntervalMs = Math.max(60_000, Number(options.retentionIntervalMs));
    }

    const systemErrors = Array.isArray(options.systemErrors) ? options.systemErrors : null;
    this.#onError =
      typeof options.onError === "function"
        ? options.onError
        : (err) => {
            if (systemErrors) {
              systemErrors.push(err);
            } else if (this.#logger?.error) {
              this.#logger.error(err);
            }
          };
  }

  get namespace() {
    return this.#namespace;
  }

  get activities() {
    return this.#activities;
  }

  async initialize() {
    try {
      if (this.#options.cleanPendingOnStart === true) {
        await this.#collection.deleteMany({ status: Activity.Status.PENDING });
      }

      try {
        await this.#collection.createIndex({ status: 1, dt: -1 });
        await this.#collection.createIndex({ dt: -1 });
        await this.#collection.createIndex({ id: 1 });
      } catch {
        /* ignore index errors */
      }

      const pendingActivities = await this.#collection.find({ status: Activity.Status.PENDING }).toArray();
      this.#activities = pendingActivities.map(Activity.parse);

      if (this.#io) {
        this.#io.on("connect", (socket) => {
          socket.on(`${this.#namespace}#get-activities`, async (data, cb) => {
            const { pageNumber, pageSize, status } = data || {};
            const result = await this.getActivities(pageNumber, pageSize, status);
            cb?.(result);
          });
        });
      }

      this.#logger?.log?.(`ActivityLogger[${this.#namespace}] initialized with ${this.#activities.length} pending activities.`);
      this.#startRetentionJob();
    } catch (error) {
      const ne = new NestedError(`ActivityLogger[${this.namespace}].initialize()`, error);
      this.#onError(ne);
    }
  }

  async addResolved(source, type, data, result) {
    try {
      const activity = await this.#addActivity(Activity.Status.RESOLVED, source, type, data, result, null);
      this.#emitEvent("added-resolved", activity);
      return activity;
    } catch (error) {
      throw new NestedError(`ActivityLogger[${this.namespace}].addResolved()`, error);
    }
  }

  async addRejected(source, type, data, result, error) {
    try {
      const activity = await this.#addActivity(Activity.Status.REJECTED, source, type, data, result, error);
      this.#emitEvent("added-rejected", activity);
      return activity;
    } catch (err) {
      throw new NestedError(`ActivityLogger[${this.namespace}].addRejected()`, err);
    }
  }

  async addPending(source, type, data) {
    try {
      const activity = await this.#addActivity(Activity.Status.PENDING, source, type, data, null, null);
      this.#emitEvent("added-pending", activity);
      return activity;
    } catch (err) {
      throw new NestedError(`ActivityLogger[${this.namespace}].addPending()`, err);
    }
  }

  async resolvePending(id, result) {
    try {
      const activity = this.#activities.find((x) => x.id === id);
      if (!activity) throw new Error(`Activity with id "${id}" not found.`);

      activity.status = Activity.Status.RESOLVED;
      activity.endDt = new Date();
      activity.result = result;

      const updateResult = await this.#collection.updateOne(
        { id, status: Activity.Status.PENDING },
        {
          $set: {
            status: activity.status,
            endDt: activity.endDt,
            result: JSON.parse(JSON.stringify(activity.result)),
          },
        }
      );

      if (updateResult.matchedCount === 0) {
        throw new Error(`Activity with id "${id}" is no longer PENDING (already processed by another worker)`);
      }

      this.#activities = this.#activities.filter((x) => x.id !== id);
      this.#emitEvent("resolved-pending", activity);
    } catch (err) {
      throw new NestedError(`ActivityLogger[${this.namespace}].resolvePending()`, err);
    }
  }

  async rejectPending(id, result, error) {
    try {
      const activity = this.#activities.find((x) => x.id === id);
      if (!activity) throw new Error(`Activity with id "${id}" not found.`);

      activity.status = Activity.Status.REJECTED;
      activity.endDt = new Date();
      activity.result = result;
      activity.error = error;

      const updateResult = await this.#collection.updateOne(
        { id, status: Activity.Status.PENDING },
        {
          $set: {
            status: activity.status,
            endDt: activity.endDt,
            result: JSON.parse(JSON.stringify(activity.result)),
            error: JsonError.serializeError(activity.error),
          },
        }
      );

      if (updateResult.matchedCount === 0) {
        throw new Error(`Activity with id "${id}" is no longer PENDING (already processed by another worker)`);
      }

      this.#activities = this.#activities.filter((x) => x.id !== id);
      this.#emitEvent("rejected-pending", activity);
    } catch (err) {
      throw new NestedError(`ActivityLogger[${this.namespace}].rejectPending()`, err);
    }
  }

  async getActivities(pageNumber = 1, pageSize = 10, status) {
    const page = Math.max(1, Number(pageNumber) || 1);
    const size = Math.min(100, Math.max(1, Number(pageSize) || 10));
    const skip = (page - 1) * size;

    const filter = status ? { status } : {};
    const totalRecords = await this.#collection.countDocuments(filter);
    const rows = await this.#collection.find(filter).sort({ dt: -1, _id: -1 }).skip(skip).limit(size).toArray();

    return {
      data: rows.map(Activity.parse),
      last_page: Math.ceil(totalRecords / size) || 1,
      current_page: page,
      total_records: totalRecords,
    };
  }

  async getTotalPages(status, pageSize = 10) {
    const size = Math.min(100, Math.max(1, Number(pageSize) || 10));
    const filter = status ? { status } : {};
    const totalRecords = await this.#collection.countDocuments(filter);
    return Math.ceil(totalRecords / size) || 1;
  }

  async #addActivity(status, source, type, data, result, error) {
    const activity = new Activity();
    activity.id = uuidv4();

    while (this.#activities.find((x) => x.id === activity.id)) {
      activity.id = uuidv4();
    }

    activity.status = status;
    activity.source = source;
    activity.type = type;
    activity.data = data;
    activity.result = result;
    activity.error = error;
    if ([Activity.Status.RESOLVED, Activity.Status.REJECTED].includes(status)) {
      activity.endDt = new Date();
    }

    try {
      await this.#collection.insertOne(activity.toJSON());
    } catch (err) {
      const msg = err?.message || "";
      const code = err && (err.code || err.codeName);
      const isTooLarge = msg.includes("Document is larger than the maximum size") || code === 2;
      if (isTooLarge) {
        const shrink = (obj) => {
          if (!obj) return obj;
          try {
            const json = JSON.parse(JSON.stringify(obj));
            const summary = {};
            const MAX_STR = 1024;
            const MAX_ARR_ITEMS = 20;
            for (const [k, v] of Object.entries(json)) {
              if (Array.isArray(v)) {
                summary[k] = { count: v.length, sample: v.slice(0, MAX_ARR_ITEMS) };
              } else if (typeof v === "string") {
                summary[k] = v.length > MAX_STR ? `${v.slice(0, MAX_STR)}…[${v.length - MAX_STR} more chars]` : v;
              } else if (v && typeof v === "object") {
                const keys = Object.keys(v);
                summary[k] = { keys: keys.slice(0, 50), sizeHint: keys.length };
              } else {
                summary[k] = v;
              }
            }
            return summary;
          } catch {
            return obj;
          }
        };
        activity.data = shrink(activity.data);
        activity.result = shrink(activity.result);
        await this.#collection.insertOne(activity.toJSON());
      } else {
        throw err;
      }
    }

    if (status === Activity.Status.PENDING) {
      this.#activities.push(activity);
    }
    return activity;
  }

  #emitEvent(eventName, activity) {
    this.emit(eventName, activity);
    this.#io?.emit?.(`${this.namespace}#${eventName}`, activity);
    this.#onBroadcast?.(this.namespace, eventName, activity);
  }

  #startRetentionJob() {
    if (this.#options.retentionDays <= 0) return;
    const run = async () => {
      try {
        const cutoff = new Date(Date.now() - this.#options.retentionDays * 24 * 60 * 60 * 1000);
        await this.#collection.deleteMany({ dt: { $lt: cutoff } });
      } catch (error) {
        this.#onError(new NestedError(`ActivityLogger[${this.namespace}].retention()`, error));
      }
    };
    this.#retentionHandle = setInterval(run, this.#options.retentionIntervalMs);
    this.#retentionHandle.unref?.();
    setTimeout(run, 5_000).unref?.();
  }

  dispose() {
    if (this.#retentionHandle) {
      clearInterval(this.#retentionHandle);
      this.#retentionHandle = null;
    }
    this.removeAllListeners();
  }
}

ActivityLogger.viewsPath = path.join(__dirname, "views");
ActivityLogger.viewIndex = path.join(ActivityLogger.viewsPath, "index.ejs");
ActivityLogger.docPath = path.join(__dirname, "doc");

module.exports = ActivityLogger;
module.exports.ActivityLogger = ActivityLogger;
module.exports.viewsPath = ActivityLogger.viewsPath;
module.exports.viewIndex = ActivityLogger.viewIndex;
module.exports.docPath = ActivityLogger.docPath;
