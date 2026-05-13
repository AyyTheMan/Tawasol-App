export enum ConnectionState {
  DISCONNECTED = 'DISCONNECTED',
  CONNECTING = 'CONNECTING',
  CONNECTED = 'CONNECTED',
  ERROR = 'ERROR',
}

export enum AppMode {
  GENERAL = 'GENERAL',
  MEDICAL = 'MEDICAL',
}

export interface LogEntry {
  id: string;
  timestamp: number;
  speaker: 'user' | 'system' | 'ai';
  text: string;
  isMedical?: boolean;
}

export interface SystemStatus {
  isOnline: boolean;
  battery: number;
  mode: AppMode;
}