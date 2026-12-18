import { Inject, Logger, OnModuleInit } from '@nestjs/common';
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type Redis from 'ioredis';
import type { Namespace, Socket } from 'socket.io';
import { CHAT_CHANNEL, chatRoom, LIVE_CHANNEL, rooms, WS_NAMESPACE, type ChatSignal, type LiveMessage } from '@pitchside/core';
import { REDIS_SUB } from '../common/redis';

const ROOM_RE = /^(live:all|(fixture|team|competition|chat):[A-Za-z0-9_-]{1,64})$/;
const MAX_ROOMS_PER_SOCKET = 200;

/**
 * Socket.IO gateway. The ingest worker publishes changes on Redis; every API
 * instance relays them to the sockets in the matching rooms.
 */
@WebSocketGateway({ namespace: WS_NAMESPACE, cors: { origin: true } })
export class LiveGateway implements OnModuleInit {
  private readonly log = new Logger('LiveGateway');
  @WebSocketServer() server: Namespace;

  constructor(@Inject(REDIS_SUB) private readonly sub: Redis) {}

  async onModuleInit() {
    await this.sub.subscribe(LIVE_CHANNEL, CHAT_CHANNEL);
    this.sub.on('message', (ch, raw) => {
      try {
        if (ch === LIVE_CHANNEL) this.relay(JSON.parse(raw) as LiveMessage);
        else if (ch === CHAT_CHANNEL) this.relayChat(JSON.parse(raw) as ChatSignal);
      } catch (e) { this.log.warn(`bad message: ${(e as Error).message}`); }
    });
  }

  private relay(m: LiveMessage) {
    if (!this.server) return;
    const id = m.kind === 'patch' ? m.patch.id : m.fixtureId;
    const comp = m.kind === 'patch' ? m.patch.competitionId : m.competitionId;
    const target = this.server.to([rooms.allLive, rooms.fixture(id), rooms.competition(comp), rooms.team(m.homeTeamId), rooms.team(m.awayTeamId)]);
    if (m.kind === 'patch') target.emit('fixture:patch', m.patch);
    else if (m.kind === 'events') target.emit('fixture:events', { fixtureId: m.fixtureId, added: m.added });
    else target.emit('fixture:goal', { fixtureId: m.fixtureId, teamId: m.teamId, score: m.score, event: m.event });
  }

  private relayChat(s: ChatSignal) {
    if (!this.server) return;
    if (s.kind === 'message') this.server.to(chatRoom(s.message.fixtureId)).emit('chat:message', s.message);
    else this.server.to(chatRoom(s.fixtureId)).emit('chat:hidden', { fixtureId: s.fixtureId, messageId: s.messageId });
  }

  @SubscribeMessage('subscribe')
  subscribe(@ConnectedSocket() socket: Socket, @MessageBody() room: unknown) {
    if (typeof room !== 'string' || !ROOM_RE.test(room)) return { ok: false, error: 'invalid room' };
    if (socket.rooms.size > MAX_ROOMS_PER_SOCKET) return { ok: false, error: 'too many rooms' };
    socket.join(room);
    return { ok: true };
  }

  @SubscribeMessage('unsubscribe')
  unsubscribe(@ConnectedSocket() socket: Socket, @MessageBody() room: unknown) {
    if (typeof room === 'string') socket.leave(room);
    return { ok: true };
  }
}
