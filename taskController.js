// controllers/taskController.js
const Task = require('../models/Task');
const Investment = require('../models/Investment');
const User = require('../models/User');
const Transaction = require('../models/Transaction');

// @desc    Get user's pending tasks
// @route   GET /api/tasks
const getUserTasks = async (req, res) => {
  try {
    const tasks = await Task.find({ 
      userId: req.user._id,
      status: 'pending'
    }).populate('investmentId').sort({ createdAt: -1 });
    
    res.json({
      success: true,
      count: tasks.length,
      tasks
    });
  } catch (error) {
    console.error('Get Tasks Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

// @desc    Get all tasks (including completed)
// @route   GET /api/tasks/all
const getAllTasks = async (req, res) => {
  try {
    const tasks = await Task.find({ userId: req.user._id })
      .populate('investmentId')
      .sort({ createdAt: -1 })
      .limit(50);
    
    res.json({
      success: true,
      count: tasks.length,
      tasks
    });
  } catch (error) {
    console.error('Get All Tasks Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

// @desc    Complete a task
// @route   POST /api/tasks/:id/complete
const completeTask = async (req, res) => {
  try {
    const task = await Task.findOne({ 
      _id: req.params.id, 
      userId: req.user._id 
    });

    if (!task) {
      return res.status(404).json({ 
        success: false, 
        message: 'Task not found' 
      });
    }

    if (task.status !== 'pending') {
      return res.status(400).json({ 
        success: false, 
        message: 'Task already completed' 
      });
    }

    // Check if task is expired
    if (new Date() > task.dueDate) {
      task.status = 'expired';
      await task.save();
      return res.status(400).json({ 
        success: false, 
        message: 'Task has expired' 
      });
    }

    // Award reward
    req.user.walletBalance += task.reward;
    req.user.totalRevenue += task.reward;
    await req.user.save();

    // Update task
    task.status = 'completed';
    task.completedAt = new Date();
    await task.save();

    // Record transaction
    await Transaction.create({
      userId: req.user._id,
      type: 'credit',
      amount: task.reward,
      description: `Task completed: ${task.title}`,
      category: 'task_reward',
      metadata: {
        taskId: task._id,
        investmentId: task.investmentId
      }
    });

    // Get updated task count
    const pendingTasks = await Task.countDocuments({ 
      userId: req.user._id, 
      status: 'pending' 
    });

    res.json({
      success: true,
      message: 'Task completed successfully',
      reward: task.reward,
      newBalance: req.user.walletBalance,
      pendingTasks
    });

  } catch (error) {
    console.error('Complete Task Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

// @desc    Generate tasks for a specific investment
// @route   POST /api/tasks/generate/:investmentId
const generateTasks = async (req, res) => {
  try {
    const investment = await Investment.findOne({
      _id: req.params.investmentId,
      userId: req.user._id,
      status: 'active'
    });

    if (!investment) {
      return res.status(404).json({ 
        success: false, 
        message: 'Active investment not found' 
      });
    }

    // Check if tasks already exist
    const existingTasks = await Task.countDocuments({
      investmentId: investment._id,
      status: 'pending'
    });

    if (existingTasks > 0) {
      return res.json({
        success: true,
        message: 'Tasks already exist',
        count: existingTasks
      });
    }

    // Regular task
    const regularTask = await Task.create({
      userId: req.user._id,
      investmentId: investment._id,
      taskType: 'regular',
      title: `Maintain ${investment.brand} Machine`,
      description: 'Complete daily maintenance to earn extra',
      reward: Math.round(investment.dailyReturn * 0.5),
      dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000)
    });

    let bonusTask = null;
    
    // Bonus task for higher level
    if (investment.level.includes('Level 3') || investment.level.includes('Level 4')) {
      bonusTask = await Task.create({
        userId: req.user._id,
        investmentId: investment._id,
        taskType: 'bonus',
        title: `Optimize ${investment.brand} Performance`,
        description: 'Boost machine efficiency for bonus rewards',
        reward: Math.round(investment.dailyReturn * 0.75),
        dueDate: new Date(Date.now() + 48 * 60 * 60 * 1000)
      });
    }

    res.json({
      success: true,
      message: 'Tasks generated successfully',
      tasks: {
        regular: regularTask,
        bonus: bonusTask
      }
    });

  } catch (error) {
    console.error('Generate Tasks Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

// @desc    Get task statistics
// @route   GET /api/tasks/stats
const getTaskStats = async (req, res) => {
  try {
    const [pending, completed, expired] = await Promise.all([
      Task.countDocuments({ userId: req.user._id, status: 'pending' }),
      Task.countDocuments({ userId: req.user._id, status: 'completed' }),
      Task.countDocuments({ userId: req.user._id, status: 'expired' })
    ]);

    // Get total rewards earned from tasks
    const totalRewards = await Transaction.aggregate([
      { 
        $match: { 
          userId: req.user._id, 
          category: 'task_reward' 
        } 
      },
      { 
        $group: { 
          _id: null, 
          total: { $sum: '$amount' } 
        } 
      }
    ]);

    res.json({
      success: true,
      stats: {
        pending,
        completed,
        expired,
        total: pending + completed + expired,
        totalRewards: totalRewards[0]?.total || 0
      }
    });

  } catch (error) {
    console.error('Get Task Stats Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
};

module.exports = {
  getUserTasks,
  getAllTasks,
  completeTask,
  generateTasks,
  getTaskStats
};