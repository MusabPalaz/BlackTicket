import { ObservableType } from '@black-ticket/shared';
import { describe, expect, it } from 'vitest';
import { indicatorSearchTerm, indicatorText } from './indicator-text';

describe('searching alerts by indicator', () => {
  it.each([
    [ObservableType.IP, '185.220.101[.]4', '185.220.101.4'],
    [ObservableType.DOMAIN, 'Evil.Example.COM', 'evil[.]example.com'],
    [ObservableType.URL, 'hxxp://Evil.example.com/Pay', 'evil.example.com'],
    [ObservableType.HASH_MD5, 'D41D8CD98F00B204E9800998ECF8427E', 'd41d8cd98f00'],
  ])('finds a %s sent as %s by typing %s', (type, sent, typed) => {
    expect(indicatorText([{ type, value: sent }])).toContain(indicatorSearchTerm(typed));
  });

  it('keeps a value that is not valid for its type', () => {
    expect(indicatorText([{ type: ObservableType.IP, value: 'VPN-Gateway' }])).toBe('vpn-gateway');
  });

  it('lists an indicator once however it was spelled', () => {
    const text = indicatorText([
      { type: ObservableType.IP, value: '10.0.0.1' },
      { type: ObservableType.IP, value: '10.0.0[.]1' },
    ]);
    expect(text).toBe('10.0.0.1');
  });
});
