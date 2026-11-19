import React from 'react';

export interface QrCodePropsType {
  handleScan: (scan: string) => unknown;
  handleError: () => unknown;
  setSupportMultipleCamera: (supportMultiple: boolean) => unknown;
}

export interface QrCodeContextType {
  start: () => Promise<string>;
  paste: () => unknown;
  openFile: () => unknown;
}

export interface QrCodeCallback {
  resolve: (response: string) => unknown;
  reject: (reason: string) => unknown;
}

export interface QrCodeScannedComponentPropsType {
  scanned: string;
  close: () => unknown;
}

// QR payload keys. The YOLO fork uses its own keys (upstream Minotaur uses
// 'CSR', 'CSTX', 'MSR', 'WEJ') so an Ergo Minotaur and a YOLO wallet cannot
// scan each other's cold-signing, multi-sig or wallet-export codes. YOLO and
// Ergo use the same keys, so a cross-scanned request could spend Ergo funds.
export enum QrCodeTypeEnum {
  ColdSignRequest = 'YCSR',
  ColdSignTransaction = 'YCSTX',
  ErgoPay = 'ergopay',
  MultiSigRequest = 'YMSR',
  WalletExportJSON = 'YWEJ',
}

export interface QrCodeType {
  render?: (scanned: string, close: () => unknown) => React.ReactNode;
  detect: (scanned: string) => string | undefined;
  type: QrCodeTypeEnum;
}

type ChunkDataDisplay = Record<QrCodeTypeEnum, string>;

export interface ChunkedData extends ChunkDataDisplay {
  p?: number;
  n?: number;
}

export interface ChunkResponse {
  displayChunks: boolean;
  error: string;
  loading: boolean;
  completedChunks: number;
  totalPages: number;
  data: string;
  last: string;
}

export interface ColdSigningRequestData {
  reducedTx: string;
  sender?: string;
  inputs: Array<string>;
}
