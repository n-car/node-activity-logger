!"use strict";

!"use strict";

/** @typedef {import('nested-error-stacks')} NestedError */

/** @typedef {import('node-json-error')} JsonError */
const JsonError = require('node-json-error');

/**
 * Class representing an activity.
 */
const Activity = class {

    static Status = {
        PENDING: 'PENDING',
        RESOLVED: 'RESOLVED',
        REJECTED: 'REJECTED'
    } 

    /**
     * Create an Activity.
     */
    constructor() {
        /** @type {Date} */
        this.dt = new Date();
        /** @type {null|Date} */
        this.endDt = null;
        /** @type {string} */
        this.id = null;
        /** @type {'PENDING'|'RESOLVED'|'REJECTED'} */
        this.status = Activity.Status.PENDING;
        /** @type {string} */
        this.source = null;
        /** @type {string} */
        this.type = null;
        /** @type {null|object} */
        this.data = null;
        /** @type {null|object} */
        this.result = null;
        /** @type {null|Error|NestedError} */
        this.error = null;
    }

    /**
     * Overrides the default JSON serializer
     * @returns {object} */
    toJSON = () => {
        return {
            dt: this.dt,
            endDt: this.endDt,
            id: this.id,
            status: this.status,
            source: this.source,
            type: this.type,
            data: this.data,
            result: this.result,
            error: JsonError.serializeError(this.error),
        }
    }

    /** parse
     * @param {object} json 
     * @returns {Activity} */
    static parse = (json) => {
        const result = new Activity();
        result.dt = new Date(json.dt);
        result.endDt = json.endDt ? new Date(json.endDt) : null;
        result.id = json.id;
        result.status = json.status;
        result.source = json.source;
        result.type = json.type;
        result.data = json.data;
        result.result = json.result;
        result.error = json.error ? JsonError.deserializeError(json.error) : null;
        return result;
    }

}

module.exports = Activity;