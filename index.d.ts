import { EventEmitter } from 'node:events';
import type { Collection } from 'mongodb';

declare class ActivityLogger extends EventEmitter {
  static viewsPath: string;
  static viewIndex: string;
  static docPath: string;

  constructor(
    namespace: string,
    options: ActivityLogger.ActivityLoggerOptions
  );

  readonly namespace: string;
  readonly activities: ActivityLogger.ActivitySnapshot[];

  initialize(): Promise<void>;
  addResolved(
    source: string,
    type: string,
    data: unknown,
    result: unknown
  ): Promise<ActivityLogger.ActivitySnapshot>;
  addRejected(
    source: string,
    type: string,
    data: unknown,
    result: unknown,
    error: Error
  ): Promise<ActivityLogger.ActivitySnapshot>;
  addPending(
    source: string,
    type: string,
    data: unknown
  ): Promise<ActivityLogger.ActivitySnapshot>;
  resolvePending(id: string, result: unknown): Promise<void>;
  rejectPending(id: string, result: unknown, error: Error): Promise<void>;
  getActivities(
    pageNumber?: number,
    pageSize?: number,
    status?: string
  ): Promise<ActivityLogger.PaginatedActivities>;
  getTotalPages(status?: string, pageSize?: number): Promise<number>;
  dispose(): void;
}

declare namespace ActivityLogger {
  export { ActivityLogger };

  export interface ActivitySnapshot {
    id: string;
    dt: Date;
    endDt: Date | null;
    status: 'PENDING' | 'RESOLVED' | 'REJECTED';
    source: string;
    type: string;
    data: unknown;
    result: unknown;
    error: unknown;
  }

  export interface ActivityLoggerOptions {
    collection: Collection;
    io?: unknown;
    logger?: Console;
    systemErrors?: Error[];
    onError?: (error: Error) => void;
    onBroadcast?: (
      namespace: string,
      event: string,
      payload: ActivitySnapshot
    ) => void;
    cleanPendingOnStart?: boolean;
    retentionDays?: number;
    retentionIntervalMs?: number;
  }

  export interface PaginatedActivities {
    data: ActivitySnapshot[];
    last_page: number;
    current_page: number;
    total_records: number;
  }
}

export = ActivityLogger;
