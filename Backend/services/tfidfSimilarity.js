function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9+#.-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function cosineSimilarity(left, right) {
  const leftTerms = tokenize(left);
  const rightTerms = tokenize(right);
  const vocabulary = new Set([...leftTerms, ...rightTerms]);
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;

  for (const term of vocabulary) {
    const leftCount = leftTerms.filter((value) => value === term).length;
    const rightCount = rightTerms.filter((value) => value === term).length;
    dot += leftCount * rightCount;
    leftNorm += leftCount * leftCount;
    rightNorm += rightCount * rightCount;
  }

  if (!leftNorm || !rightNorm) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm))));
}

async function semanticSimilarity(aiBridge, answer, chunkVector, chunkText) {
  if (Array.isArray(chunkVector) && chunkVector.length === 384) {
    const aiResult = await aiBridge.similarity(answer, chunkVector);
    if (aiResult.available && aiResult.data) {
      const value = Number(aiResult.data.similarity);
      if (Number.isFinite(value)) {
        return Math.max(0, Math.min(1, value));
      }
    }
  }
  return cosineSimilarity(answer, chunkText);
}

module.exports = { cosineSimilarity, semanticSimilarity };
