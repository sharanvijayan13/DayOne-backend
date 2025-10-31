import { supabase } from "../config/supabaseClient.js";

export const getAllHabits = async (req, res) => {
  const user_id = req.user.id;
  
  try {
    const { data: habits, error } = await supabase
      .from("habits")
      .select(`
        id,
        name,
        description,
        color,
        icon,
        created_at,
        updated_at,
        is_active,
        habit_completions (
          id,
          completed_at,
          date
        )
      `)
      .eq("user_id", user_id)
      .order("created_at", { ascending: false });

    if (error) throw error;

    // Calculate streaks for each habit
    const habitsWithStreaks = habits.map(habit => {
      const completions = habit.habit_completions || [];
      const streak = calculateStreak(completions);
      const bestStreak = calculateBestStreak(completions);
      
      return {
        ...habit,
        current_streak: streak,
        best_streak: bestStreak,
        total_completions: completions.length,
        completions: completions
      };
    });

    res.json(habitsWithStreaks);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

export const createHabit = async (req, res) => {
  const { name, description, color = "#3b82f6", icon = "target" } = req.body;
  const user_id = req.user.id;

  if (!name) {
    return res.status(400).json({ message: "Habit name is required" });
  }

  try {
    const { data, error } = await supabase
      .from("habits")
      .insert([{ 
        name, 
        description, 
        color, 
        icon, 
        user_id,
        is_active: true 
      }])
      .select()
      .single();

    if (error) throw error;

    res.status(201).json({
      ...data,
      current_streak: 0,
      best_streak: 0,
      total_completions: 0,
      completions: []
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

export const updateHabit = async (req, res) => {
  const { id } = req.params;
  const { name, description, color, icon, is_active } = req.body;
  const user_id = req.user.id;

  try {
    // Check if habit belongs to user
    const { data: habit, error: findError } = await supabase
      .from("habits")
      .select("user_id")
      .eq("id", id)
      .single();

    if (findError || !habit) {
      return res.status(404).json({ message: "Habit not found" });
    }

    if (habit.user_id !== user_id) {
      return res.status(403).json({ message: "Not authorized to update this habit" });
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (description !== undefined) updateData.description = description;
    if (color !== undefined) updateData.color = color;
    if (icon !== undefined) updateData.icon = icon;
    if (is_active !== undefined) updateData.is_active = is_active;

    const { data, error } = await supabase
      .from("habits")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;
    res.json(data);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

export const deleteHabit = async (req, res) => {
  const { id } = req.params;
  const user_id = req.user.id;

  try {
    // Check if habit belongs to user
    const { data: habit, error: findError } = await supabase
      .from("habits")
      .select("user_id")
      .eq("id", id)
      .single();

    if (findError || !habit) {
      return res.status(404).json({ message: "Habit not found" });
    }

    if (habit.user_id !== user_id) {
      return res.status(403).json({ message: "Not authorized to delete this habit" });
    }

    // Delete habit completions first
    await supabase
      .from("habit_completions")
      .delete()
      .eq("habit_id", id);

    // Delete habit
    const { error } = await supabase
      .from("habits")
      .delete()
      .eq("id", id);

    if (error) throw error;
    res.json({ message: "Habit deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

export const toggleHabitCompletion = async (req, res) => {
  const { id } = req.params;
  const { date = new Date().toISOString().split('T')[0] } = req.body;
  const user_id = req.user.id;

  try {
    // Check if habit belongs to user
    const { data: habit, error: findError } = await supabase
      .from("habits")
      .select("user_id")
      .eq("id", id)
      .single();

    if (findError || !habit) {
      return res.status(404).json({ message: "Habit not found" });
    }

    if (habit.user_id !== user_id) {
      return res.status(403).json({ message: "Not authorized to modify this habit" });
    }

    // Check if completion already exists for this date
    const { data: existingCompletion, error: checkError } = await supabase
      .from("habit_completions")
      .select("id")
      .eq("habit_id", id)
      .eq("date", date)
      .single();

    if (existingCompletion) {
      // Remove completion
      const { error: deleteError } = await supabase
        .from("habit_completions")
        .delete()
        .eq("id", existingCompletion.id);

      if (deleteError) throw deleteError;
      
      res.json({ message: "Habit completion removed", completed: false });
    } else {
      // Add completion
      const { data: newCompletion, error: insertError } = await supabase
        .from("habit_completions")
        .insert([{
          habit_id: id,
          date: date,
          completed_at: new Date().toISOString()
        }])
        .select()
        .single();

      if (insertError) throw insertError;
      
      res.json({ 
        message: "Habit completed", 
        completed: true, 
        completion: newCompletion 
      });
    }
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

export const getHabitStats = async (req, res) => {
  const user_id = req.user.id;
  
  try {
    const { data: habits, error } = await supabase
      .from("habits")
      .select(`
        id,
        name,
        habit_completions (
          id,
          date,
          completed_at
        )
      `)
      .eq("user_id", user_id)
      .eq("is_active", true);

    if (error) throw error;

    const stats = {
      total_habits: habits.length,
      total_completions: 0,
      current_streaks: {},
      best_streaks: {},
      today_completed: 0,
      this_week_completed: 0,
      this_month_completed: 0
    };

    const today = new Date().toISOString().split('T')[0];
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    habits.forEach(habit => {
      const completions = habit.habit_completions || [];
      stats.total_completions += completions.length;
      
      // Calculate streaks
      stats.current_streaks[habit.id] = calculateStreak(completions);
      stats.best_streaks[habit.id] = calculateBestStreak(completions);
      
      // Count completions by time period
      completions.forEach(completion => {
        if (completion.date === today) stats.today_completed++;
        if (completion.date >= weekAgo) stats.this_week_completed++;
        if (completion.date >= monthAgo) stats.this_month_completed++;
      });
    });

    res.json(stats);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// Helper functions
function calculateStreak(completions) {
  if (!completions || completions.length === 0) return 0;
  
  const sortedDates = completions
    .map(c => c.date)
    .sort((a, b) => new Date(b) - new Date(a));
  
  let streak = 0;
  let currentDate = new Date();
  
  for (let i = 0; i < sortedDates.length; i++) {
    const completionDate = new Date(sortedDates[i]);
    const expectedDate = new Date(currentDate);
    expectedDate.setDate(expectedDate.getDate() - i);
    
    if (completionDate.toDateString() === expectedDate.toDateString()) {
      streak++;
    } else {
      break;
    }
  }
  
  return streak;
}

function calculateBestStreak(completions) {
  if (!completions || completions.length === 0) return 0;
  
  const sortedDates = completions
    .map(c => new Date(c.date))
    .sort((a, b) => a - b);
  
  let bestStreak = 1;
  let currentStreak = 1;
  
  for (let i = 1; i < sortedDates.length; i++) {
    const prevDate = sortedDates[i - 1];
    const currentDate = sortedDates[i];
    const dayDiff = (currentDate - prevDate) / (1000 * 60 * 60 * 24);
    
    if (dayDiff === 1) {
      currentStreak++;
      bestStreak = Math.max(bestStreak, currentStreak);
    } else {
      currentStreak = 1;
    }
  }
  
  return bestStreak;
}