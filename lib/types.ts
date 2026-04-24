export type MessageType =
  | 'GET_FRICTIONS'
  | 'ADD_FRICTION'
  | 'CLEAR_FRICTIONS'
  | 'EXPLAIN_FRICTION'
  | 'DELETE_FRICTION';

export interface FrictionEntry {
  id: string;
  text: string;
  url: string;
  pageTitle: string;
  score: number;
  createdAt: number;
  updatedAt: number;
  /** Explication générée (ex. Mistral), réutilisée tant que le passage existe */
  explanation?: string;
}

export interface AiSettings {
  mistralApiKey?: string;
  mistralModel?: string;
}

export interface AddFrictionPayload {
  text: string;
  url: string;
  pageTitle: string;
}

export type ExtensionMessage =
  | { type: 'GET_FRICTIONS' }
  | { type: 'ADD_FRICTION'; payload: AddFrictionPayload }
  | { type: 'CLEAR_FRICTIONS' }
  | { type: 'EXPLAIN_FRICTION'; payload: { frictionId: string } }
  | { type: 'DELETE_FRICTION'; payload: { frictionId: string } };
