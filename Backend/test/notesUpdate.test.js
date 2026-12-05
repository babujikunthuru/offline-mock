'use strict';

const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const test = require('node:test');
const notesController = require('../controllers/notesController');
const aiBridgeService = require('../services/aiBridgeService');
const questionEngine = require('../services/questionEngine');
const NoteSet = require('../models/NoteSet');
const Chunk = require('../models/Chunk');
const Question = require('../models/Question');

function invoke(handler, req) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      status(statusCode) {
        this.statusCode = statusCode;
        return this;
      },
      json(body) {
        resolve({ statusCode: this.statusCode, body });
      },
    };
    handler(req, res, reject);
  });
}

function activeRecordQuery(rows) {
  return {
    select() {
      return this;
    },
    lean: async () => rows,
  };
}

async function withUpdateStubs(run, { failNoteSave = false } = {}) {
  const originals = {
    findOne: NoteSet.findOne,
    noteSave: NoteSet.prototype.save,
    chunkFind: Chunk.find,
    chunkInsertMany: Chunk.insertMany,
    chunkUpdateMany: Chunk.updateMany,
    chunkDeleteMany: Chunk.deleteMany,
    questionFind: Question.find,
    questionInsertMany: Question.insertMany,
    questionUpdateMany: Question.updateMany,
    questionDeleteMany: Question.deleteMany,
    embed: aiBridgeService.embed,
    buildQuestionDocuments: questionEngine.buildQuestionDocuments,
  };
  const noteSetId = new mongoose.Types.ObjectId();
  const oldChunkId = new mongoose.Types.ObjectId();
  const oldQuestionId = new mongoose.Types.ObjectId();
  const noteSet = {
    _id: noteSetId,
    title: 'Old title',
    category: 'Java',
    content: 'Old note content',
    topics: ['Old topic'],
    topicCount: 1,
    questionCount: 1,
    save: async function save() {
      return this;
    },
  };
  const chunkUpdates = [];
  const questionUpdates = [];
  const deletedChunkFilters = [];
  const deletedQuestionFilters = [];
  const insertedQuestionDocs = [];
  let noteSaveCount = 0;
  noteSet.save = async function save() {
    noteSaveCount += 1;
    if (failNoteSave && noteSaveCount === 1) {
      throw new Error('Note persistence failed');
    }
    return this;
  };

  NoteSet.findOne = async () => noteSet;
  Chunk.find = () => activeRecordQuery([{ _id: oldChunkId }]);
  Question.find = () => activeRecordQuery([{ _id: oldQuestionId }]);
  Chunk.insertMany = async (documents) => documents;
  Chunk.updateMany = async (filter, update) => chunkUpdates.push({ filter, update });
  Chunk.deleteMany = async (filter) => deletedChunkFilters.push(filter);
  Question.insertMany = async (documents) => {
    insertedQuestionDocs.push(...documents);
    return documents;
  };
  Question.updateMany = async (filter, update) => questionUpdates.push({ filter, update });
  Question.deleteMany = async (filter) => deletedQuestionFilters.push(filter);
  aiBridgeService.embed = async (texts) => ({
    available: true,
    vectors: texts.map(() => [0.1, 0.2]),
  });
  questionEngine.buildQuestionDocuments = (updatedNoteSet, chunks) => [
    {
      noteSetId: updatedNoteSet._id,
      chunkId: chunks[0]._id,
      type: 'definition',
      text: 'What is the updated topic?',
      expectedKeywords: ['updated'],
      difficulty: 1,
    },
  ];

  try {
    await run({
      noteSet,
      noteSetId,
      oldChunkId,
      oldQuestionId,
      chunkUpdates,
      questionUpdates,
      deletedChunkFilters,
      deletedQuestionFilters,
      insertedQuestionDocs,
      request: {
        params: { id: noteSetId.toString() },
        user: { _id: new mongoose.Types.ObjectId() },
        body: {
          title: 'Updated title',
          category: 'Core Java',
          text: Array(12)
            .fill(
              'Java is a programming language that supports object oriented programming and lets developers build applications.',
            )
            .join(' '),
        },
      },
    });
  } finally {
    NoteSet.findOne = originals.findOne;
    NoteSet.prototype.save = originals.noteSave;
    Chunk.find = originals.chunkFind;
    Chunk.insertMany = originals.chunkInsertMany;
    Chunk.updateMany = originals.chunkUpdateMany;
    Chunk.deleteMany = originals.chunkDeleteMany;
    Question.find = originals.questionFind;
    Question.insertMany = originals.questionInsertMany;
    Question.updateMany = originals.questionUpdateMany;
    Question.deleteMany = originals.questionDeleteMany;
    aiBridgeService.embed = originals.embed;
    questionEngine.buildQuestionDocuments = originals.buildQuestionDocuments;
  }
}

test('editing a note stores new content and archives the prior practice material', async () => {
  await withUpdateStubs(async (state) => {
    const response = await invoke(notesController.updateNote, state.request);
    assert.equal(response.statusCode, 200);
    assert.equal(state.noteSet.title, 'Updated title');
    assert.equal(state.noteSet.category, 'Core Java');
    assert.equal(state.noteSet.content, state.request.body.text);
    assert.equal(state.noteSet.topicCount, 1);
    assert.equal(state.noteSet.questionCount, 1);
    assert.equal(state.insertedQuestionDocs.length, 1);
    assert.equal(state.insertedQuestionDocs[0].active, true);
    assert.deepEqual(state.chunkUpdates[0].filter, { _id: { $in: [state.oldChunkId] } });
    assert.deepEqual(state.chunkUpdates[0].update, { $set: { active: false } });
    assert.deepEqual(state.questionUpdates[0].filter, { _id: { $in: [state.oldQuestionId] } });
    assert.deepEqual(state.questionUpdates[0].update, { $set: { active: false } });
    assert.deepEqual(state.deletedChunkFilters, []);
    assert.deepEqual(state.deletedQuestionFilters, []);
  });
});

test('failed note updates remove staged content and restore the active prior version', async () => {
  await withUpdateStubs(async (state) => {
    await assert.rejects(invoke(notesController.updateNote, state.request), /Note persistence failed/);
    assert.equal(state.noteSet.title, 'Old title');
    assert.equal(state.noteSet.category, 'Java');
    assert.equal(state.noteSet.content, 'Old note content');
    assert.deepEqual(state.chunkUpdates.map(({ update }) => update), [
      { $set: { active: false } },
      { $set: { active: true } },
    ]);
    assert.deepEqual(state.questionUpdates.map(({ update }) => update), [
      { $set: { active: false } },
      { $set: { active: true } },
    ]);
    assert.equal(state.deletedChunkFilters.length, 1);
    assert.equal(state.deletedQuestionFilters.length, 1);
  }, { failNoteSave: true });
});
