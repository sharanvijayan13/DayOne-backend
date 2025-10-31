# Avatar Upload Migration

To enable avatar upload functionality, you need to add the `avatar_url` column to the `users` table.

## SQL to run in Supabase Dashboard:

```sql
ALTER TABLE users ADD COLUMN avatar_url TEXT;
```

## Steps:
1. Go to your Supabase dashboard
2. Navigate to the SQL Editor
3. Run the above SQL command
4. The avatar upload functionality will then work properly

This column will store the file path to the user's uploaded avatar image.