import { QrCodeTypeEnum } from '@minotaur-ergo/types';
import { describe, expect, it } from 'vitest';

import { detectPageFromJson } from './qrcode';

// Upstream Minotaur QR payload keys.
const UPSTREAM_KEYS = ['CSR', 'CSTX', 'MSR', 'WEJ'];

describe('QR payload keys', () => {
  /**
   * @target The fork uses its own QR keys; ergopay is unchanged
   */
  it('uses YOLO keys', () => {
    expect(QrCodeTypeEnum.ColdSignRequest).toBe('YCSR');
    expect(QrCodeTypeEnum.ColdSignTransaction).toBe('YCSTX');
    expect(QrCodeTypeEnum.MultiSigRequest).toBe('YMSR');
    expect(QrCodeTypeEnum.WalletExportJSON).toBe('YWEJ');
    expect(QrCodeTypeEnum.ErgoPay).toBe('ergopay');
  });

  /**
   * @target A code made by upstream Minotaur is not recognised
   * @scenario scan a payload under each upstream key
   * @expect no YOLO type detects it; the YOLO key does
   */
  it('does not recognise upstream keys', () => {
    const types = [
      QrCodeTypeEnum.ColdSignRequest,
      QrCodeTypeEnum.ColdSignTransaction,
      QrCodeTypeEnum.MultiSigRequest,
      QrCodeTypeEnum.WalletExportJSON,
    ];
    for (const key of UPSTREAM_KEYS) {
      const scanned = JSON.stringify({ [key]: 'payload' });
      for (const type of types) {
        expect(detectPageFromJson(scanned, type)).toBeUndefined();
      }
      expect(key in JSON.parse(scanned)).toBe(true);
      expect(QrCodeTypeEnum.MultiSigRequest in JSON.parse(scanned)).toBe(false);
    }
    for (const type of types) {
      expect(
        detectPageFromJson(JSON.stringify({ [type]: 'payload' }), type),
      ).toBe('payload');
    }
  });
});
