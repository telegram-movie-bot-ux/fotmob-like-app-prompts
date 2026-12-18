import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { applyPatch, rooms, WS_NAMESPACE, type ClientToServer, type CompetitionFixtures, type ServerToClient } from '@pitchside/core';
import { API_URL } from './config';

let socket: Socket<ServerToClient, ClientToServer> | null = null;
export function getSocket() {
  if (!socket) socket = io(`${API_URL}${WS_NAMESPACE}`, { transports: ['websocket'], reconnectionDelayMax: 10_000 });
  return socket;
}

/**
 * Applies live patches straight into every cached fixture list, so the
 * Matches tab updates without refetching. Returns ids of fixtures that just
 * scored (for the goal animation) and whether the socket is connected.
 */
export function useLiveFixtures() {
  const qc = useQueryClient();
  const [goals, setGoals] = useState<Record<string, number>>({});
  const [connected, setConnected] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const s = getSocket();
    const join = () => { setConnected(true); s.emit('subscribe', rooms.allLive); };
    const left = () => setConnected(false);
    if (s.connected) join();
    s.on('connect', join);
    s.on('disconnect', left);

    s.on('fixture:patch', (p) => {
      qc.setQueriesData<CompetitionFixtures[]>({ queryKey: ['fixtures'] }, (groups) => groups?.map((g) =>
        g.competition.id !== p.competitionId ? g : { ...g, fixtures: g.fixtures.map((f) => (f.id === p.id ? applyPatch(f, p) : f)) }));
      qc.setQueryData(['match', p.id], (m: any) => (m ? { ...m, fixture: applyPatch(m.fixture, p) } : m));
    });
    s.on('fixture:events', ({ fixtureId, added }) => {
      qc.setQueryData(['match', fixtureId], (m: any) => (m ? { ...m, events: [...m.events, ...added] } : m));
    });
    s.on('fixture:goal', ({ fixtureId }) => {
      setGoals((g) => ({ ...g, [fixtureId]: Date.now() }));
      timers.current.push(setTimeout(() => setGoals(({ [fixtureId]: _, ...rest }) => rest), 6000));
    });
    return () => {
      s.off('connect', join); s.off('disconnect', left);
      s.off('fixture:patch'); s.off('fixture:events'); s.off('fixture:goal');
      timers.current.forEach(clearTimeout);
    };
  }, [qc]);

  return { goals, connected };
}
