import { describe, expect, it } from 'vitest';
import { isTeamsWebhookUrl } from './teams';

describe('isTeamsWebhookUrl', () => {
  it.each([
    'https://default0a1b.0c.environment.api.powerplatform.com:443/powerautomate/automations/direct/workflows/x/triggers/manual/paths/invoke?api-version=1&sig=y',
    'https://prod-03.westeurope.logic.azure.com:443/workflows/x/triggers/manual/paths/invoke?sig=y',
    'https://contoso.webhook.office.com/webhookb2/x',
  ])('accepts %s', (url) => {
    expect(isTeamsWebhookUrl(url)).toBe(true);
  });

  it.each([
    'http://prod-03.westeurope.logic.azure.com/workflows/x',
    'https://prod-03.westeurope.logic.azure.com:8443/workflows/x',
    'https://logic.azure.com.example.net/workflows/x',
    'https://evillogic.azure.com/workflows/x',
    'https://user:secret@a.logic.azure.com/workflows/x',
    'https://169.254.169.254/latest/meta-data',
    'https://localhost/x',
    'not a url',
  ])('refuses %s', (url) => {
    expect(isTeamsWebhookUrl(url)).toBe(false);
  });
});
