'use strict';

const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true, maxlength: 10000 },
    createdAt: { type: Date, default: Date.now, required: true },
  },
  { _id: false },
);

const assistantConversationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: { type: String, default: 'New chat', maxlength: 80 },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true },
);

assistantConversationSchema.index({ userId: 1, updatedAt: -1 });

module.exports =
  mongoose.models.AssistantConversation ||
  mongoose.model('AssistantConversation', assistantConversationSchema);
