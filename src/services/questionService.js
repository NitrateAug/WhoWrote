const { pool } = require('../config/db');

/**
 * Fetch a single random question.
 * Optionally filter by theme list (from lobby settings).
 */
const getRandomQuestion = async (themes = []) => {
  let query  = 'SELECT * FROM questions';
  const params = [];

  if (themes.length > 0) {
    query += ' WHERE theme = ANY($1)';
    params.push(themes);
  }

  query += ' ORDER BY RANDOM() LIMIT 1';

  const result = await pool.query(query, params);
  return result.rows[0] || null;
};

/**
 * Insert a new question (used by future admin interface).
 */
const addQuestion = async ({ text, category, theme }) => {
  const result = await pool.query(
    'INSERT INTO questions (text, category, theme) VALUES ($1, $2, $3) RETURNING *',
    [text, category || null, theme || null]
  );
  return result.rows[0];
};

/**
 * Return all questions, newest first (used by future admin interface).
 */
const getAllQuestions = async () => {
  const result = await pool.query(
    'SELECT * FROM questions ORDER BY created_at DESC'
  );
  return result.rows;
};

module.exports = { getRandomQuestion, addQuestion, getAllQuestions };
