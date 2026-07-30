import ActivityLogger = require('node-activity-logger');

declare const options: ActivityLogger.ActivityLoggerOptions;

const logger = new ActivityLogger('audit', options);
logger.dispose();
