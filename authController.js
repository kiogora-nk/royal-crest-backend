// controllers/authController.js
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const jwt = require('jsonwebtoken');

// Generate JWT Token
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE
  });
};

// @desc    Register user
// @route   POST /api/auth/register
const registerUser = async (req, res) => {
  try {
    const { name, email, phone, password, referralCode } = req.body;

    // Validate input
    if (!name || !email || !phone || !password) {
      return res.status(400).json({ 
        success: false, 
        message: 'Please provide all required fields' 
      });
    }

    // Check if user exists
    const userExists = await User.findOne({ 
      $or: [{ email }, { phone: phone.replace(/\D/g, '') }] 
    });
    
    if (userExists) {
      return res.status(400).json({ 
        success: false, 
        message: 'User already exists with this email or phone' 
      });
    }

    // Clean phone number
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10 || cleanPhone.length > 12) {
      return res.status(400).json({ 
        success: false, 
        message: 'Phone number must be 10-12 digits' 
      });
    }

    // Create user
    const user = await User.create({
      name,
      email,
      phone: cleanPhone,
      password,
      referredBy: referralCode || null
    });

    // Generate token
    const token = generateToken(user._id);

    // If referred, create notification but no instant bonus (10% on purchases only)
    if (referralCode) {
      // We'll just log it for now
      console.log(`User ${user.name} was referred by ${referralCode}`);
    }

    res.status(201).json({
      success: true,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        referralCode: user.referralCode,
        level: user.level,
        walletBalance: user.walletBalance,
        totalRevenue: user.totalRevenue
      }
    });

  } catch (error) {
    console.error('Registration Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error during registration' 
    });
  }
};

// @desc    Login user
// @route   POST /api/auth/login
const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({ 
        success: false, 
        message: 'Please provide email and password' 
      });
    }

    // Find user with password field
    const user = await User.findOne({ email }).select('+password');
    
    if (!user) {
      return res.status(401).json({ 
        success: false, 
        message: 'Invalid credentials' 
      });
    }

    // Check password
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ 
        success: false, 
        message: 'Invalid credentials' 
      });
    }

    // Check if user is active
    if (!user.isActive) {
      return res.status(403).json({ 
        success: false, 
        message: 'Account is deactivated. Contact support.' 
      });
    }

    // Generate token
    const token = generateToken(user._id);

    res.json({
      success: true,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        referralCode: user.referralCode,
        level: user.level,
        walletBalance: user.walletBalance,
        totalRevenue: user.totalRevenue
      }
    });

  } catch (error) {
    console.error('Login Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error during login' 
    });
  }
};

// @desc    Get current user profile
// @route   GET /api/auth/profile
const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .select('-password');
    
    // Get user stats
    const Transaction = require('../models/Transaction');
    const Investment = require('../models/Investment');
    
    const [totalInvested, activeInvestments] = await Promise.all([
      Investment.aggregate([
        { $match: { userId: user._id, status: 'active' } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
      Investment.countDocuments({ userId: user._id, status: 'active' })
    ]);

    res.json({
      success: true,
      user: {
        ...user.toObject(),
        totalInvested: totalInvested[0]?.total || 0,
        activeInvestments
      }
    });

  } catch (error) {
    console.error('Profile Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

// @desc    Update user profile
// @route   PUT /api/auth/profile
const updateProfile = async (req, res) => {
  try {
    const { name, phone } = req.body;
    
    const updateData = {};
    if (name) updateData.name = name;
    if (phone) {
      const cleanPhone = phone.replace(/\D/g, '');
      if (cleanPhone.length < 10 || cleanPhone.length > 12) {
        return res.status(400).json({ 
          success: false, 
          message: 'Phone number must be 10-12 digits' 
        });
      }
      updateData.phone = cleanPhone;
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      updateData,
      { new: true, runValidators: true }
    ).select('-password');

    res.json({
      success: true,
      message: 'Profile updated successfully',
      user
    });

  } catch (error) {
    console.error('Update Profile Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

// @desc    Change password
// @route   PUT /api/auth/change-password
const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    // Get user with password
    const user = await User.findById(req.user._id).select('+password');

    // Check current password
    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(401).json({ 
        success: false, 
        message: 'Current password is incorrect' 
      });
    }

    // Update password
    user.password = newPassword;
    await user.save();

    res.json({
      success: true,
      message: 'Password changed successfully'
    });

  } catch (error) {
    console.error('Change Password Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

// @desc    Claim daily reward (20 KES)
// @route   POST /api/auth/claim-daily
const claimDailyReward = async (req, res) => {
  try {
    const user = req.user;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Check if already claimed today
    if (user.lastDailyClaim) {
      const lastClaim = new Date(user.lastDailyClaim);
      lastClaim.setHours(0, 0, 0, 0);
      
      if (lastClaim.getTime() === today.getTime()) {
        return res.status(400).json({ 
          success: false, 
          message: 'Daily reward already claimed today' 
        });
      }

      // Check streak
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      
      if (lastClaim.getTime() === yesterday.getTime()) {
        user.dailyStreak += 1;
      } else {
        user.dailyStreak = 1;
      }
    } else {
      user.dailyStreak = 1;
    }

    // Calculate reward (20 KES base)
    let reward = 20;
    
    // Bonus for active investments
    const Investment = require('../models/Investment');
    const activeInvestments = await Investment.countDocuments({ 
      userId: user._id, 
      status: 'active' 
    });
    reward += activeInvestments * 5;

    // Level bonus
    reward += user.level * 10;

    // Streak bonus
    reward += user.dailyStreak * 2;

    // Update user
    user.walletBalance += reward;
    user.totalRevenue += reward;
    user.lastDailyClaim = new Date();
    await user.save();

    // Record transaction
    await Transaction.create({
      userId: user._id,
      type: 'credit',
      amount: reward,
      description: 'Daily Reward',
      category: 'daily_return',
      status: 'completed'
    });

    res.json({
      success: true,
      message: 'Daily reward claimed',
      reward,
      newBalance: user.walletBalance,
      streak: user.dailyStreak
    });

  } catch (error) {
    console.error('Claim Daily Reward Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

module.exports = {
  registerUser,
  loginUser,
  getProfile,
  updateProfile,
  changePassword,
  claimDailyReward
};