import test from 'node:test';
import assert from 'node:assert/strict';
import { validateStatusTransition } from '../src/domain/ticketStateMachine.ts';
import { classifyDeliveryError, computeBackoffMs } from '../src/domain/deliveryTruth.ts';

test('ticketStateMachine allows OPEN -> IN_PROGRESS for AGENT', () => {
  const res = validateStatusTransition({
    currentStatus: 'OPEN',
    targetStatus: 'IN_PROGRESS',
    actorRole: 'AGENT',
  });
  assert.deepEqual(res, { ok: true, idempotent: false });
});

test('deliveryTruth classifies ETIMEDOUT as UNCERTAIN and computes exponential backoff', () => {
  const err = Object.assign(new Error('Timed out'), { code: 'ETIMEDOUT' });
  assert.equal(classifyDeliveryError(err).outcome, 'UNCERTAIN');
  assert.equal(computeBackoffMs(1, 1000), 1000);
  assert.equal(computeBackoffMs(3, 1000), 4000);
});
