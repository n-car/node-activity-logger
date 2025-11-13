# Activity Logger

Generic logger used to track application actions (success, warning, error) per namespace. It stores records in MongoDB, keeps `PENDING` activities in memory, emits Socket.IO notifications, and exposes reusable admin views.

## Responsibilities
- Create/manage the `activities-<namespace>` collection (indexes, scheduled retention, optional `PENDING` cleanup on startup).
- Provide runtime APIs to add activities (`addPending`, `addResolved`, `addRejected`, …) and update their status.
- Notify operators in real time via Socket.IO (`<namespace>#event`) so the admin UI can stream/paginate the history.

## Integrations
- Requires a MongoDB collection instance (you control the naming convention).
- Optional Socket.IO server to serve realtime requests/broadcasts.
- Optional callbacks (`onBroadcast`, `onError`) to plug into custom monitoring/event buses.

## Quick Usage
```js
const ActivityLogger = require('node-activity-logger');
const logger = new ActivityLogger('plc-mill', {
  collection: mongo.db.collection('activities-plc-mill'),
  io,
  cleanPendingOnStart: true,
});
await logger.initialize();
await logger.addResolved('client', 'bundle-write', payload, result);
```

### Frontend
The repository ships with `views/index.ejs`, a ready-made admin page. Use `ActivityLogger.viewIndex` to render it inside your Express router, or copy the markup into your existing dashboard.
