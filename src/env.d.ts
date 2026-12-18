/// <reference types="vite/client" />
import type { CleandowsApi } from '@shared/types';

declare global {
  interface Window {
    cleandowsApi: CleandowsApi;
  }
}
