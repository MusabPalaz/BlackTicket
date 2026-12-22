import { createServer, type AddressInfo, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { SmtpTransport } from './smtp.transport';

const PASSWORD = 'the-mailbox-password';

/** A mail server that takes passwords but does not offer STARTTLS. */
function plainServer(): Promise<{ server: Server; port: number; received: string[] }> {
  const received: string[] = [];
  const server = createServer((socket) => {
    socket.on('error', () => undefined);
    socket.write('220 plain.example ESMTP\r\n');
    socket.on('data', (chunk) => {
      const line = chunk.toString();
      received.push(line);
      if (line.startsWith('EHLO')) socket.write('250-plain.example\r\n250 AUTH PLAIN LOGIN\r\n');
      else if (line.startsWith('AUTH')) socket.write('235 accepted\r\n');
      else if (line.startsWith('STARTTLS')) socket.write('502 not implemented\r\n');
      else socket.write('250 ok\r\n');
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () =>
      resolve({ server, port: (server.address() as AddressInfo).port, received }),
    );
  });
}

describe('SmtpTransport', () => {
  let server: Server | undefined;
  afterEach(() => server?.close());

  it('refuses a server without STARTTLS instead of sending it the password', async () => {
    const plain = await plainServer();
    server = plain.server;
    const transport = new SmtpTransport(
      { kind: 'smtp', host: '127.0.0.1', port: plain.port, secure: false, username: 'soc', password: '' },
      PASSWORD,
    );

    await expect(transport.verify()).rejects.toThrow();
    transport.close();

    const conversation = plain.received.join('');
    expect(conversation).toContain('STARTTLS');
    expect(conversation).not.toContain('AUTH');
  });
});
