// routes/investments.js
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getUserInvestments,
  getActiveInvestments,
  getInvestment,
  processDailyReturns,
  getInvestmentStats
} = require('../controllers/investmentController');

// Protected routes
router.get('/', protect, getUserInvestments);
router.get('/active', protect, getActiveInvestments);
router.get('/stats', protect, getInvestmentStats);
router.get('/:id', protect, getInvestment);

// Cron route (protected by secret, not user auth)
router.post('/process-returns', processDailyReturns);

module.exports = router;