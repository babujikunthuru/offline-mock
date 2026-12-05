'use strict';

const PracticeDay = require('../models/PracticeDay');

function localDateKey(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function summarizePracticeDays(dateKeys, now = new Date()) {
  const practicedDates = new Set(dateKeys);
  const todayKey = localDateKey(now);
  const practicedToday = practicedDates.has(todayKey);
  const cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (!practicedToday) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  let streakDays = 0;
  while (practicedDates.has(localDateKey(cursor))) {
    streakDays += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  const sortedDates = [...practicedDates]
    .filter((dateKey) => /^\d{4}-\d{2}-\d{2}$/.test(dateKey))
    .sort();
  let longestStreakDays = 0;
  let currentRun = 0;
  let previousDate = null;
  for (const dateKey of sortedDates) {
    const date = new Date(`${dateKey}T00:00:00.000Z`);
    const consecutive =
      previousDate !== null && date.getTime() - previousDate === 24 * 60 * 60 * 1000;
    currentRun = consecutive ? currentRun + 1 : 1;
    longestStreakDays = Math.max(longestStreakDays, currentRun);
    previousDate = date.getTime();
  }

  return { streakDays, practicedToday, longestStreakDays };
}

async function recordDrillPractice(studentId, now = new Date()) {
  const dateKey = localDateKey(now);
  const filter = { studentId, dateKey };
  const update = {
    $setOnInsert: { studentId, dateKey },
    $addToSet: { activities: 'drill' },
  };
  try {
    await PracticeDay.updateOne(filter, update, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }
    await PracticeDay.updateOne(filter, { $addToSet: { activities: 'drill' } });
  }
}

module.exports = { localDateKey, summarizePracticeDays, recordDrillPractice };
