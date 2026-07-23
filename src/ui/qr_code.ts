import QRCode from 'qrcode';

export function toQrDataUrl(value: string) {
  return QRCode.toDataURL(value, { width: 190, margin: 1 });
}
