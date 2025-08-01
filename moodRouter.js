// moodRouter.js
const express = require('express');
const router = express.Router();
const Mood = require('./Mood');
const Profile = require('./Profile');
const fitbitGet = require('./fitbit');

const today = new Date().toISOString().slice(0, 10);

// --- POST: Save new mood with Fitbit data ---
router.post('/mood', async (req, res) => {
  try {
    const profileData = await Profile.findOne();
    if (!profileData) {
      return res.status(404).send("Profile not found. Please fetch data first.");
    }

    const activityData = await fitbitGet(`/1/user/-/activities/date/${today}.json`);

    const newMood = new Mood({
      userId: profileData.userId,
      date: today,
      rating: req.body.rating,
      notes: req.body.notes,
      fitbitData: {
        steps: activityData.summary?.steps || 0,
        calories: activityData.summary?.caloriesOut || 0,
        distance: activityData.summary?.distances?.find(d => d.activity === 'total')?.distance || 0
      }
    });

    await newMood.save();
    res.status(201).json(newMood);
  } catch (e) {
    console.error("❌ Failed to save mood.", e.message);
    res.status(500).send('❌ Failed to save mood');
  }
});

// --- GET: Fetch moods ---
router.get('/moods', async (req, res) => {
  try {
    const moods = await Mood.find().sort({ date: 1 });
    res.json(moods);
  } catch (e) {
    console.error("❌ Failed to fetch moods", e.message);
    res.status(500).send('❌ Failed to fetch moods');
  }
});

module.exports = router;
