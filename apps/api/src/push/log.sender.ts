import { Logger } from '@nestjs/common';
import type { PushMessage, PushSender, SendResult } from './types';

/** Development stand-in: logs what would be pushed. */
export class LogSender implements PushSender {
  readonly provider = 'log' as const;
  private readonly log = new Logger('Push');
  async send(token: string, msg: PushMessage): Promise<SendResult> {
    this.log.log(`→ ${token.slice(0, 10)}… | ${msg.title}${msg.body ? ` | ${msg.body}` : ''}`);
    return 'ok';
  }
}
