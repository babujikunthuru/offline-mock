module.exports = {
  createTemplateFollowUp: (chunkText) => `What part of this would you like to explain: ${chunkText.slice(0, 80)}?`,
};
