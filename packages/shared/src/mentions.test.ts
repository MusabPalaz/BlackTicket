import { describe, expect, it } from 'vitest';
import { mentionedUsernames } from './mentions';

describe('mentionedUsernames', () => {
  it('finds people wherever they are addressed', () => {
    expect(mentionedUsernames('@analyst1 can you ask (@SocLead1)?\n@m.kaya too')).toEqual([
      'analyst1',
      'soclead1',
      'm.kaya',
    ]);
  });

  it('reads past the punctuation that ends a sentence', () => {
    expect(mentionedUsernames('Ask @analyst1.')).toContain('analyst1');
  });

  it('does not take an e-mail address for a person', () => {
    expect(mentionedUsernames('Reported by m.kaya@example.com')).toEqual([]);
  });
});
