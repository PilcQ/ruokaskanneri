import { isValidGtin, normalizeGtin, parseScannedCode } from '../parseBarcode';

describe('parseScannedCode', () => {
  it('EAN-13', () => {
    expect(parseScannedCode('ean13', '6412345678907')).toEqual({ kind: 'gtin', gtin: '6412345678907', source: 'linear' });
  });

  it('EAN-8', () => {
    expect(parseScannedCode('ean8', '96385074')).toMatchObject({ kind: 'gtin', gtin: '96385074' });
  });

  it('UPC-A', () => {
    expect(parseScannedCode('upc_a', '012345678905')).toMatchObject({ kind: 'gtin', gtin: '012345678905' });
  });

  it('väärä tarkistusnumero hylätään', () => {
    expect(parseScannedCode('ean13', '6412345678900')).toMatchObject({ kind: 'unsupported', reason: 'invalid-check-digit' });
  });

  it('GS1 Digital Link -QR (GTIN-14 -> GTIN-13)', () => {
    expect(parseScannedCode('qr', 'https://id.example.fi/01/06412345678907')).toEqual({
      kind: 'gtin',
      gtin: '6412345678907',
      source: 'digital-link',
    });
  });

  it('GS1 Digital Link lisäpoluilla ja kyselyparametreilla', () => {
    expect(parseScannedCode('qr', 'https://brand.example/p/01/06412345678907/10/LOT42/21/7?17=261231')).toMatchObject({
      gtin: '6412345678907',
    });
  });

  it('GS1-elementtimerkkijono suluilla', () => {
    expect(parseScannedCode('datamatrix', '(01)06412345678907(17)261231(10)ABC')).toMatchObject({
      gtin: '6412345678907',
      source: 'element-string',
    });
  });

  it('raaka GS1 DataMatrix FNC1-etuliitteellä', () => {
    expect(parseScannedCode('datamatrix', ']d2010641234567890717261231\u001d10ABC')).toMatchObject({
      gtin: '6412345678907',
    });
  });

  it('tavallinen URL-QR ei ole tuotekoodi', () => {
    expect(parseScannedCode('qr', 'https://www.example.fi/kampanja')).toMatchObject({
      kind: 'unsupported',
      reason: 'not-a-product-code',
    });
  });
});

describe('GTIN helpers', () => {
  it('isValidGtin', () => {
    expect(isValidGtin('40063813339')).toBe(false); // 11 digits is not a GTIN length
    expect(isValidGtin('06412345678907')).toBe(true);
  });
  it('normalizeGtin', () => {
    expect(normalizeGtin('00012345678905')).toBe('0012345678905');
    expect(normalizeGtin('6412345678907')).toBe('6412345678907');
  });
});
