import {
  getDuelState,
  applySwitchDecision,
  markDuelInProgress,
} from '../repositories/duelRepository.js';
import { PHASES, EVENTS, transition } from '../engine/stateMachine.js';
import { ROUND_SUB_STATES } from './duelRoundState.js';
import { isBotPlayer, selectBotLead, makeBotDuelAction } from './botManager.js';
import { child } from '../lib/logger.js';

// Every round deals damage, so a duel ends long before this; it only bounds a bug.
const MAX_ROUNDS = 500;
const MAX_FAILED_ROUNDS = 3;

/**
 * Plays a duel between two bots from lead selection to the end. Bots otherwise
 * act only in response to a human's socket event, so without this a bracket
 * duel with no human would stay `pending` and block the tournament.
 *
 * Rounds go through the shared turn cycle, which owns the finish and the
 * bracket advance. No-op when a human takes part or the duel already started.
 * Callers do not await it: it never rejects, failures are logged.
 *
 * @param {import('socket.io').Server} io
 * @param {number} duelId
 * @param {{ turnCycle: object, phaseStore: object, roundState: object }} ctx
 */
export async function playBotDuel(io, duelId, { turnCycle, phaseStore, roundState }) {
  try {
    const { duel } = await getDuelState(duelId);
    const bots = [duel.player1_id, duel.player2_id];
    for (const botId of bots) {
      if (!(await isBotPlayer(botId))) return;
    }
    // Check and claim with no await in between: two callers cannot both play it.
    if (phaseStore.get(duelId) !== PHASES.LEAD_SELECTION) return;
    phaseStore.set(duelId, transition(PHASES.LEAD_SELECTION, EVENTS.SELECT_LEADS));

    for (const botId of bots) {
      await selectBotLead(duelId, botId);
      roundState.markLeadReady(duelId, botId);
    }
    roundState.set(duelId, ROUND_SUB_STATES.AWAITING_ACTIONS);
    await markDuelInProgress(duelId);

    let failed = 0;
    for (let round = 0; round < MAX_ROUNDS && failed < MAX_FAILED_ROUNDS; round += 1) {
      const state = await getDuelState(duelId);
      if (state?.duel.status !== 'in_progress') return;
      for (const botId of bots) {
        const action = await makeBotDuelAction(duelId, botId, state.pokemonStates);
        if (action?.type === 'switch') await applySwitchDecision(duelId, botId, action.pokemonId);
        turnCycle.bufferAction(duelId, botId, { moveIndex: action?.moveIndex ?? 4 });
      }
      failed = (await turnCycle.attemptResolveTurn(io, duelId)) ? 0 : failed + 1;
    }
    throw new Error('Bot duel did not finish');
  } catch (err) {
    child({ duelId }).error({ err }, 'bot duel failed');
  }
}
