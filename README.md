# node-activity-logger

Activity/audit log service with MongoDB persistence, realtime Socket.IO broadcast, pending queue helpers, and ready-to-embed admin view.

## Features
- Store activities with `PENDING`, `RESOLVED`, or `REJECTED` status.
- Auto-replay pending activities in memory after restarts.
- Retention job with configurable interval/days.
- Socket.IO hooks (`<namespace>#get-activities`) and broadcast events for live dashboards.
- Ships with an EJS view (`views/index.ejs`) you can mount inside your admin UI.

## Install

```bash
npm install node-activity-logger
```

## Usage

```js
const ActivityLogger = require('node-activity-logger');

const logger = new ActivityLogger('tickets', {
  collection: mongo.db.collection('activities-tickets'),
  io, // optional socket.io server
  systemErrors, // optional array to push NestedErrors
  onBroadcast: (ns, event, payload) => console.log(ns, event, payload.id),
});

await logger.initialize();

await logger.addPending('service', 'TASK', { payload: 1 });
await logger.addResolved('service', 'TASK', { payload: 1 }, { ok: true });
```

### Options

| Option | Description |
| ------ | ----------- |
| `collection` (required) | MongoDB collection instance. |
| `io` | Socket.IO server for realtime requests/broadcasts. |
| `logger` | Custom logger (defaults to `console`). |
| `systemErrors` | Array where NestedErrors will be pushed. |
| `onError(err)` | Custom error handler (overrides `systemErrors`). |
| `onBroadcast(namespace, event, payload)` | Callback invoked for every emitted activity event. |
| `cleanPendingOnStart` | Delete pending docs before replay. |
| `retentionDays` / `retentionIntervalMs` | Configure pruning job. |

### Frontend Assets
- `ActivityLogger.viewsPath` points to `/views` with `index.ejs`.
- `ActivityLogger.docPath` exposes documentation assets.

You can mount the EJS view in Express:

```js
app.get('/admin/activities', (req, res) => {
  res.render(ActivityLogger.viewIndex, { namespace: 'tickets' });
});
```

## License

MIT © Nicola Carpanese
