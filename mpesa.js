// routes/mpesa.js
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  initiateSTKPush,
  handleSTKCallback,
  queryTransactionStatus,
  confirmManualPayment,
  getPaymentNumber
} = require('../controllers/mpesaController');

// Public routes (M-Pesa callbacks are public)
router.post('/callback', handleSTKCallback);
router.get('/payment-number', getPaymentNumber);

// Protected routes
router.post('/stk-push', protect, initiateSTKPush);
router.post('/query', protect, queryTransactionStatus);
router.post('/confirm-manual', protect, confirmManualPayment);

module.exports = router;