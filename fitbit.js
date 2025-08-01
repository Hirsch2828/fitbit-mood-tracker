// fitbit.js
const axios = require('axios');
require('dotenv').config();

async function fitbitGet(endpoint) {
  try {
    const resp = await axios.get(
      `https://api.fitbit.com${endpoint}`,
      { headers: { Authorization: `Bearer ${process.env.ACCESS_TOKEN}` } }
    );
    return resp.data;
  } catch (err) {
    console.error("❌ Fitbit API error:", err.response?.data || err.message);
    throw err;
  }
}

module.exports = fitbitGet;
