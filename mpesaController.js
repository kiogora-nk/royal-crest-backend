// controllers/mpesaController.js
const Payment = require('../models/Payment');
const Investment = require('../models/Investment');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Task = require('../models/Task');
const {
  getAccessToken,
  getTimestamp,
  generatePassword,
  formatPhoneNumber,
  generateReference
} = require('../utils/mpesaUtils');
const axios = require('axios');

// M-Pesa API URLs
const MPESA_STK_URL = 'https://api.safaricom.co.ke/mpesa/stkpush/v1/processrequest';
const MPESA_QUERY_URL = 'https://api.safaricom.co.ke/mpesa/stkpushquery/v1/query';

// Your business number (0791951229)
const BUSINESS_NUMBER = '254791951229';

// @desc    Initiate STK Push payment
// @route   POST /api/mpesa/stk-push
const initiateSTKPush = async (req, res) => {
  try {
    const { phoneNumber, amount, userId, packageDetails } = req.body;

    // Validate required fields
    if (!phoneNumber || !amount || !userId || !packageDetails) {
      return res.status(400).json({ 
        success: false, 
        message: 'Missing required fields' 
      });
    }

    // Validate amount
    if (amount <= 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'Invalid amount' 
      });
    }

    // Format phone number
    const formattedPhone = formatPhoneNumber(phoneNumber);
    console.log(`📱 Formatted phone: ${formattedPhone}`);

    // Get access token
    const token = await getAccessToken();

    // Generate timestamp and password
    const timestamp = getTimestamp();
    const password = generatePassword(timestamp);

    // Generate unique reference
    const accountReference = generateReference();

    // Prepare STK push request
    const stkRequest = {
      BusinessShortCode: process.env.MPESA_SHORTCODE,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: Math.round(amount),
      PartyA: formattedPhone,
      PartyB: process.env.MPESA_SHORTCODE,
      PhoneNumber: formattedPhone,
      CallBackURL: `${process.env.CALLBACK_BASE_URL}${process.env.STK_CALLBACK_URL}`,
      AccountReference: accountReference,
      TransactionDesc: 'Machine Purchase'
    };

    console.log('📤 Sending STK Push request:', stkRequest);

    // Send STK push
    const response = await axios.post(MPESA_STK_URL, stkRequest, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    console.log('📥 STK Push response:', response.data);

    // Check if STK push was successful
    if (response.data.ResponseCode !== '0') {
      return res.status(400).json({
        success: false,
        message: response.data.ResponseDescription || 'Failed to initiate payment'
      });
    }

    // Save payment record
    const payment = await Payment.create({
      userId,
      amount,
      phoneNumber: formattedPhone,
      businessNumber: BUSINESS_NUMBER,
      checkoutRequestId: response.data.CheckoutRequestID,
      merchantRequestId: response.data.MerchantRequestID,
      status: 'pending',
      packageDetails,
      paymentMethod: 'mpesa_stk',
      metadata: {
        responseCode: response.data.ResponseCode,
        responseDescription: response.data.ResponseDescription
      }
    });

    // Create pending investment
    const investment = await Investment.create({
      userId,
      ...packageDetails,
      status: 'pending',
      paymentReference: response.data.CheckoutRequestID
    });

    // Link payment to investment
    payment.investmentId = investment._id;
    await payment.save();

    res.json({
      success: true,
      message: 'STK Push sent successfully. Please check your phone to complete payment.',
      data: {
        checkoutRequestID: response.data.CheckoutRequestID,
        merchantRequestID: response.data.MerchantRequestID,
        accountReference: accountReference
      }
    });

  } catch (error) {
    console.error('❌ STK Push error:', error.response?.data || error.message);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to initiate payment',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Payment service error'
    });
  }
};

// @desc    Handle M-Pesa callback (CRITICAL - Payment confirmation)
// @route   POST /api/mpesa/callback
const handleSTKCallback = async (req, res) => {
  try {
    const callbackData = req.body;
    console.log('📲 M-Pesa Callback Received:', JSON.stringify(callbackData, null, 2));

    const stkCallback = callbackData.Body?.stkCallback;
    
    if (!stkCallback) {
      console.error('❌ Invalid callback data - missing stkCallback');
      return res.status(200).json({ ResultCode: 1, ResultDesc: 'Invalid callback data' });
    }

    const { 
      CheckoutRequestID, 
      ResultCode, 
      ResultDesc, 
      CallbackMetadata 
    } = stkCallback;

    console.log(`📋 Processing payment: ${CheckoutRequestID}, Result: ${ResultCode}`);

    // Find payment record
    const payment = await Payment.findOne({ checkoutRequestId: CheckoutRequestID });
    
    if (!payment) {
      console.error(`❌ Payment not found for CheckoutRequestID: ${CheckoutRequestID}`);
      return res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
    }

    // Update payment with callback data
    payment.resultCode = ResultCode;
    payment.resultDesc = ResultDesc;

    // If payment was successful (ResultCode 0)
    if (ResultCode === 0) {
      // Extract M-Pesa receipt number and other details from metadata
      let mpesaReceiptNumber = '';
      let transactionDate = '';
      let phoneNumber = '';

      if (CallbackMetadata && CallbackMetadata.Item) {
        CallbackMetadata.Item.forEach(item => {
          switch (item.Name) {
            case 'MpesaReceiptNumber':
              mpesaReceiptNumber = item.Value;
              break;
            case 'TransactionDate':
              transactionDate = item.Value;
              break;
            case 'PhoneNumber':
              phoneNumber = item.Value;
              break;
          }
        });
      }

      payment.status = 'completed';
      payment.mpesaReceiptNumber = mpesaReceiptNumber;
      payment.completedAt = new Date();

      console.log(`✅ Payment successful! Receipt: ${mpesaReceiptNumber}`);

      // Find and activate the investment
      const investment = await Investment.findById(payment.investmentId);
      if (investment) {
        investment.status = 'active';
        investment.activatedAt = new Date();
        await investment.save();

        console.log(`✅ Investment activated: ${investment.brand}`);

        // Get user
        const user = await User.findById(payment.userId);
        
        // Record transaction
        await Transaction.create({
          userId: payment.userId,
          type: 'debit',
          amount: payment.amount,
          description: `Purchased ${investment.brand} Machine`,
          category: 'purchase',
          reference: mpesaReceiptNumber,
          status: 'completed'
        });

        // Pay commission to referrer if exists (10%)
        if (user.referredBy) {
          const referrer = await User.findOne({ referralCode: user.referredBy });
          if (referrer) {
            const commission = payment.amount * 0.1; // 10% commission
            
            // Update referrer wallet
            referrer.walletBalance += commission;
            referrer.totalRevenue += commission;
            await referrer.save();

            // Record commission transaction
            await Transaction.create({
              userId: referrer._id,
              type: 'credit',
              amount: commission,
              description: `Commission from ${user.name}`,
              category: 'referral_bonus',
              reference: mpesaReceiptNumber,
              status: 'completed'
            });

            console.log(`💰 Commission paid to ${referrer.name}: ${commission}`);
          }
        }

        // Create tasks for this machine
        await createTasksForMachine(user._id, investment._id, investment);

        console.log(`📋 Tasks created for machine`);
      } else {
        console.error(`❌ Investment not found for payment: ${payment._id}`);
      }
    } else {
      // Payment failed
      payment.status = 'failed';
      
      // Update investment status
      await Investment.findByIdAndUpdate(payment.investmentId, {
        status: 'cancelled'
      });

      console.log(`❌ Payment failed: ${ResultDesc}`);
    }

    await payment.save();

    // Always return success to M-Pesa
    res.json({ ResultCode: 0, ResultDesc: 'Success' });

  } catch (error) {
    console.error('❌ Callback processing error:', error);
    // Always return success to M-Pesa to prevent retries
    res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }
};

// Helper function to create tasks for a machine
const createTasksForMachine = async (userId, investmentId, investment) => {
  try {
    // Regular daily task
    await Task.create({
      userId,
      investmentId,
      taskType: 'regular',
      title: `Maintain ${investment.brand} Machine`,
      description: 'Complete daily maintenance to earn extra',
      reward: Math.round(investment.dailyReturn * 0.5), // 50% of daily return
      dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours from now
    });

    // Bonus task for higher level machines
    if (investment.level.includes('Level 3') || investment.level.includes('Level 4')) {
      await Task.create({
        userId,
        investmentId,
        taskType: 'bonus',
        title: `Optimize ${investment.brand} Performance`,
        description: 'Boost machine efficiency for bonus rewards',
        reward: Math.round(investment.dailyReturn * 0.75), // 75% of daily return
        dueDate: new Date(Date.now() + 48 * 60 * 60 * 1000) // 48 hours from now
      });
    }

    console.log(`✅ Tasks created for investment ${investmentId}`);
  } catch (error) {
    console.error('❌ Error creating tasks:', error);
  }
};

// @desc    Query transaction status
// @route   POST /api/mpesa/query
const queryTransactionStatus = async (req, res) => {
  try {
    const { checkoutRequestID } = req.body;

    if (!checkoutRequestID) {
      return res.status(400).json({ 
        success: false, 
        message: 'CheckoutRequestID is required' 
      });
    }

    const token = await getAccessToken();
    const timestamp = getTimestamp();
    const password = generatePassword(timestamp);

    const queryRequest = {
      BusinessShortCode: process.env.MPESA_SHORTCODE,
      Password: password,
      Timestamp: timestamp,
      CheckoutRequestID: checkoutRequestID
    };

    const response = await axios.post(MPESA_QUERY_URL, queryRequest, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    // Update payment status based on query result
    const payment = await Payment.findOne({ checkoutRequestId: checkoutRequestID });
    if (payment && response.data.ResultCode === 0 && payment.status === 'pending') {
      payment.status = 'completed';
      payment.resultCode = response.data.ResultCode;
      payment.resultDesc = response.data.ResultDesc;
      payment.completedAt = new Date();
      await payment.save();

      // Activate investment
      const investment = await Investment.findById(payment.investmentId);
      if (investment) {
        investment.status = 'active';
        investment.activatedAt = new Date();
        await investment.save();

        // Create tasks
        const user = await User.findById(payment.userId);
        await createTasksForMachine(user._id, investment._id, investment);
      }
    }

    res.json({
      success: true,
      data: response.data
    });

  } catch (error) {
    console.error('❌ Query error:', error.response?.data || error.message);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to query transaction' 
    });
  }
};

// @desc    Manual payment confirmation (for testing/admin)
// @route   POST /api/mpesa/confirm-manual
const confirmManualPayment = async (req, res) => {
  try {
    const { transactionId, amount, phoneNumber, userId, packageDetails } = req.body;

    // Validate
    if (!transactionId || !amount || !phoneNumber || !userId || !packageDetails) {
      return res.status(400).json({ 
        success: false, 
        message: 'Missing required fields' 
      });
    }

    // Format phone
    const formattedPhone = formatPhoneNumber(phoneNumber);

    // Create payment record
    const payment = await Payment.create({
      userId,
      amount,
      phoneNumber: formattedPhone,
      businessNumber: BUSINESS_NUMBER,
      mpesaReceiptNumber: transactionId,
      checkoutRequestId: 'MANUAL_' + Date.now(),
      status: 'completed',
      packageDetails,
      paymentMethod: 'manual',
      completedAt: new Date()
    });

    // Create and activate investment
    const investment = await Investment.create({
      userId,
      ...packageDetails,
      status: 'active',
      paymentReference: transactionId,
      activatedAt: new Date()
    });

    payment.investmentId = investment._id;
    await payment.save();

    // Record transaction
    await Transaction.create({
      userId,
      type: 'debit',
      amount,
      description: `Purchased ${investment.brand} Machine (Manual)`,
      category: 'purchase',
      reference: transactionId,
      status: 'completed'
    });

    // Create tasks
    const user = await User.findById(userId);
    await createTasksForMachine(user._id, investment._id, investment);

    res.json({
      success: true,
      message: 'Payment confirmed and machine activated',
      investment
    });

  } catch (error) {
    console.error('❌ Manual confirmation error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to confirm payment' 
    });
  }
};

// @desc    Check pending payments (cron job)
const checkPendingPayments = async () => {
  try {
    const pendingPayments = await Payment.find({ 
      status: 'pending',
      paymentMethod: 'mpesa_stk',
      createdAt: { $gt: new Date(Date.now() - 24 * 60 * 60 * 1000) } // Last 24 hours
    });

    console.log(`🔍 Checking ${pendingPayments.length} pending payments...`);

    for (const payment of pendingPayments) {
      if (payment.checkoutRequestId && !payment.checkoutRequestId.startsWith('MANUAL_')) {
        try {
          const token = await getAccessToken();
          const timestamp = getTimestamp();
          const password = generatePassword(timestamp);

          const queryRequest = {
            BusinessShortCode: process.env.MPESA_SHORTCODE,
            Password: password,
            Timestamp: timestamp,
            CheckoutRequestID: payment.checkoutRequestId
          };

          const response = await axios.post(MPESA_QUERY_URL, queryRequest, {
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json'
            }
          });

          // If payment is completed but we missed callback
          if (response.data.ResultCode === 0 && payment.status === 'pending') {
            console.log(`✅ Found completed payment via query: ${payment.checkoutRequestId}`);
            
            // Manually process the payment
            payment.status = 'completed';
            payment.resultCode = 0;
            payment.resultDesc = 'Confirmed via query';
            payment.completedAt = new Date();
            await payment.save();

            // Activate investment
            const investment = await Investment.findById(payment.investmentId);
            if (investment) {
              investment.status = 'active';
              investment.activatedAt = new Date();
              await investment.save();

              const user = await User.findById(payment.userId);
              await createTasksForMachine(user._id, investment._id, investment);
            }
          }
        } catch (error) {
          console.error(`❌ Error checking payment ${payment._id}:`, error.message);
        }
      }
    }

    console.log('✅ Pending payments check completed');
  } catch (error) {
    console.error('❌ Error in checkPendingPayments:', error);
  }
};

// @desc    Get payment number
// @route   GET /api/mpesa/payment-number
const getPaymentNumber = (req, res) => {
  res.json({
    success: true,
    businessNumber: BUSINESS_NUMBER,
    formattedNumber: '0791951229'
  });
};

module.exports = {
  initiateSTKPush,
  handleSTKCallback,
  queryTransactionStatus,
  confirmManualPayment,
  checkPendingPayments,
  getPaymentNumber
};