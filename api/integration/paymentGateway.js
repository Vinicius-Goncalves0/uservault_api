export const PAYMENT_STATUS = {
  APPROVED: 'approved',
  DECLINED: 'declined',
  ERROR: 'error',
};

const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || 'http://payment-gateway:3001';

// Fallback local para testes quando PAYMENT_SERVICE_URL não está configurado ou é 'local'
const USE_LOCAL_FALLBACK = !process.env.PAYMENT_SERVICE_URL || process.env.PAYMENT_SERVICE_URL === 'local';

import { randomUUID } from 'node:crypto';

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

function authorizePaymentLocal({ amount, method, cardNumber } = {}) {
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

export async function authorizePayment(paymentData = {}) {
  // Modo fallback local para testes
  if (USE_LOCAL_FALLBACK) {
    return authorizePaymentLocal(paymentData);
  }

  try {
    const response = await fetch(`${PAYMENT_SERVICE_URL}/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(paymentData),
      signal: AbortSignal.timeout(5000), // Timeout de 5s para resiliência
    });

    if (!response.ok) {
      return {
        approved: false,
        transactionId: null,
        status: PAYMENT_STATUS.ERROR,
        reason: 'gateway_unavailable',
      };
    }

    return await response.json();
  } catch (error) {
    console.error('[monolith->payment-service] Connection error:', error.message);
    return {
      approved: false,
      transactionId: null,
      status: PAYMENT_STATUS.ERROR,
      reason: 'gateway_unavailable',
    };
  }
}