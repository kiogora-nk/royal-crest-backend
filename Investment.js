// models/Investment.js
const mongoose = require('mongoose');

const InvestmentSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  packageId: {
    type: Number,
    required: true
  },
  brand: {
    type: String,
    required: true
  },
  level: {
    type: String,
    required: true
  },
  amount: {
    type: Number,
    required: true,
    min: 0
  },
  dailyReturn: {
    type: Number,
    required: true,
    min: 0
  },
  totalReturn: {
    type: Number,
    required: true,
    min: 0
  },
  days: {
    type: Number,
    required: true,
    min: 1
  },
  daysCompleted: {
    type: Number,
    default: 0,
    min: 0
  },
  startDate: {
    type: Date,
    default: Date.now
  },
  lastReturnDate: {
    type: Date,
    default: null
  },
  status: {
    type: String,
    enum: ['pending', 'active', 'completed', 'cancelled'],
    default: 'pending'
  },
  paymentReference: {
    type: String,
    sparse: true
  },
  activatedAt: {
    type: Date,
    default: null
  },
  completedAt: {
    type: Date,
    default: null
  },
  metadata: {
    type: Object
  }
}, {
  timestamps: true
});

// Virtual for progress percentage
InvestmentSchema.virtual('progress').get(function() {
  return Math.round((this.daysCompleted / this.days) * 100);
});

// Virtual for remaining days
InvestmentSchema.virtual('remainingDays').get(function() {
  return Math.max(0, this.days - this.daysCompleted);
});

// Virtual for total earned so far
InvestmentSchema.virtual('earnedSoFar').get(function() {
  return this.daysCompleted * this.dailyReturn;
});

module.exports = mongoose.model('Investment', InvestmentSchema);