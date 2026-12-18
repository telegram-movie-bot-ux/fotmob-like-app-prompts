import Link from 'next/link';
import { RADAR_LABEL, SERIES_COLORS } from '@pitchside/core';
import { api, orNull } from '../../lib/api';
import { Crest } from '../../components/Bits';
import { Radar } from '../../components/Charts';
import { SearchResults } from '../../components/SearchResults';

export const dynamic = 'force-dynamic';

const fmt = (v: number | null, pct?: boolean) => (v == null ? '–' : pct ? `${Math.round(v)}%` : v >= 10 ? v.toFixed(1) : v.toFixed(2));

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ ids?: string; q?: string }> }) {
  const sp = await searchParams;
  const ids = [...new Set((sp.ids ?? '').split(',').filter(Boolean))].slice(0, 3);
  const q = (sp.q ?? '').trim();
  const data = ids.length >= 2 ? await orNull(api.compare(ids)) : null;
  const solo = ids.length === 1 ? await orNull(api.player(ids[0])) : null;
  const hits = q.length >= 2 && ids.length < 3 ? (await api.search(q)).hits.filter((h) => h.kind === 'player' && !ids.includes(h.id)) : [];

  const picker = ids.length < 3 && (
    <section className="card pad">
      <p className="section-title">Add a player</p>
      <form action="/compare"><input type="hidden" name="ids" value={ids.join(',')} /><input className="search" name="q" defaultValue={q} placeholder="Player name" aria-label="Find a player to compare" /></form>
      {hits.length > 0 && <SearchResults hits={hits} href={(h) => `/compare?ids=${[...ids, h.id].join(',')}`} />}
      {q.length >= 2 && !hits.length && <p className="muted">No players found for “{q}”.</p>}
    </section>
  );

  return (
    <>
      <h1>Compare players</h1>
      <p className="muted">Per-90 values and percentiles against players in the same position and league (min. 450 minutes).</p>
      {ids.length < 2 && (solo ? <p>Comparing with <Link href={`/player/${solo.player.id}`}><b>{solo.player.name}</b></Link>. Pick one or two more players.</p> : <p>Pick two or three players.</p>)}
      {data && (
        <>
          <div className="compare-heads">
            {data.players.map((p, i) => (
              <div key={p.player.id} className="card pad" style={{ borderColor: SERIES_COLORS[i], borderWidth: 2 }}>
                <Crest src={p.player.photoUrl} name={p.player.name} size={40} />
                <Link href={`/player/${p.player.id}`}><b>{p.player.name}</b></Link>
                <small className="muted">{p.team?.name} · {p.competition?.name}</small>
                {ids.length > 2 && <Link className="muted small" href={`/compare?ids=${ids.filter((x) => x !== p.player.id).join(',')}`}>✕ Remove</Link>}
              </div>
            ))}
          </div>
          <section className="card pad">
            <Radar labels={data.metrics.map((m) => RADAR_LABEL[m.key] ?? m.label)} series={data.players.map((p, i) => ({ color: SERIES_COLORS[i], values: p.values.map((v) => v.percentile) }))}
              title={data.players.map((p) => `${p.player.name}: ${p.values.map((v, i) => `${data.metrics[i].label} ${v.percentile ?? 'n/a'}`).join(', ')}`).join('. ')} />
            <table className="compare-table">
              <thead><tr><th>Metric</th>{data.players.map((p, i) => <th key={p.player.id} style={{ color: SERIES_COLORS[i] }}>{p.player.name.split(' ').slice(-1)[0]}</th>)}</tr></thead>
              <tbody>
                {data.metrics.map((m, mi) => {
                  const vals = data.players.map((p) => p.values[mi].value);
                  const nums = vals.filter((v): v is number => v != null);
                  const best = nums.length ? (m.lowerIsBetter ? Math.min(...nums) : Math.max(...nums)) : null;
                  return <tr key={m.key}><td>{m.label}</td>{data.players.map((p, i) => <td key={p.player.id} style={vals[i] === best ? { color: SERIES_COLORS[i], fontWeight: 800 } : undefined}>{fmt(vals[i], m.percent)} <small className="muted">{p.values[mi].percentile != null ? `${p.values[mi].percentile}th` : ''}</small></td>)}</tr>;
                })}
                {([['Apps', 'appearances'], ['Minutes', 'minutes'], ['Goals', 'goals'], ['Assists', 'assists']] as const).map(([label, k]) => (
                  <tr key={k}><td>{label}</td>{data.players.map((p) => <td key={p.player.id}>{p.total?.[k] ?? '–'}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
      {ids.length >= 2 && !data && <p className="muted">Couldn’t compare these players.</p>}
      {picker}
    </>
  );
}
