import type { AiProvider } from '@/lib/ai-presets';

export type MessageType =
  | 'GET_FRICTIONS'
  | 'ADD_FRICTION'
  | 'CLEAR_FRICTIONS'
  | 'EXPLAIN_FRICTION'
  | 'DELETE_FRICTION'
  | 'LIST_MODELS';

export interface FrictionEntry {
  id: string;
  text: string;
  url: string;
  pageTitle: string;
  score: number;
  createdAt: number;
  updatedAt: number;
  /** Explication générée par l’IA, réutilisée tant que le passage existe */
  explanation?: string;
  /** Fournisseur et modèle ayant produit l’explication, ex. « Anthropic · claude-sonnet-5-5 » */
  explanationBy?: string;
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
  | { type: 'DELETE_FRICTION'; payload: { frictionId: string } }
  | { type: 'LIST_MODELS'; payload: { provider: AiProvider; apiKey: string } };
