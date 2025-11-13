import { EventEmitter } from "node:events";
import { Collection } from "mongodb";

export interface ActivitySnapshot {
  id: string;
  dt: Date;
  endDt: Date | null;
  status: "PENDING" | "RESOLVED" | "REJECTED";
  source: string;
  type: string;
  data: any;
  result: any;
  error: any;
}

export interface ActivityLoggerOptions {
  collection: Collection;
  io?: any;
  logger?: Console;
  systemErrors?: Error[];
  onError?: (error: Error) => void;
  onBroadcast?: (namespace: string, event: string, payload: ActivitySnapshot) => void;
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

export default class ActivityLogger extends EventEmitter {
  static viewsPath: string;
  static viewIndex: string;
  static docPath: string;

  constructor(namespace: string, options: ActivityLoggerOptions);

  initialize(): Promise<void>;
  addResolved(source: string, type: string, data: any, result: any): Promise<ActivitySnapshot>;
  addRejected(source: string, type: string, data: any, result: any, error: Error): Promise<ActivitySnapshot>;
  addPending(source: string, type: string, data: any): Promise<ActivitySnapshot>;
  resolvePending(id: string, result: any): Promise<void>;
  rejectPending(id: string, result: any, error: Error): Promise<void>;
  getActivities(pageNumber?: number, pageSize?: number, status?: string): Promise<PaginatedActivities>;
  getTotalPages(status?: string, pageSize?: number): Promise<number>;
  dispose(): void;
}

export { ActivityLogger };
