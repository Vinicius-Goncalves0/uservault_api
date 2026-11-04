import express, { json } from 'express';
import { authorizePayment } from './paymentLogic.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(json());

app.get('/health', (req, res) => {
  return res.status(200).json({ status: 'ok', service: 'payment-service' });
});

app.post('/authorize', (req, res) => {
  try {
    const result = authorizePayment(req.body);
    return res.status(200).json(result);
  } catch (error) {
    console.error('[payment-service] Error authorizing payment:', error);
    return res.status(500).json({
      approved: false,
      transactionId: null,
      status: 'error',
      reason: 'gateway_unavailable',
    });
  }
});

app.listen(PORT, () => {
  console.log(`[payment-service] Running on port ${PORT}`);
});