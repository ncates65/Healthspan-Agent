export interface SearchResult {
  title: string;
  uri: string;
  source?: string;
}

export interface SearchResponse {
  text: string;
  groundingChunks: {
    web?: {
      uri: string;
      title: string;
    };
  }[];
}

export interface NewsItem {
  id: string;
  query: string;
  timestamp: number;
  summary: string;
  sources: SearchResult[];
}

export enum AgentState {
  IDLE = 'IDLE',
  CONNECTING = 'CONNECTING',
  LISTENING = 'LISTENING', // Connected and mic open
  SPEAKING = 'SPEAKING',   // AI is outputting audio
  SEARCHING = 'SEARCHING', // Tool execution in progress
  ERROR = 'ERROR'
}
