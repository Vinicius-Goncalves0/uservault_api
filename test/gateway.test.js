import assert from 'node:assert/strict';
import { test } from 'node:test';

import { authorizePayment } from '../api/integration/paymentGateway.js';

const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const APPROVED_CARD = '4111111111111111';

test('gateway aprova Pix com identificador de transação pix_<uuid>', async () => {
  const payment = await authorizePayment({ amount: 44.8, method: 'pix' });

  assert.equal(payment.approved, true);
  assert.equal(payment.status, 'approved');
  assert.equal(payment.reason, null);
  assert.match(payment.transactionId, new RegExp(`^pix_${UUID_PATTERN}$`));
});

test('gateway aprova boleto com identificador de transação boleto_<uuid>', async () => {
  const payment = await authorizePayment({ amount: 44.8, method: 'boleto' });

  assert.equal(payment.approved, true);
  assert.equal(payment.status, 'approved');
  assert.match(payment.transactionId, new RegExp(`^boleto_${UUID_PATTERN}$`));
});

test('gateway aprova cartão válido com identificador de transação card_<uuid>', async () => {
  const payment = await authorizePayment({
    amount: 44.8,
    method: 'card',
    cardNumber: APPROVED_CARD,
  });

  assert.equal(payment.approved, true);
  assert.equal(payment.status, 'approved');
  assert.equal(payment.reason, null);
  assert.match(payment.transactionId, new RegExp(`^card_${UUID_PATTERN}$`));
});

test('gateway recusa cartão terminado em 0000', async () => {
  const payment = await authorizePayment({
    amount: 44.8,
    method: 'card',
    cardNumber: '4111111111110000',
  });

  assert.deepEqual(payment, {
    approved: false,
    transactionId: null,
    status: 'declined',
    reason: 'card_declined',
  });
});

test('gateway recusa cartão acima de 10000 e aprova o valor limite', async () => {
  const overLimit = await authorizePayment({
    amount: 10000.01,
    method: 'card',
    cardNumber: APPROVED_CARD,
  });
  const atLimit = await authorizePayment({
    amount: 10000,
    method: 'card',
    cardNumber: APPROVED_CARD,
  });

  assert.equal(overLimit.approved, false);
  assert.equal(overLimit.status, 'declined');
  assert.equal(overLimit.reason, 'insufficient_limit');
  assert.equal(atLimit.approved, true);
});

test('gateway recusa método de pagamento não suportado', async () => {
  const payment = await authorizePayment({ amount: 10, method: 'bitcoin' });

  assert.equal(payment.approved, false);
  assert.equal(payment.status, 'declined');
  assert.equal(payment.reason, 'unsupported_method');
  assert.equal(payment.transactionId, null);
});

test('gateway representa falhas de rede com status de erro sem chamadas externas', async () => {
  const payment = await authorizePayment({
    amount: 10,
    method: 'card',
    cardNumber: {
      toString() {
        throw new Error('gateway unavailable');
      },
    },
  });

  assert.deepEqual(payment, {
    approved: false,
    transactionId: null,
    status: 'error',
    reason: 'gateway_unavailable',
  });
});
