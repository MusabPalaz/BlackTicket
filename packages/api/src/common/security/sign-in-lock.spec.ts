import { describe, expect, it } from 'vitest';
import { signInSource } from './sign-in-lock';

describe('signInSource', () => {
  it('counts an IPv4 address as itself, in either spelling', () => {
    expect(signInSource('203.0.113.7')).toBe('203.0.113.7');
    expect(signInSource('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });

  it('counts every IPv6 address of one /64 together', () => {
    const network = '2001:db8:1:2::/64';
    expect(signInSource('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe(network);
    expect(signInSource('2001:DB8:1:2::1')).toBe(network);
    expect(signInSource('2001:0db8:0001:0002:0:0:0:9')).toBe(network);
    expect(signInSource('2001:db8:1:3::1')).not.toBe(network);
  });

  it('expands a shortened address before cutting it', () => {
    expect(signInSource('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(signInSource('::1')).toBe('0:0:0:0::/64');
    expect(signInSource('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
  });

  it('has an answer when the address is not known', () => {
    expect(signInSource(null)).toBe('unknown');
  });
});
