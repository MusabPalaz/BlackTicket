/**
 * Posting to a Microsoft Teams channel.
 *
 * One channel, through the address of a Teams workflow ("When a Teams webhook
 * request is received"). E-mail reaches a person; this reaches the shift.
 */

export const TeamsEvent = {
  /** A case opened as HIGH or CRITICAL. */
  CASE_OPENED: 'case-opened',
  SLA_BREACH: 'sla-breach',
  ALERT_BACKLOG: 'alert-backlog',
  HOLD_DUE: 'hold-due',
} as const;
export type TeamsEvent = (typeof TeamsEvent)[keyof typeof TeamsEvent];

export interface TeamsSettings {
  /** Off by default; nothing is posted until an administrator turns it on. */
  enabled: boolean;
  /** secret-box ciphertext: whoever has the address can post to the channel. */
  webhookUrl: string | null;
  events: TeamsEvent[];
  updatedAt: string | null;
  updatedById: string | null;
}

export const DEFAULT_TEAMS_SETTINGS: TeamsSettings = {
  enabled: false,
  webhookUrl: null,
  events: Object.values(TeamsEvent),
  updatedAt: null,
  updatedById: null,
};

/**
 * Where Microsoft serves workflow addresses: the current Power Platform host, the
 * Logic Apps one older flows still show, and the retired connectors' host, which
 * some tenants kept.
 */
const TEAMS_WEBHOOK_ZONES = ['api.powerplatform.com', 'logic.azure.com', 'webhook.office.com'];

/**
 * Whether an address is one Microsoft serves Teams workflows from.
 *
 * The server itself calls this address, so accepting any would let the settings
 * screen reach hosts inside the network the application runs in.
 */
export function isTeamsWebhookUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    // Older workflow addresses spell out :443, which URL drops as the default.
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    TEAMS_WEBHOOK_ZONES.some((zone) => url.hostname.endsWith(`.${zone}`))
  );
}
