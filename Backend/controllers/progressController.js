'use strict';

const ProgressStat = require('../models/ProgressStat');
const PracticeDay = require('../models/PracticeDay');
const Session = require('../models/Session');
const Answer = require('../models/Answer');
const { recordDrillPractice, localDateKey, summarizePracticeDays } = require('../services/practiceTracker');
const { ok } = require('../utils/apiResponse');

function controllerError(code, message, statusCode = 400) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function getWordTokens(transcript) {
  return transcript.match(/[a-z0-9]+(?:['’][a-z0-9]+)*/gi) || [];
}

function evaluateDrill({ drillType, transcript, durationSec, wpm, fillerCount }) {
  const wordTokens = getWordTokens(transcript);
  let passed;
  let feedback;

  switch (drillType) {
    case 'thirty_second':
      passed = durationSec >= 25 && durationSec <= 35 && wordTokens.length >= 40;
      feedback = passed
        ? 'Great pacing: you spoke for 25 to 35 seconds and shared at least 40 words.'
        : 'Aim for 25 to 35 seconds and at least 40 words.';
      break;
    case 'no_filler':
      passed = fillerCount === 0 && durationSec >= 20;
      feedback = passed
        ? 'Nice work: you spoke for at least 20 seconds without filler words.'
        : 'Speak for at least 20 seconds and avoid filler words.';
      break;
    case 'pace_control':
      passed = wpm >= 110 && wpm <= 150;
      feedback = passed
        ? 'Your pace was within the 110 to 150 words-per-minute target.'
        : 'Aim for a steady pace between 110 and 150 words per minute.';
      break;
    case 'explain_simply': {
      const characterCount = wordTokens.reduce(
        (sum, word) => sum + word.replace(/['’]/g, '').length,
        0,
      );
      const averageWordLength = wordTokens.length ? characterCount / wordTokens.length : 0;
      passed = wordTokens.length >= 30 && averageWordLength < 6.5;
      feedback = passed
        ? 'Clear and concise: you used at least 30 words with simple vocabulary.'
        : 'Explain the idea in at least 30 words using shorter, simpler words.';
      break;
    }
    default:
      throw controllerError(
        'VALIDATION_ERROR',
        'drillType must be thirty_second, no_filler, pace_control, or explain_simply.',
      );
  }

  return { score: passed ? 100 : 0, passed, feedback };
}

function validateDrillInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw controllerError('VALIDATION_ERROR', 'A drill payload is required.');
  }
  if (typeof body.transcript !== 'string') {
    throw controllerError('VALIDATION_ERROR', 'transcript must be a string.');
  }
  if (body.words !== undefined && !Array.isArray(body.words)) {
    throw controllerError('VALIDATION_ERROR', 'words must be an array when provided.');
  }

  const numberField = (field, required) => {
    const value = body[field];
    if (value === undefined && !required) {
      return undefined;
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw controllerError('VALIDATION_ERROR', `${field} must be a non-negative number.`);
    }
    return value;
  };

  const type = body.drillType;
  const result = {
    drillType: type,
    transcript: body.transcript,
    durationSec: numberField('durationSec', type === 'thirty_second' || type === 'no_filler'),
    wpm: numberField('wpm', type === 'pace_control'),
    fillerCount: numberField('fillerCount', type === 'no_filler'),
  };
  if (result.fillerCount !== undefined && !Number.isInteger(result.fillerCount)) {
    throw controllerError('VALIDATION_ERROR', 'fillerCount must be a non-negative integer.');
  }
  return result;
}

const getMe = asyncHandler(async (req, res) => {
  const studentId = req.user._id;
  const [topicStats, sessionDetails, drillDays] = await Promise.all([
    ProgressStat.find({ studentId, attempts: { $gt: 0 } })
      .sort({ avgScore: 1, topic: 1 })
      .lean(),
    Session.find({ studentId, status: 'completed' })
      .sort({ endedAt: -1 })
      .populate('noteSetId', 'title')
      .lean(),
    PracticeDay.find({ studentId }).select('dateKey createdAt').lean(),
  ]);
  const completedSessionIds = sessionDetails.map(({ _id }) => _id);
  const answers = completedSessionIds.length
    ? await Answer.find({
        sessionId: { $in: completedSessionIds },
        followUpOf: null,
        skipped: false,
      })
        .select('sessionId questionId')
        .lean()
    : [];
  const dateKeys = [
    ...sessionDetails
      .filter((session) => session.endedAt instanceof Date || session.endedAt)
      .map((session) => localDateKey(new Date(session.endedAt))),
    ...drillDays.map(({ dateKey, createdAt }) =>
      createdAt ? localDateKey(new Date(createdAt)) : dateKey,
    ),
  ];
  const { streakDays, practicedToday, longestStreakDays } = summarizePracticeDays(dateKeys);
  const subjectSummaries = new Map();
  for (const session of sessionDetails) {
    const title = session.noteSetId?.title || 'Other';
    const noteSetId = session.noteSetId?._id || session.noteSetId || null;
    const summary = subjectSummaries.get(String(noteSetId || title)) || {
      noteSetId,
      subject: title,
      completedSessions: 0,
      scoreTotal: 0,
    };
    summary.completedSessions += 1;
    summary.scoreTotal += Number.isFinite(session.totalScore) ? session.totalScore : 0;
    subjectSummaries.set(String(noteSetId || title), summary);
  }
  const subjectStats = [...subjectSummaries.values()].map((summary) => ({
    noteSetId: summary.noteSetId,
    subject: summary.subject,
    completedSessions: summary.completedSessions,
    averageScore: summary.scoreTotal / summary.completedSessions,
  }));
  const attemptedQuestionIds = new Set(
    answers.map(({ sessionId, questionId }) => `${sessionId}:${questionId}`),
  );
  const scoreTotal = sessionDetails.reduce(
    (total, session) => total + (Number.isFinite(session.totalScore) ? session.totalScore : 0),
    0,
  );
  const activityDates = [
    ...sessionDetails.map(({ endedAt }) => endedAt).filter(Boolean),
    ...drillDays.map(({ createdAt }) => createdAt).filter(Boolean),
  ].map((date) => new Date(date));
  const lastPracticeAt = activityDates.length
    ? new Date(Math.max(...activityDates.map((date) => date.getTime())))
    : null;
  const weakTopics = topicStats
    .slice(0, 3)
    .map(({ topic, avgScore, attempts, lastSeen }) => ({ topic, avgScore, attempts, lastSeen }));
  const recentSessions = sessionDetails.slice(0, 5).map((session) => ({
    id: session._id,
    noteSetTitle: session.noteSetId?.title || '',
    noteSetId: session.noteSetId?._id || session.noteSetId || null,
    totalScore: session.totalScore,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    durationSec:
      session.endedAt && session.startedAt
        ? Math.max(0, Math.round((new Date(session.endedAt) - new Date(session.startedAt)) / 1000))
        : null,
    questionCount: (session.questionIds || []).length,
  }));
  return ok(res, {
    streakDays,
    practicedToday,
    longestStreakDays,
    totalSessions: sessionDetails.length,
    questionsAttempted: attemptedQuestionIds.size,
    overallScore: sessionDetails.length ? scoreTotal / sessionDetails.length : null,
    lastPracticeAt,
    subjectStats,
    weakTopics,
    recommendedTopics: weakTopics,
    topicStats: topicStats.map(({ topic, avgScore, attempts, lastSeen }) => ({
      topic,
      avgScore,
      attempts,
      lastSeen,
    })),
    recentSessions,
    objectiveAnswers: null,
  });
});

const scoreDrill = asyncHandler(async (req, res) => {
  const input = validateDrillInput(req.body);
  const result = evaluateDrill(input);
  await recordDrillPractice(req.user._id);
  return ok(res, result);
});

module.exports = { getMe, scoreDrill, evaluateDrill, validateDrillInput };
