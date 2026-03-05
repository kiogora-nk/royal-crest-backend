// config/database.js
const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true
    });
    
    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
    
    // Create indexes for better performance
    await Promise.all([
      conn.connection.db.collection('payments').createIndex({ mpesaReceiptNumber: 1 }, { sparse: true }),
      conn.connection.db.collection('payments').createIndex({ checkoutRequestId: 1 }),
      conn.connection.db.collection('payments').createIndex({ status: 1 }),
      conn.connection.db.collection('users').createIndex({ email: 1 }, { unique: true }),
      conn.connection.db.collection('users').createIndex({ phone: 1 }, { unique: true }),
      conn.connection.db.collection('users').createIndex({ referralCode: 1 }, { unique: true }),
      conn.connection.db.collection('investments').createIndex({ userId: 1, status: 1 }),
      conn.connection.db.collection('transactions').createIndex({ userId: 1, createdAt: -1 })
    ]);
    
    console.log('✅ Database indexes created');
    
  } catch (error) {
    console.error(`❌ MongoDB Connection Error: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;