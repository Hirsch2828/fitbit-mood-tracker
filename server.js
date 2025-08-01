// server.js

// ─── 0) Load environment and connect to MongoDB ─────────────────────────────────
require('dotenv').config();
require('./db.js'); // your mongoose connection file

// ─── Imports ────────────────────────────────────────────────────────────────────
const express            = require('express');
const axios              = require('axios');
const { URLSearchParams } = require('url');

const Profile    = require('./models/Profile');
const Activity   = require('./models/Activity');
const Sleep      = require('./models/Sleep');
const HeartRate  = require('./models/HeartRate');
const Mood       = require('./models/Mood');

const fitbitGet  = require('./fitbit'); // helper that auto-refreshes tokens

// ─── App Setup ─────────────────────────────────────────────────────────────────
const app   = express();
app.use(express.json());

const PORT  = process.env.PORT || 3000;
const today = new Date().toISOString().slice(0, 10);

// ─── Start Server ───────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🚀 Listening on http://localhost:${PORT}`);
});

// ─── 1) Serve your front-end at “/” ──────────────────────────────────────────────
app.get('/', (req, res) => {
  res.sendFile(__dirname + '/index.html');
});

// ─── 2) Explicit OAuth trigger ─────────────────────────────────────────────────
app.get('/auth', (req, res) => {
  const authUrl =
    'https://www.fitbit.com/oauth2/authorize?' +
    'response_type=code' +
    `&client_id=${process.env.CLIENT_ID}` +
    `&redirect_uri=${encodeURIComponent(process.env.REDIRECT_URI)}` +
    '&scope=activity%20heartrate%20sleep%20profile' +
    '&expires_in=604800';
  res.redirect(authUrl);
});

// ─── 3) OAuth callback: exchange code for access + refresh tokens ────────────────
app.get('/callback', async (req, res) => {
  const code = req.query.code;
  try {
    const basic = Buffer
      .from(`${process.env.CLIENT_ID}:${process.env.CLIENT_SECRET}`)
      .toString('base64');

    const params = new URLSearchParams({
      code,
      grant_type:   'authorization_code',
      redirect_uri: process.env.REDIRECT_URI
    });

    const tokenRes = await axios.post(
      'https://api.fitbit.com/oauth2/token',
      params.toString(),
      {
        headers: {
          Authorization: `Basic ${basic}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    );

    const { access_token, refresh_token } = tokenRes.data;

    res.send(`
      <h1>Tokens Acquired ✅</h1>
      <p><strong>ACCESS_TOKEN</strong>:<br>
         <code>${access_token}</code></p>
      <p><strong>REFRESH_TOKEN</strong>:<br>
         <code>${refresh_token}</code></p>
      <p>Copy these into your <code>.env</code>, restart your server, and off you go!</p>
      <pre>
ACCESS_TOKEN=${access_token}
REFRESH_TOKEN=${refresh_token}
      </pre>
    `);
  } catch (e) {
    console.error('OAuth callback error:', e.response?.data || e.message);
    res.status(500).send('<h1>OAuth failed—check your console</h1>');
  }
});

// ─── 4) Fetch & save user profile ────────────────────────────────────────────────
app.get('/profile', async (req, res) => {
  try {
    const data = await fitbitGet('/1/user/-/profile.json');
    await Profile.findOneAndUpdate(
      { userId: data.user.encodedId },
      {
        userId:   data.user.encodedId,
        fullName: data.user.fullName,
        age:      data.user.age,
        gender:   data.user.gender,
        height:   data.user.height,
        weight:   data.user.weight
      },
      { upsert: true, new: true }
    );
    res.json(data);
  } catch (e) {
    console.error(e.response?.data || e.message);
    res.status(500).send('❌ Failed to fetch/save profile');
  }
});

// ─── 5) Fetch & save today’s activities ─────────────────────────────────────────
app.get('/activities', async (req, res) => {
  try {
    const profile = await Profile.findOne();
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found. Call /profile first.' });
    }

    const raw     = await fitbitGet(`/1/user/-/activities/date/${today}.json`);
    const summary = raw.summary || {};

    const saved = await Activity.findOneAndUpdate(
      { userId: profile.userId, date: today },
      {
        userId:  profile.userId,
        date:    today,
        steps:   summary.steps      || 0,
        calories: summary.caloriesOut || 0
      },
      { upsert: true, new: true }
    );

    res.json(saved);
  } catch (e) {
    console.error(e.response?.data || e.message);
    res.status(500).send('❌ Failed to fetch/save activities');
  }
});

// ─── 6) Fetch & save today’s sleep ──────────────────────────────────────────────
app.get('/sleep', async (req, res) => {
  try {
    const profile = await Profile.findOne();
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found. Call /profile first.' });
    }

    const raw     = await fitbitGet(`/1.2/user/-/sleep/date/${today}.json`);
    const summary = raw.summary || {};

    const saved = await Sleep.findOneAndUpdate(
      { userId: profile.userId, date: today },
      {
        userId:             profile.userId,
        date:               today,
        totalMinutesAsleep: summary.totalMinutesAsleep || 0,
        efficiency:         summary.efficiency       || 0
      },
      { upsert: true, new: true }
    );

    res.json(saved);
  } catch (e) {
    console.error('❌ Error in /sleep:', e.response?.data || e.message);
    res.status(500).json({ error: 'Failed to fetch/save sleep', details: e.response?.data || e.message });
  }
});

// ─── 7) Fetch & save heart-rate zones ───────────────────────────────────────────
app.get('/heartrate', async (req, res) => {
  try {
    const profile = await Profile.findOne();
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found. Call /profile first.' });
    }

    const raw   = await fitbitGet(`/1/user/-/activities/heart/date/${today}/1d.json`);
    const zones = raw['activities-heart'][0]?.value?.heartRateZones || [];

    const saved = await HeartRate.findOneAndUpdate(
      { userId: profile.userId, date: today },
      { userId: profile.userId, date: today, zones },
      { upsert: true, new: true }
    );

    res.json(saved);
  } catch (e) {
    console.error(e.response?.data || e.message);
    res.status(500).send('❌ Failed to fetch/save heart rate');
  }
});

// ─── 8) Save mood + today’s Fitbit data ────────────────────────────────────────
app.post('/mood', async (req, res) => {
  try {
    const profileData = await Profile.findOne();
    if (!profileData) {
      return res.status(404).send('Profile not found. Please call /profile first.');
    }

    const activityData = await fitbitGet(`/1/user/-/activities/date/${today}.json`);

    const newMood = new Mood({
      userId: profileData.userId,
      date:   today,
      rating: req.body.rating,
      notes:  req.body.notes,
      fitbitData: {
        steps:    activityData.summary?.steps || 0,
        calories: activityData.summary?.caloriesOut || 0,
        distance: activityData.summary?.distances?.find(d => d.activity === 'total')?.distance || 0
      }
    });

    await newMood.save();
    res.status(201).json(newMood);
  } catch (e) {
    console.error('❌ Failed to save mood:', e.message);
    res.status(500).send('❌ Failed to save mood');
  }
});

// ─── 9) Combined endpoint to fetch all at once ─────────────────────────────────
app.get('/all', async (req, res) => {
  try {
    const base = `http://localhost:${PORT}`;
    const [p, a, s, h] = await Promise.all([
      axios.get(`${base}/profile`),
      axios.get(`${base}/activities`),
      axios.get(`${base}/sleep`),
      axios.get(`${base}/heartrate`)
    ]);

    res.json({
      profile:    p.data,
      activities: a.data,
      sleep:      s.data,
      heartrate:  h.data
    });
  } catch (e) {
    console.error(e.response?.data || e.message);
    res.status(500).send('❌ Something went wrong in /all');
  }
});

// ─── 10–13) DB listing endpoints ─────────────────────────────────────────────────
app.get('/db/profiles',   async (req, res) => res.json(await Profile.find().sort({ updatedAt: -1 })));
app.get('/db/activities', async (req, res) => res.json(await Activity.find().sort({ date: -1 })));
app.get('/db/sleep',      async (req, res) => res.json(await Sleep.find().sort({ date: -1 })));
app.get('/db/heartrate',  async (req, res) => res.json(await HeartRate.find().sort({ date: -1 })));
app.get('/db/moods',      async (req, res) => res.json(await Mood.find().sort({ date: -1 })));
