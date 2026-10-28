import { randomUUID } from 'node:crypto';

export const PAYMENT_STATUS = {
  APPROVED: 'approved',
  DECLINED: 'declined',
  ERROR: 'error',
};

const TRANSACTION_PREFIXES = {
  pix: 'pix',
  boleto: 'boleto',
  card: 'card',
};

const DECLINED_CARD_SUFFIX = '0000';
const CARD_AMOUNT_LIMIT = 10000;

function buildTransactionId(method) {
  return `${TRANSACTION_PREFIXES[method]}_${randomUUID()}`;
}

function declined(reason) {
  return {
    approved: false,
    transactionId: null,
    status: PAYMENT_STATUS.DECLINED,
    reason,
  };
}

export async function authorizePayment({ amount, method, cardNumber } = {}) {
  if (!Object.hasOwn(TRANSACTION_PREFIXES, method)) {
    return declined('unsupported_method');
  }

  try {
    if (method === 'card') {
      const digits = String(cardNumber ?? '');

      if (digits.endsWith(DECLINED_CARD_SUFFIX)) {
        return declined('card_declined');
      }

      if (Number(amount) > CARD_AMOUNT_LIMIT) {
        return declined('insufficient_limit');
      }
    }

    return {
      approved: true,
      transactionId: buildTransactionId(method),
      status: PAYMENT_STATUS.APPROVED,
      reason: null,
    };
  } catch {
    return {
      approved: false,
      transactionId: null,
      status: PAYMENT_STATUS.ERROR,
      reason: 'gateway_unavailable',
    };
  }
}
