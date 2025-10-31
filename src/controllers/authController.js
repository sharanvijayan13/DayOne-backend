import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import path from "path";
import fs from "fs";
import { supabase } from "../config/supabaseClient.js";

export const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: "30d",
  });
};

// Create uploads directory if it doesn't exist
const uploadsDir = path.join(process.cwd(), 'uploads', 'avatars');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Multer configuration for avatar uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const extension = path.extname(file.originalname);
    cb(null, `avatar-${req.user.id}-${uniqueSuffix}${extension}`);
  }
});

const fileFilter = (req, file, cb) => {
  // Check if file is an image
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new Error('Only image files are allowed'), false);
  }
};

export const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  }
});

// Multer error handling middleware
export const handleMulterError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'File size too large. Maximum size is 5MB.' });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({ message: 'Unexpected file field.' });
    }
    return res.status(400).json({ message: `Upload error: ${err.message}` });
  }
  
  if (err.message === 'Only image files are allowed') {
    return res.status(400).json({ message: 'Only image files are allowed.' });
  }
  
  next(err);
};

export const signup = async (req, res) => {
  const { name, email, password } = req.body;

  try {
    const { data: existingUser } = await supabase
      .from("users")
      .select("email")
      .eq("email", email)
      .single();

    if (existingUser) {
      return res
        .status(400)
        .json({ message: "User with this email already exists" });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const { data, error } = await supabase
      .from("users")
      .insert([{ name, email, password_hash: hashedPassword }])
      .select()
      .single();

    if (error) throw error;

    if (data) {
      res.status(201).json({
        id: data.id,
        name: data.name,
        email: data.email,
        token: generateToken(data.id),
      });
    } else {
      res.status(400).json({ message: "Invalid user data" });
    }
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

export const login = async (req, res) => {
  const { email, password } = req.body;

  try {
    const { data: user, error } = await supabase
      .from("users")
      .select("*")
      .eq("email", email)
      .single();

    if (error || !user) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);

    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      token: generateToken(user.id),
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// Test 

export const getProfile = async (req, res) => {
  try {
    const { data: user, error } = await supabase
      .from("users")
      .select("id, name, email, avatar_url")
      .eq("id", req.user.id)
      .single();

    if (error || !user) {
      return res.status(404).json({ message: "User not found" });
    }

    res.json(user);
  } catch (error) {
    console.error("Get profile error:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const { name } = req.body;
    
    // Validate input
    if (!name || name.trim().length === 0) {
      return res.status(400).json({ message: "Name is required" });
    }

    if (name.trim().length > 100) {
      return res.status(400).json({ message: "Name must be less than 100 characters" });
    }

    const { data: user, error } = await supabase
      .from("users")
      .update({ name: name.trim() })
      .eq("id", req.user.id)
      .select("id, name, email")
      .single();

    if (error) {
      throw error;
    }

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    res.json(user);
  } catch (error) {
    console.error("Update profile error:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

export const googleAuthSuccess = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Authentication failed" });
    }

    const token = generateToken(req.user.id);

    res.json({
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      token: token,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

export const googleAuthFailure = (_req, res) => {
  res.redirect(`/api/auth/failure`);
};

export const uploadAvatar = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    // Get current user to check for existing avatar
    const { data: currentUser, error: getUserError } = await supabase
      .from("users")
      .select("avatar_url")
      .eq("id", req.user.id)
      .single();

    if (getUserError) {
      throw getUserError;
    }

    // Delete old avatar file if it exists
    if (currentUser.avatar_url) {
      const oldFilePath = path.join(process.cwd(), currentUser.avatar_url.replace('/uploads/', 'uploads/'));
      if (fs.existsSync(oldFilePath)) {
        fs.unlinkSync(oldFilePath);
      }
    }

    // Create the URL path for the uploaded file
    const avatarUrl = `/uploads/avatars/${req.file.filename}`;

    // Update user's avatar_url in database
    const { data: user, error } = await supabase
      .from("users")
      .update({ avatar_url: avatarUrl })
      .eq("id", req.user.id)
      .select("id, name, email, avatar_url")
      .single();

    if (error) {
      // If database update fails, delete the uploaded file
      fs.unlinkSync(req.file.path);
      throw error;
    }

    res.json({
      message: "Avatar uploaded successfully",
      avatar_url: avatarUrl,
      user: user
    });
  } catch (error) {
    console.error("Upload avatar error:", error);
    
    // Clean up uploaded file if there was an error
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

export const deleteAvatar = async (req, res) => {
  try {
    // Get current user to check for existing avatar
    const { data: currentUser, error: getUserError } = await supabase
      .from("users")
      .select("avatar_url")
      .eq("id", req.user.id)
      .single();

    if (getUserError) {
      throw getUserError;
    }

    if (!currentUser.avatar_url) {
      return res.status(400).json({ message: "No avatar to delete" });
    }

    // Delete the file from filesystem
    const filePath = path.join(process.cwd(), currentUser.avatar_url.replace('/uploads/', 'uploads/'));
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    // Update user's avatar_url to null in database
    const { data: user, error } = await supabase
      .from("users")
      .update({ avatar_url: null })
      .eq("id", req.user.id)
      .select("id, name, email, avatar_url")
      .single();

    if (error) {
      throw error;
    }

    res.json({
      message: "Avatar deleted successfully",
      user: user
    });
  } catch (error) {
    console.error("Delete avatar error:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};
