import sequelize from '../config/database';
import User from './User';

// Initialize all models
const models = {
  User,
  sequelize,
};

export default models;

