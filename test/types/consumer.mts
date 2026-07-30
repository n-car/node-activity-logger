import ActivityLogger, {
  ActivityLogger as NamedActivityLogger,
} from 'node-activity-logger';

declare const options: ActivityLogger.ActivityLoggerOptions;

const logger = new ActivityLogger('audit', options);
const named = new NamedActivityLogger('audit', options);
logger.dispose();
named.dispose();
