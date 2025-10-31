import express from "express";
import {
  getAllHabits,
  createHabit,
  updateHabit,
  deleteHabit,
  toggleHabitCompletion,
  getHabitStats,
} from "../controllers/habitController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/habits", protect, getAllHabits);
router.post("/habits", protect, createHabit);
router.put("/habits/:id", protect, updateHabit);
router.delete("/habits/:id", protect, deleteHabit);
router.post("/habits/:id/toggle", protect, toggleHabitCompletion);
router.get("/habits/stats", protect, getHabitStats);

export default router;