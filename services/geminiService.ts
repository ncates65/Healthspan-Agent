import { GoogleGenAI, Type, FunctionDeclaration } from "@google/genai";
import { SearchResponse } from "../types";

// Initialize shared client for search operations
const apiKey = process.env.API_KEY || '';
const ai = new GoogleGenAI({ apiKey });

export const searchToolDeclaration: FunctionDeclaration = {
  name: 'searchHealthNews',
  parameters: {
    type: Type.OBJECT,
    description: 'Search for recent healthspan, longevity, and medical research news.',
    properties: {
      query: {
        type: Type.STRING,
        description: 'The search query topic, e.g., "rapamycin latest study" or "blue zones news".',
      },
    },
    required: ['query'],
  },
};

/**
 * Performs a standard GenerateContent call with Google Search Grounding.
 * This is used as the implementation of the tool called by the Live API.
 */
export const performSearch = async (query: string): Promise<SearchResponse> => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `Find the latest and most accurate information about: ${query}. Provide a concise summary suitable for reading aloud.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const text = response.text || "I found some information but couldn't summarize it.";
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];

    const groundingChunks = chunks.map(chunk => ({
      web: chunk.web ? {
        uri: chunk.web.uri || '',
        title: chunk.web.title || ''
      } : undefined
    }));

    return {
      text,
      groundingChunks,
    };
  } catch (error) {
    console.error("Search failed:", error);
    return {
      text: "I'm sorry, I encountered an error while searching for that topic.",
      groundingChunks: [],
    };
  }
};
