// server.js
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');
const cron = require('node-cron');

// Load environment variables
dotenv.config();

// Import routes
const authRoutes = require('./routes/auth');
const mpesaRoutes = require('./routes/mpesa');
const investmentRoutes = require('./routes/investments');
const taskRoutes = require('./routes/tasks');

// Import database connection
const connectDB = require('./config/database');

// Initialize Express
const app = express();

// Connect to database
connectDB();

// Middleware
app.use(cors({
  origin: ['http://localhost:3000', 'http://localhost:5500', 'https://royal-crest.netlify.app'],
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/mpesa', mpesaRoutes);
app.use('/api/investments', investmentRoutes);
app.use('/api/tasks', taskRoutes);

// Health check endpoint
app.get('/', (req, res) => {
  res.json({ 
    success: true,
    message: 'Royal Crest Investment API is running',
    timestamp: new Date(),
    businessNumber: process.env.BUSINESS_PHONE_NUMBER
  });
});

// Scheduled task to process daily returns (runs at midnight)
cron.schedule('0 0 * * *', async () => {
  console.log('🔄 Processing daily returns...');
  try {
    const axios = require('axios');
    await axios.post('http://localhost:5000/api/investments/process-returns', {}, {
      headers: { 'x-cron-secret': process.env.CRON_SECRET }
    });
    console.log('✅ Daily returns processed');
  } catch (error) {
    console.error('❌ Error processing returns:', error.message);
  }
});

// Scheduled task to check pending payments (runs every 10 minutes)
cron.schedule('*/10 * * * *', async () => {
  console.log('🔄 Checking pending payments...');
  const { checkPendingPayments } = require('./controllers/mpesaController');
  await checkPendingPayments();
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Server Error:', err.stack);
  res.status(500).json({ 
    success: false, 
    message: 'Something went wrong!',
    error: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error'
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ 
    success: false, 
    message: 'Route not found' 
  });
});

// Start server
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`=================================`);
  console.log(`✅ Royal Crest API Server`);
  console.log(`📡 Port: ${PORT}`);
  console.log(`💰 Payment Number: ${process.env.BUSINESS_PHONE_NUMBER}`);
  console.log(`📱 M-Pesa Environment: ${process.env.MPESA_ENVIRONMENT}`);
  console.log(`=================================`);
});