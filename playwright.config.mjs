import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir:'./e2e',
  use:{ baseURL:'http://127.0.0.1:4179', channel:process.env.TMC_BROWSER_CHANNEL || undefined },
  webServer:{
    command:'node e2e/server.mjs', url:'http://127.0.0.1:4179/healthz',
    timeout:20000, reuseExistingServer:false
  }
});
