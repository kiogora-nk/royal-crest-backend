// models/Payment.js
const mongoose = require('mongoose');

const PaymentSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  investmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Investment'
  },
  amount: {
    type: Number,
    required: true,
    min: 0
  },
  phoneNumber: {
    type: String,
    required: true
  },
  businessNumber: {
    type: String,
    default: '254791951229'  // YOUR NUMBER 0791951229
  },
  mpesaReceiptNumber: {
    type: String,
    sparse: true,
    unique: true
  },
  transactionId: {
    type: String,
    sparse: true
  },
  checkoutRequestId: {
    type: String,
    required: true,
    unique: true
  },
  merchantRequestId: {
    type: String
  },
  resultCode: {
    type: Number
  },
  resultDesc: {
    type: String
  },
  status: {
    type: String,
    enum: ['pending', 'completed', 'failed', 'cancelled'],
    default: 'pending'
  },
  paymentMethod: {
    type: String,
    enum: ['mpesa_stk', 'mpesa_c2b', 'manual'],
    default: 'mpesa_stk'
  },
  packageDetails: {
    type: Object
  },
  metadata: {
    type: Object
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  completedAt: {
    type: Date
  }
}, {
  timestamps: true
});

// Indexes for quick lookup
PaymentSchema.index({ checkoutRequestId: 1 });
PaymentSchema.index({ mpesaReceiptNumber: 1 });
PaymentSchema.index({ status: 1 });
PaymentSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Payment', PaymentSchema);