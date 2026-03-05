// routes/tasks.js
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getUserTasks,
  getAllTasks,
  completeTask,
  generateTasks,
  getTaskStats
} = require('../controllers/taskController');

// Protected routes
router.get('/', protect, getUserTasks);
router.get('/all', protect, getAllTasks);
router.get('/stats', protect, getTaskStats);
router.post('/:id/complete', protect, completeTask);
router.post('/generate/:investmentId', protect, generateTasks);

module.exports = router;