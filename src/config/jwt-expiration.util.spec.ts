import { isValidJwtExpiration, parseJwtExpiration } from './jwt-expiration.util';

describe('parseJwtExpiration', () => {
  it('returns the fallback when input is undefined', () => {
    expect(parseJwtExpiration(undefined)).toBe('24h');
  });

  it('returns the fallback when input is null', () => {
    expect(parseJwtExpiration(null)).toBe('24h');
  });

  it('returns the fallback when input is empty string', () => {
    expect(parseJwtExpiration('')).toBe('24h');
  });

  it('returns the fallback when input is whitespace', () => {
    expect(parseJwtExpiration('   ')).toBe('24h');
  });

  it('accepts hours', () => {
    expect(parseJwtExpiration('24h')).toBe('24h');
    expect(parseJwtExpiration('1h')).toBe('1h');
  });

  it('accepts minutes', () => {
    expect(parseJwtExpiration('30m')).toBe('30m');
  });

  it('accepts seconds', () => {
    expect(parseJwtExpiration('86400s')).toBe('86400s');
    expect(parseJwtExpiration('900s')).toBe('900s');
  });

  it('accepts milliseconds', () => {
    expect(parseJwtExpiration('500ms')).toBe('500ms');
  });

  it('accepts days', () => {
    expect(parseJwtExpiration('7d')).toBe('7d');
  });

  it('trims surrounding whitespace before validation', () => {
    expect(parseJwtExpiration('  24h  ')).toBe('24h');
  });

  it('throws on invalid pattern', () => {
    expect(() => parseJwtExpiration('24')).toThrow(/Invalid JWT_EXPIRATION/);
    expect(() => parseJwtExpiration('24hours')).toThrow(/Invalid JWT_EXPIRATION/);
    expect(() => parseJwtExpiration('abc')).toThrow(/Invalid JWT_EXPIRATION/);
    expect(() => parseJwtExpiration('-1h')).toThrow(/Invalid JWT_EXPIRATION/);
    expect(() => parseJwtExpiration('24H')).toThrow(/Invalid JWT_EXPIRATION/);
  });

  it('respects a custom fallback', () => {
    expect(parseJwtExpiration(undefined, '1h')).toBe('1h');
    expect(parseJwtExpiration(null, '7d')).toBe('7d');
  });
});

describe('isValidJwtExpiration', () => {
  it.each([
    ['24h', true],
    ['30m', true],
    ['86400s', true],
    ['500ms', true],
    ['7d', true],
    ['  24h  ', true],
    [undefined, false],
    [null, false],
    ['', false],
    ['   ', false],
    ['24', false],
    ['24hours', false],
    ['-1h', false],
    ['abc', false],
  ])('isValidJwtExpiration(%p) === %p', (input, expected) => {
    // Cast: jest.each with `unknown` typing for heterogeneous inputs.
    expect(isValidJwtExpiration(input as string | null | undefined)).toBe(expected);
  });
});
