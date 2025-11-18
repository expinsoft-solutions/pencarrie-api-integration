import dotenv from 'dotenv';

// Load environment variables from .env file
dotenv.config();

import sequelize from '../config/database';
import User from '../models/User';

async function syncDatabase() {
  try {
    console.log('🔄 Connecting to database...');
    await sequelize.authenticate();
    console.log('✅ Database connection established.');
    
    console.log('🔄 Syncing database models...');
    // Sync User model to create users table
    await sequelize.sync({ alter: true, force: false });
    console.log('✅ Database models synced successfully.');
    
    // Verify users table exists
    const [userResults] = await sequelize.query("SHOW TABLES LIKE 'users'");
    
    if (Array.isArray(userResults) && userResults.length > 0) {
      console.log('✅ users table created successfully.');
    } else {
      console.log('⚠️  Warning: users table may not exist. Trying to create it...');
      await User.sync({ alter: true });
      console.log('✅ users table created.');
    }

    console.log('✅ Database setup complete!');
    console.log('\n📝 Next steps:');
    console.log('   1. Make sure your .env file has the correct database credentials');
    console.log('   2. Set NEXTAUTH_SECRET in your .env file');
    console.log('   3. Visit /auth/signup to create an account');
    console.log('   4. Visit /auth/login to sign in');
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Error syncing database:', error);
    process.exit(1);
  }
}

syncDatabase();

