import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import pg from 'pg';
import { ensureSchemaAndSeed } from './helpers.js';
import { getRoomState } from '../db/rooms.js';
import { createBot } from '../ws/botManager.js';
import { createDuelContext } from '../ws/duelContext.js';
import { bootstrapBracketIfReady } from '../ws/duelBootstrap.js';
import { advanceTournamentOrRematch } from '../ws/tournamentLifecycle.js';
import { loadTypeEffectivenessCache } from '../engine/typeEffectiveness.js';

// A tournament with one human: the duels between bots must play themselves,
// whether the human wins (third place is bot vs bot) or loses (the final is).
const { Pool } = pg;

describe.skipIf(!process.env.DATABASE_URL)('bot vs bot bracket duels (requires DATABASE_URL)', () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const roomIds = [];

  beforeAll(async () => {
    await ensureSchemaAndSeed(pool);
    await loadTypeEffectivenessCache(pool);
  });

  afterAll(async () => {
    await pool.query('DELETE FROM rooms WHERE id = ANY($1::int[])', [roomIds]);
    await pool.end();
  });

  async function roomWithThreeBots() {
    const { rows: players } = await pool.query(
      "INSERT INTO players (nickname) VALUES ('Human') RETURNING id",
    );
    const human = players[0].id;
    const { rows: rooms } = await pool.query(
      'INSERT INTO rooms (code, max_players, created_by) VALUES ($1, 4, $2) RETURNING id',
      [Math.random().toString(36).slice(2, 8).toUpperCase(), human],
    );
    const roomId = rooms[0].id;
    roomIds.push(roomId);
    await pool.query(
      "INSERT INTO room_players (room_id, player_id, nickname, connected, ready) VALUES ($1, $2, 'Human', TRUE, TRUE)",
      [roomId, human],
    );
    for (let i = 0; i < 3; i += 1) await createBot(roomId, human);
    return { roomId, human };
  }

  it('seats three different trainers with six pokemon each, leaving every starter free', async () => {
    const { roomId } = await roomWithThreeBots();
    const { rows } = await pool.query(
      `SELECT rp.nickname, rp.ready, COUNT(ts.id)::int AS team, BOOL_OR(ts.is_starter) AS starter
       FROM room_players rp JOIN team_selections ts USING (room_id, player_id)
       WHERE rp.room_id = $1 GROUP BY 1, 2`,
      [roomId],
    );
    expect(rows).toHaveLength(3);
    for (const bot of rows) expect(bot).toMatchObject({ ready: true, team: 6, starter: false });

    const seats = (await getRoomState(roomId)).players;
    expect(seats.filter((seat) => seat.team?.length === 6)).toHaveLength(3);
  });

  it('opens a single bracket when several players ready at once', async () => {
    const io = { to: () => ({ emit() {} }) };
    const { roomId } = await roomWithThreeBots();
    // No turn cycle: the semifinals stay as created.
    const { phaseStore, roundState } = createDuelContext({ bracketWalkoverTimers: { arm() {} } });
    await Promise.all(
      Array.from({ length: 4 }, () => bootstrapBracketIfReady(io, roomId, { phaseStore, roundState })),
    );
    const { rows } = await pool.query('SELECT player1_id, player2_id FROM duels WHERE room_id = $1', [roomId]);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.flatMap((d) => [d.player1_id, d.player2_id])).size).toBe(4);
  });

  const duelOf = async (roomId, round, human, mine) => {
    const { rows } = await pool.query('SELECT * FROM duels WHERE room_id = $1 AND round = $2', [roomId, round]);
    return rows.find((d) => [d.player1_id, d.player2_id].includes(human) === mine);
  };

  it.each([
    ['wins', true, 'final', 'tercer_puesto'],
    ['loses', false, 'tercer_puesto', 'final'],
  ])('completes the bracket when the human %s the semifinal', async (_, humanWins, humanRound, botRound) => {
    const emit = vi.fn();
    const io = { to: () => ({ emit }) };
    const { roomId, human } = await roomWithThreeBots();
    const ctx = createDuelContext({ bracketWalkoverTimers: { arm() {} } });

    /** Ends the human's duel as the socket handlers do. */
    const finishHumanDuel = async (round, won) => {
      const duel = await duelOf(roomId, round, human, true);
      const rival = duel.player1_id === human ? duel.player2_id : duel.player1_id;
      await pool.query("UPDATE duels SET status = 'in_progress' WHERE id = $1", [duel.id]);
      await ctx.lifecycle.finishDuel(io, duel.id, won ? human : rival, 'surrender');
      await advanceTournamentOrRematch(io, roomId, duel.id, ctx);
    };
    const botDuelFinished = (round) =>
      vi.waitFor(
        async () => expect(await duelOf(roomId, round, human, false)).toMatchObject({ status: 'finished', end_reason: 'ko' }),
        { timeout: 20000, interval: 50 },
      );

    await bootstrapBracketIfReady(io, roomId, ctx);
    await botDuelFinished('semifinal');
    await finishHumanDuel('semifinal', humanWins);
    await botDuelFinished(botRound);
    await finishHumanDuel(humanRound, true);

    await vi.waitFor(() => expect(emit).toHaveBeenCalledWith('room:final_ranking', expect.anything()));
    const [, { ranking }] = emit.mock.calls.find(([event]) => event === 'room:final_ranking');
    expect(ranking.map((r) => r.finalRank)).toEqual([1, 2, 3, 4]);
    expect(ranking.find((r) => r.playerId === human).finalRank).toBe(humanWins ? 1 : 3);
  });
});
