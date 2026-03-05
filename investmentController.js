// controllers/investmentController.js
const Investment = require('../models/Investment');
const User = require('../models/User');
const Transaction = require('../models/Transaction');

// @desc    Get user's investments
// @route   GET /api/investments
const getUserInvestments = async (req, res) => {
  try {
    const investments = await Investment.find({ userId: req.user._id })
      .sort({ createdAt: -1 });
    
    res.json({
      success: true,
      count: investments.length,
      investments
    });
  } catch (error) {
    console.error('Get Investments Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

// @desc    Get active investments
// @route   GET /api/investments/active
const getActiveInvestments = async (req, res) => {
  try {
    const investments = await Investment.find({ 
      userId: req.user._id, 
      status: 'active' 
    }).sort({ createdAt: -1 });
    
    res.json({
      success: true,
      count: investments.length,
      investments
    });
  } catch (error) {
    console.error('Get Active Investments Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

// @desc    Get single investment
// @route   GET /api/investments/:id
const getInvestment = async (req, res) => {
  try {
    const investment = await Investment.findOne({ 
      _id: req.params.id, 
      userId: req.user._id 
    });
    
    if (!investment) {
      return res.status(404).json({ 
        success: false, 
        message: 'Investment not found' 
      });
    }
    
    res.json({ success: true, investment });
  } catch (error) {
    console.error('Get Investment Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

// @desc    Process daily returns (called by cron)
// @route   POST /api/investments/process-returns
const processDailyReturns = async (req, res) => {
  try {
    // Verify cron secret
    const secret = req.headers['x-cron-secret'];
    if (secret !== process.env.CRON_SECRET) {
      return res.status(401).json({ 
        success: false, 
        message: 'Unauthorized' 
      });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Find active investments that haven't received returns today
    const activeInvestments = await Investment.find({ 
      status: 'active',
      $or: [
        { lastReturnDate: { $lt: today } },
        { lastReturnDate: null }
      ]
    });

    console.log(`📊 Processing returns for ${activeInvestments.length} investments`);

    const results = [];

    for (const investment of activeInvestments) {
      try {
        // Get user
        const user = await User.findById(investment.userId);
        if (!user) continue;

        // Add daily return to user wallet
        user.walletBalance += investment.dailyReturn;
        user.totalRevenue += investment.dailyReturn;
        await user.save();

        // Record transaction
        await Transaction.create({
          userId: user._id,
          type: 'credit',
          amount: investment.dailyReturn,
          description: `Daily Return - ${investment.brand}`,
          category: 'daily_return'
        });

        // Update investment
        investment.daysCompleted += 1;
        investment.lastReturnDate = new Date();

        // Check if investment cycle completed
        if (investment.daysCompleted >= investment.days) {
          investment.status = 'completed';
          investment.completedAt = new Date();

          // Add completion bonus (20%)
          const completionBonus = investment.amount * 0.2;
          user.walletBalance += completionBonus;
          await user.save();

          await Transaction.create({
            userId: user._id,
            type: 'credit',
            amount: completionBonus,
            description: `${investment.brand} Cycle Complete Bonus`,
            category: 'completion_bonus'
          });

          console.log(`🎉 Investment completed: ${investment.brand} for user ${user.name}`);
        }

        await investment.save();

        results.push({
          investmentId: investment._id,
          status: 'success',
          dailyReturn: investment.dailyReturn,
          daysCompleted: investment.daysCompleted
        });

      } catch (error) {
        console.error(`Error processing investment ${investment._id}:`, error);
        results.push({
          investmentId: investment._id,
          status: 'failed',
          error: error.message
        });
      }
    }

    res.json({ 
      success: true, 
      message: `Processed ${activeInvestments.length} returns`,
      results
    });

  } catch (error) {
    console.error('Process Daily Returns Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

// @desc    Get investment statistics
// @route   GET /api/investments/stats
const getInvestmentStats = async (req, res) => {
  try {
    const [totalInvested, activeCount, completedCount, pendingCount] = await Promise.all([
      Investment.aggregate([
        { $match: { userId: req.user._id } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
      Investment.countDocuments({ userId: req.user._id, status: 'active' }),
      Investment.countDocuments({ userId: req.user._id, status: 'completed' }),
      Investment.countDocuments({ userId: req.user._id, status: 'pending' })
    ]);

    res.json({
      success: true,
      stats: {
        totalInvested: totalInvested[0]?.total || 0,
        activeCount,
        completedCount,
        pendingCount,
        totalCount: activeCount + completedCount + pendingCount
      }
    });
  } catch (error) {
    console.error('Get Investment Stats Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

module.exports = {
  getUserInvestments,
  getActiveInvestments,
  getInvestment,
  processDailyReturns,
  getInvestmentStats
};