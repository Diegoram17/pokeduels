import { describe, it, expect, beforeEach, vi } from 'vitest';

// Unit test for the bot team auto-selection guard. `pool` and the team-selection
// writers are mocked — this asserts the idempotency guard (skip when the bot
// already has a team) that lets advanceTournamentOrRematch re-seed bot seats
// after a match wipe without a double-insert (23505).
const { poolMock } = vi.hoisted(() => ({
  poolMock: { query: vi.fn(), connect: vi.fn() },
}));
vi.mock('../db/pool.js', () => ({ pool: poolMock }));
vi.mock('../repositories/duelRepository.js', () => ({
  getPlayerRoster: vi.fn(),
  activateLead: vi.fn(),
}));

import { autoSelectBotTeam } from '../ws/botManager.js';
import { readFileSync } from 'node:fs';
import { BOT_TRAINERS, botNickname, pickTrainer, teamForNickname } from '../ws/botTrainers.js';

const ROOM_ID = 5;
const BOT_ID = 88;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('autoSelectBotTeam', () => {
  it('is a no-op when the bot already has team_selections rows in the room (idempotent re-seed guard)', async () => {
    // First query is the guard: the bot already has a team.
    poolMock.query.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });

    await autoSelectBotTeam(ROOM_ID, BOT_ID);

    const [guardSql, guardArgs] = poolMock.query.mock.calls[0];
    expect(guardSql).toContain('team_selections');
    expect(guardArgs).toEqual([ROOM_ID, BOT_ID]);
    expect(poolMock.query).toHaveBeenCalledTimes(1);
  });

  it("stores the trainer's own team without a starter and marks the bot ready", async () => {
    poolMock.query
      .mockResolvedValueOnce({ rows: [] }) // guard: no existing team
      .mockResolvedValueOnce({ rows: [{ nickname: '🤖 Brock' }] })
      .mockResolvedValue({ rows: [] });

    await autoSelectBotTeam(ROOM_ID, BOT_ID);

    const [insertSql, insertArgs] = poolMock.query.mock.calls[2];
    expect(insertSql).toContain('INSERT INTO team_selections');
    expect(insertArgs).toEqual([ROOM_ID, BOT_ID, BOT_TRAINERS.Brock]);
    expect(poolMock.query.mock.calls[3][0]).toMatch(/UPDATE room_players SET ready = TRUE/);
  });
});

describe('bot trainers', () => {
  const { starters, catalog } = JSON.parse(readFileSync(new URL('../../seed-data.json', import.meta.url), 'utf8'));
  const names = new Set([...starters, ...catalog].map((p) => p.name));

  it.each(Object.entries(BOT_TRAINERS))('%s has six different pokemon from the catalog', (_, team) => {
    expect(new Set(team).size).toBe(6);
    expect(team.filter((name) => !names.has(name))).toEqual([]);
  });

  it('never picks a trainer already in the room', () => {
    const all = Object.keys(BOT_TRAINERS);
    expect(pickTrainer(all.filter((t) => t !== 'Misty').map(botNickname))).toBe('Misty');
  });

  it('gives a team even to a bot with an unknown name', () => {
    expect(teamForNickname('🤖 Serena352')).toHaveLength(6);
  });
});
