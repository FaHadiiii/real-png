// Vercel Web Analytics initialization
import { inject } from '@vercel/analytics';

// Initialize Vercel Web Analytics
inject({
  mode: 'auto', // Automatically detects development vs production
  debug: false  // Set to true for debugging
});
