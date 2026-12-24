export interface TeamsMessage {
  title: string;
  body: string;
  /** Absolute; the button under the message opens it. */
  url: string;
}

/**
 * The message as an Adaptive Card, which is what a Teams workflow expects.
 *
 * Text goes into text runs, not text blocks: a text block renders Markdown, and
 * a case title can come straight from an alert, so it could plant a link that
 * looks like ours.
 */
export function teamsCard(message: TeamsMessage) {
  const line = (text: string, style: Record<string, unknown> = {}) => ({
    type: 'RichTextBlock',
    inlines: [{ type: 'TextRun', text, ...style }],
  });
  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        contentUrl: null,
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body: [
            line(message.title, { weight: 'Bolder', size: 'Medium' }),
            ...(message.body ? [line(message.body)] : []),
          ],
          actions: [{ type: 'Action.OpenUrl', title: 'Open in Black Ticket', url: message.url }],
        },
      },
    ],
  };
}
