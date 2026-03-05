// models/Task.js
const mongoose = require('mongoose');

const TaskSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  investmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Investment',
    required: true
  },
  taskType: {
    type: String,
    enum: ['regular', 'bonus'],
    default: 'regular'
  },
  title: {
    type: String,
    required: true
  },
  description: {
    type: String
  },
  reward: {
    type: Number,
    required: true,
    min: 0
  },
  status: {
    type: String,
    enum: ['pending', 'completed', 'expired'],
    default: 'pending'
  },
  dueDate: {
    type: Date,
    required: true
  },
  completedAt: {
    type: Date
  }
}, {
  timestamps: true
});

// Index for user's pending tasks
TaskSchema.index({ userId: 1, status: 1, dueDate: 1 });

module.exports = mongoose.model('Task', TaskSchema);