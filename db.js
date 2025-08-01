// db.js
const mongoose = require('mongoose');
require('dotenv').config();

console.log('🔗 Connecting to MongoDB…');

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log('✅ Connected to MongoDB');
  })
  .catch(err => {
    console.error('❌ MongoDB connection error:', err);
    process.exit(1);
  });

// Export mongoose in case you need it elsewhere
module.exports = mongoose;
