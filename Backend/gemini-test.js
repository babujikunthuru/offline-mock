
require("dotenv").config();

const { GoogleGenAI } = require("@google/genai");

const apiKey = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash";

if (!apiKey) {
  console.error("Gemini Error: GEMINI_API_KEY is not set in Backend/.env.");
  process.exitCode = 1;
} else {
  const ai = new GoogleGenAI({ apiKey });

  async function testGemini() {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: "Explain machine learning in simple English in two sentences.",
      });

      console.log(`Gemini response (${model}):`);
      console.log(response.text);
    } catch (error) {
      console.error(`Gemini request failed (${model}): ${error.message}`);
      process.exitCode = 1;
    }
  }

  void testGemini();
}
