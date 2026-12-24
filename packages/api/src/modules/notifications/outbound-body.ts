import { Tlp } from '@black-ticket/shared';

/**
 * The detail line of a message that leaves the application.
 *
 * TLP:RED is for the people working the case and nobody else, while a mailbox or
 * a channel is read by assistants, delegates and whoever holds the archive. Such
 * a message says which case needs somebody, and the rest is read after signing in.
 */
export function outboundBody(body: string, tlp?: Tlp): string {
  return tlp === Tlp.RED
    ? 'This case is TLP:RED, so its details are shown only in the application.'
    : body;
}
