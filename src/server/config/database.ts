import dotenv from "dotenv";
import { Sequelize } from "sequelize";

// Load environment variables from .env file
dotenv.config();

const isDevelopment = process.env.NODE_ENV === "development";
const isProduction = process.env.NODE_ENV === "production";

// Database configuration - require env vars in production
const DB_NAME =
  process.env.DB_NAME || (isProduction ? undefined : "pencarrie_db");
const DB_USER = process.env.DB_USER || (isProduction ? undefined : "root");
const DB_PASSWORD = process.env.DB_PASSWORD || (isProduction ? undefined : "");
const DB_HOST = process.env.DB_HOST || (isProduction ? undefined : "localhost");
const DB_PORT = parseInt(process.env.DB_PORT || "3306", 10);

// Validate required environment variables
if (isProduction) {
  if (!DB_NAME || !DB_USER || DB_PASSWORD === undefined || !DB_HOST) {
    throw new Error(
      "Database configuration is incomplete. Please set DB_NAME, DB_USER, DB_PASSWORD, and DB_HOST environment variables."
    );
  }
}

// Ensure all required values are defined (TypeScript type narrowing)
if (!DB_NAME || !DB_USER || DB_PASSWORD === undefined || !DB_HOST) {
  throw new Error(
    "Database configuration is incomplete. Please set DB_NAME, DB_USER, DB_PASSWORD, and DB_HOST environment variables."
  );
}

// Type-safe database configuration values
const databaseName: string = DB_NAME;
const databaseUser: string = DB_USER;
const databasePassword: string = DB_PASSWORD;
const databaseHost: string = DB_HOST;

// Debug logging in development
if (isDevelopment) {
  console.log("Database configuration:", {
    host: DB_HOST,
    port: DB_PORT,
    database: DB_NAME,
    user: DB_USER,
    password: DB_PASSWORD ? "***" : "(empty)",
  });
}

/**
 * Sequelize instance configured for MySQL
 */
const sequelize = new Sequelize(databaseName, databaseUser, databasePassword, {
  host: databaseHost,
  port: DB_PORT,
  dialect: "mysql",
  logging: isDevelopment ? console.log : false,
  pool: {
    max: 5,
    min: 0,
    acquire: 30000,
    idle: 10000,
  },
});

export default sequelize;
