import type { NextApiRequest, NextApiResponse } from "next";
import User from "../../../server/models/User";

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_EMAIL_LENGTH = 255;
const MAX_NAME_LENGTH = 255;

interface SignupRequestBody {
  email?: string;
  password?: string;
  name?: string;
}

interface SignupResponse {
  success: boolean;
  message?: string;
  error?: string;
}

/**
 * User registration API endpoint
 * POST /api/auth/signup
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<SignupResponse>
) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed",
    });
  }

  try {
    const { email, password, name } = req.body as SignupRequestBody;

    // Validate required fields
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: "Email and password are required",
      });
    }

    // Validate input lengths
    if (email.length > MAX_EMAIL_LENGTH) {
      return res.status(400).json({
        success: false,
        error: `Email must be less than ${MAX_EMAIL_LENGTH} characters`,
      });
    }

    if (name && name.length > MAX_NAME_LENGTH) {
      return res.status(400).json({
        success: false,
        error: `Name must be less than ${MAX_NAME_LENGTH} characters`,
      });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        error: "Invalid email format",
      });
    }

    // Validate password length
    if (password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      });
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        error: `Password must be less than ${MAX_PASSWORD_LENGTH} characters`,
      });
    }

    // Check if user already exists
    const existingUser = await User.findOne({
      where: { email: email.toLowerCase().trim() },
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        error: "User with this email already exists",
      });
    }

    // Create new user (password will be hashed by the model hook)
    await User.create({
      email: email.toLowerCase().trim(),
      password,
      name: name?.trim() || null,
    });

    return res.status(201).json({
      success: true,
      message: "User created successfully",
    });
  } catch (error) {
    console.error("Signup error:", error);
    // Don't expose internal error details in production
    const isDevelopment = process.env.NODE_ENV === "development";
    return res.status(500).json({
      success: false,
      error: isDevelopment && error instanceof Error
        ? error.message
        : "Internal server error",
    });
  }
}

